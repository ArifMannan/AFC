import fs from "fs/promises";
import path from "path";
import { getToken } from "next-auth/jwt";
import { recordAdminAction } from "@/lib/adminTelemetry";
import { hasAdminAccess } from "@/lib/authRoles";
import { NextResponse } from "next/server";
import pool, { executeQuery } from "@/lib/db";
import { deleteCloudinaryAsset, saveMediaBuffer } from "@/lib/imageStorage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_IMAGE_SIZE = 8 * 1024 * 1024;
const DEFAULT_ABOUT = {
    eyebrow: "About us",
    title: "We Are A Multi-Faceted Social & Sports Club Committed To Community Empowerment",
    description: "Adarsha Futanta Club promotes excellence through sports, scholarships, community service, and our club magazine. We’re dedicated to empowering youth and the underprivileged through opportunity, education, and media.",
    experience_years: "18+",
    read_more_text: "Read More",
    read_more_url: "/about",
    images: [
        { image_path: "/static/images/about-us/about-1.jpeg", public_id: null, alt: "Club members at a community event" },
        { image_path: "/static/images/about-us/about-2.jpg", public_id: null, alt: "Adarsha Futanta Club activities" },
        { image_path: "/static/images/about-us/about-3.jpg", public_id: null, alt: "Club members working together" },
    ],
    features: [
        {
            icon: "users",
            title: "Community Leadership",
            text: "Inspiring social progress through youth and volunteer-driven initiatives.",
        },
        {
            icon: "graduation",
            title: "Educational Support",
            text: "Encouraging academic excellence through scholarships and competitions.",
        },
        {
            icon: "hands",
            title: "Youth Empowerment",
            text: "Fostering leadership and confidence in students through community engagement.",
        },
        {
            icon: "football",
            title: "Sports & Fitness",
            text: "Promoting health, teamwork, and discipline through regular sports activities.",
        },
    ],
};

const imageTypes = new Map([
    ["image/jpeg", {
        extension: "jpg",
        isValid: (bytes) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
    }],
    ["image/png", {
        extension: "png",
        isValid: (bytes) => bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
    }],
    ["image/webp", {
        extension: "webp",
        isValid: (bytes) => bytes.subarray(0, 4).toString() === "RIFF" && bytes.subarray(8, 12).toString() === "WEBP",
    }],
]);
const FEATURE_ICONS = new Set(["users", "graduation", "hands", "football"]);
const STATIC_IMAGE_PREFIX = "/static/images/about-us/";
const UPLOAD_IMAGE_PREFIX = "/uploads/about-us/";

let schemaPromise;

async function ensureAboutTable() {
    if (!schemaPromise) {
        schemaPromise = (async () => {
            await executeQuery(`
                CREATE TABLE IF NOT EXISTS site_about_content (
                    id TINYINT UNSIGNED NOT NULL,
                    eyebrow VARCHAR(80) NOT NULL,
                    title VARCHAR(255) NOT NULL,
                    description TEXT NOT NULL,
                    experience_years VARCHAR(20) NOT NULL DEFAULT '',
                    read_more_text VARCHAR(80) NOT NULL DEFAULT '',
                    read_more_url VARCHAR(500) NOT NULL DEFAULT '',
                    images_json TEXT NOT NULL,
                    features_json TEXT NOT NULL,
                    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    PRIMARY KEY (id)
                )
            `);

            const [existing] = await executeQuery("SELECT id FROM site_about_content WHERE id = 1");
            if (!existing) {
                await executeQuery(
                    `INSERT IGNORE INTO site_about_content
                        (id, eyebrow, title, description, experience_years, read_more_text, read_more_url, images_json, features_json)
                     VALUES (1, ?, ?, ?, ?, ?, ?, ?, ?)`,
                    [
                        DEFAULT_ABOUT.eyebrow,
                        DEFAULT_ABOUT.title,
                        DEFAULT_ABOUT.description,
                        DEFAULT_ABOUT.experience_years,
                        DEFAULT_ABOUT.read_more_text,
                        DEFAULT_ABOUT.read_more_url,
                        JSON.stringify(DEFAULT_ABOUT.images),
                        JSON.stringify(DEFAULT_ABOUT.features),
                    ]
                );
            }
        })().catch((error) => {
            schemaPromise = null;
            throw error;
        });
    }

    await schemaPromise;
}

async function requireAdmin(request) {
    const token = await getToken({
        req: request,
        secret: process.env.NEXTAUTH_SECRET,
    });

    return hasAdminAccess(token?.role);
}

function failure(message, status) {
    return NextResponse.json({ error: message }, { status });
}

function badRequest(message) {
    const error = new Error(message);
    error.status = 400;
    return error;
}

function parseAboutRow(row) {
    return {
        eyebrow: row.eyebrow,
        title: row.title,
        description: row.description,
        experience_years: row.experience_years,
        read_more_text: row.read_more_text,
        read_more_url: row.read_more_url,
        images: JSON.parse(row.images_json),
        features: JSON.parse(row.features_json),
        updated_at: row.updated_at,
    };
}

async function getAboutRow() {
    const [row] = await executeQuery("SELECT * FROM site_about_content WHERE id = 1");
    if (!row) throw new Error("About Us content row was not initialized");
    return row;
}

function isSafeLink(link) {
    if (link.startsWith("/") && !link.startsWith("//")) return true;
    try {
        return ["http:", "https:"].includes(new URL(link).protocol);
    } catch {
        return false;
    }
}

function normalizeAndValidateAbout(input) {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
        return { error: "About Us content must be a valid object" };
    }

    const about = {
        eyebrow: String(input.eyebrow || "").trim(),
        title: String(input.title || "").trim(),
        description: String(input.description || "").trim(),
        experience_years: String(input.experience_years || "").trim(),
        read_more_text: String(input.read_more_text || "").trim(),
        read_more_url: String(input.read_more_url || "").trim(),
        images: input.images,
        features: input.features,
    };

    if (!about.eyebrow || about.eyebrow.length > 80) {
        return { error: "Section label must be between 1 and 80 characters" };
    }
    if (!about.title || about.title.length > 255) {
        return { error: "Title must be between 1 and 255 characters" };
    }
    if (!about.description || about.description.length > 3000) {
        return { error: "Description must be between 1 and 3000 characters" };
    }
    if (about.experience_years.length > 20) {
        return { error: "Experience badge text must be 20 characters or fewer" };
    }
    if (!about.read_more_text || about.read_more_text.length > 80 || about.read_more_url.length > 500 || !isSafeLink(about.read_more_url)) {
        return { error: "The call-to-action label or link is invalid" };
    }
    if (!Array.isArray(about.images) || about.images.length !== 3) {
        return { error: "Exactly three About Us images are required" };
    }

    const folder = process.env.CLOUDINARY_ABOUT_FOLDER || "afc-about-us";
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    for (const [index, image] of about.images.entries()) {
        const imagePath = typeof image?.image_path === "string" ? image.image_path : "";
        const publicId = typeof image?.public_id === "string" ? image.public_id : null;
        const alt = String(image?.alt || "").trim();
        if (!imagePath || imagePath.length > 500 || !alt || alt.length > 150) {
            return { error: `About Us image ${index + 1} needs a valid image path and alt text` };
        }

        if (publicId) {
            let parsedPath;
            try {
                parsedPath = new URL(imagePath);
            } catch {
                return { error: `About Us image ${index + 1} has an invalid Cloudinary URL` };
            }
            const relativePublicId = publicId.startsWith(`${folder}/`) ? publicId.slice(folder.length + 1) : publicId;
            if (
                !cloudName
                || parsedPath.protocol !== "https:"
                || parsedPath.hostname !== "res.cloudinary.com"
                || !parsedPath.pathname.startsWith(`/${cloudName}/image/upload/`)
                || !/^[\da-f-]{36}$/i.test(relativePublicId)
            ) {
                return { error: `About Us image ${index + 1} is not a valid signed upload` };
            }
        } else if (
            (!imagePath.startsWith(STATIC_IMAGE_PREFIX) && !imagePath.startsWith(UPLOAD_IMAGE_PREFIX))
            || imagePath.includes("..")
        ) {
            return { error: `About Us image ${index + 1} must use a supported image path` };
        }
    }

    if (!Array.isArray(about.features) || about.features.length < 1 || about.features.length > 6) {
        return { error: "Add between one and six About Us features" };
    }
    for (const [index, feature] of about.features.entries()) {
        const title = String(feature?.title || "").trim();
        const text = String(feature?.text || "").trim();
        if (
            !FEATURE_ICONS.has(feature?.icon)
            || !title
            || title.length > 120
            || !text
            || text.length > 500
        ) {
            return { error: `About Us feature ${index + 1} is incomplete or invalid` };
        }
        about.features[index] = { icon: feature.icon, title, text };
    }

    about.images = about.images.map((image) => ({
        image_path: image.image_path,
        public_id: image.public_id || null,
        alt: String(image.alt).trim(),
    }));
    return { about };
}

async function removeImage(image) {
    if (image.public_id) {
        await deleteCloudinaryAsset(image.public_id);
        return;
    }
    if (!image.image_path?.startsWith(UPLOAD_IMAGE_PREFIX)) return;

    const uploadRoot = path.resolve(process.cwd(), "public", "uploads", "about-us");
    const imagePath = path.resolve(process.cwd(), "public", image.image_path.replace(/^\/+/, ""));
    if (imagePath.startsWith(`${uploadRoot}${path.sep}`)) {
        await fs.unlink(imagePath).catch((error) => {
            if (error.code !== "ENOENT") throw error;
        });
    }
}

async function cleanupUnreferencedImages(storedImages, uploadedPublicIds) {
    const publicIds = new Set(uploadedPublicIds);
    for (const image of storedImages) {
        if (image.publicId) {
            publicIds.add(image.publicId);
        } else if (image.filePath) {
            await fs.unlink(image.filePath).catch((cleanupError) => {
                if (cleanupError.code !== "ENOENT") {
                    console.error("Unable to remove an unreferenced About Us image:", cleanupError);
                }
            });
        }
    }
    await Promise.all([...publicIds].map((publicId) => (
        deleteCloudinaryAsset(publicId).catch((cleanupError) => {
            console.error("Unable to remove an unreferenced Cloudinary About Us image:", cleanupError);
        })
    )));
}

async function persistAbout(input, uploadedPublicIds) {
    await ensureAboutTable();
    const oldRow = await getAboutRow();
    const oldAbout = parseAboutRow(oldRow);
    const oldPublicIds = new Set(oldAbout.images.map((image) => image.public_id).filter(Boolean));
    const { about, error } = normalizeAndValidateAbout(input);
    if (error) {
        const folder = process.env.CLOUDINARY_ABOUT_FOLDER || "afc-about-us";
        const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
        const candidateIds = Array.isArray(input?.images)
            ? input.images
                .filter((image) => {
                    if (!image?.public_id || typeof image.image_path !== "string" || !cloudName) return false;
                    try {
                        const imageUrl = new URL(image.image_path);
                        return imageUrl.protocol === "https:"
                            && imageUrl.hostname === "res.cloudinary.com"
                            && imageUrl.pathname.startsWith(`/${cloudName}/image/upload/`)
                            && /^[\da-f-]{36}$/i.test(
                                image.public_id.startsWith(`${folder}/`)
                                    ? image.public_id.slice(folder.length + 1)
                                    : image.public_id
                            );
                    } catch {
                        return false;
                    }
                })
                .map((image) => image.public_id)
                .filter((publicId) => !oldPublicIds.has(publicId))
            : [];
        uploadedPublicIds.push(...candidateIds);
        return failure(error, 400);
    }

    uploadedPublicIds.push(
        ...about.images
            .map((image) => image.public_id)
            .filter((publicId) => publicId && !oldPublicIds.has(publicId))
    );

    await pool.execute(
        `UPDATE site_about_content
         SET eyebrow = ?, title = ?, description = ?, experience_years = ?,
             read_more_text = ?, read_more_url = ?, images_json = ?, features_json = ?
         WHERE id = 1`,
        [
            about.eyebrow,
            about.title,
            about.description,
            about.experience_years,
            about.read_more_text,
            about.read_more_url,
            JSON.stringify(about.images),
            JSON.stringify(about.features),
        ]
    );

    const retainedPublicIds = new Set(about.images.map((image) => image.public_id).filter(Boolean));
    const retainedPaths = new Set(about.images.map((image) => image.image_path));
    let cleanupWarning = false;
    for (const oldImage of oldAbout.images) {
        if (
            (oldImage.public_id && retainedPublicIds.has(oldImage.public_id))
            || (!oldImage.public_id && retainedPaths.has(oldImage.image_path))
        ) {
            continue;
        }
        try {
            await removeImage(oldImage);
        } catch (cleanupError) {
            cleanupWarning = true;
            console.error("Unable to remove a replaced About Us image:", cleanupError);
        }
    }

    return NextResponse.json({ success: true, cleanupWarning });
}

export async function GET(request) {
    const adminView = new URL(request.url).searchParams.get("admin") === "1";
    if (adminView && !(await requireAdmin(request))) {
        return failure("Admin access required", 401);
    }

    try {
        await ensureAboutTable();
        const about = parseAboutRow(await getAboutRow());
        return NextResponse.json({ about, directUpload: adminView && Boolean(process.env.VERCEL) });
    } catch (error) {
        console.error("Unable to load About Us content:", error);
        return failure("Unable to load About Us content", 500);
    }
}

export async function PUT(request) {
    if (!(await requireAdmin(request))) {
        return failure("Admin access required", 401);
    }

    const storedImages = [];
    const uploadedPublicIds = [];
    try {
        if (request.headers.get("content-type")?.includes("application/json")) {
            let about;
            try {
                about = await request.json();
            } catch {
                return failure("About Us content is not valid JSON", 400);
            }
            const response = await persistAbout(about, uploadedPublicIds);
            if (response.status >= 400) {
                await cleanupUnreferencedImages(storedImages, uploadedPublicIds);
            } else {
                await recordAdminAction(request, {
                    action: "update",
                    resource: "about_us",
                });
            }
            return response;
        }

        const formData = await request.formData();
        let about;
        try {
            about = JSON.parse(String(formData.get("content") || "{}"));
        } catch {
            return failure("About Us content is not valid JSON", 400);
        }
        if (!about || !Array.isArray(about.images) || about.images.length !== 3) {
            return failure("Exactly three About Us images are required", 400);
        }
        for (let index = 0; index < about.images.length; index += 1) {
            const image = formData.get(`image_${index}`);
            if (!image || typeof image.arrayBuffer !== "function" || image.size === 0) continue;
            const imageType = imageTypes.get(image.type);
            if (!imageType || image.size > MAX_IMAGE_SIZE) {
                throw badRequest("Use JPG, PNG, or WebP About Us images smaller than 8 MB");
            }
            const buffer = Buffer.from(await image.arrayBuffer());
            if (!imageType.isValid(buffer)) {
                throw badRequest(`About Us image ${index + 1} does not match its file type`);
            }
            const storedImage = await saveMediaBuffer(buffer, {
                extension: imageType.extension,
                mimeType: image.type,
                localDirectory: "about-us",
                cloudinaryFolder: process.env.CLOUDINARY_ABOUT_FOLDER || "afc-about-us",
            });
            storedImages.push(storedImage);
            about.images[index] = {
                ...about.images[index],
                image_path: storedImage.assetPath,
                public_id: storedImage.publicId || null,
            };
        }

        const response = await persistAbout(about, uploadedPublicIds);
        if (response.status >= 400) {
            await cleanupUnreferencedImages(storedImages, uploadedPublicIds);
        } else {
            await recordAdminAction(request, {
                action: "update",
                resource: "about_us",
            });
        }
        return response;
    } catch (error) {
        await cleanupUnreferencedImages(storedImages, uploadedPublicIds);
        console.error("Unable to update About Us content:", error);
        return failure(error.status ? error.message : "Unable to update About Us content", error.status || 500);
    }
}
