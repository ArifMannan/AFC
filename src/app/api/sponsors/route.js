import fs from "fs/promises";
import path from "path";
import { getToken } from "next-auth/jwt";
import { recordAdminAction } from "@/lib/adminTelemetry";
import { hasAdminAccess } from "@/lib/authRoles";
import { NextResponse } from "next/server";
import { executeQuery } from "@/lib/db";
import { deleteCloudinaryAsset, saveMediaBuffer } from "@/lib/imageStorage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_IMAGE_SIZE = 8 * 1024 * 1024;
const IMAGE_TYPES = new Map([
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

let schemaPromise;

function failure(message, status) {
    return NextResponse.json({ error: message }, { status });
}

async function requireAdmin(request) {
    const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
    return hasAdminAccess(token?.role);
}

async function ensureSponsorTable() {
    if (!schemaPromise) {
        schemaPromise = executeQuery(`
            CREATE TABLE IF NOT EXISTS site_sponsors (
                id INT UNSIGNED NOT NULL AUTO_INCREMENT,
                name VARCHAR(150) NOT NULL,
                website_url VARCHAR(500) NULL,
                logo_path VARCHAR(500) NOT NULL,
                cloudinary_public_id VARCHAR(255) NULL,
                sort_order INT UNSIGNED NOT NULL DEFAULT 0,
                is_active TINYINT(1) NOT NULL DEFAULT 1,
                created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_site_sponsors_order (is_active, sort_order, id)
            )
        `).catch((error) => {
            schemaPromise = null;
            throw error;
        });
    }
    await schemaPromise;
}

function normalizeText(value) {
    return typeof value === "string" ? value.trim() : "";
}

function normalizeWebsite(value) {
    const website = normalizeText(value);
    if (!website) return null;
    if (website.length > 500) return undefined;
    try {
        const parsed = new URL(website);
        return parsed.protocol === "https:" || parsed.protocol === "http:" ? parsed.toString() : undefined;
    } catch {
        return undefined;
    }
}

function normalizeOrder(value, fallback = 0) {
    if (value === undefined || value === null || value === "") return fallback;
    const order = Number(value);
    return Number.isSafeInteger(order) && order >= 0 && order <= 9999 ? order : undefined;
}

function validateCloudinaryImage(imagePath, publicId) {
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const folder = process.env.CLOUDINARY_SPONSORS_FOLDER || "afc-sponsors";
    let parsedPath;
    try {
        parsedPath = new URL(imagePath);
    } catch {
        return "The uploaded logo URL is invalid";
    }

    const uploadedId = typeof publicId === "string" && publicId.startsWith(`${folder}/`)
        ? publicId.slice(folder.length + 1)
        : "";
    if (
        !cloudName
        || parsedPath.protocol !== "https:"
        || parsedPath.hostname !== "res.cloudinary.com"
        || !parsedPath.pathname.startsWith(`/${cloudName}/image/upload/`)
        || !/^[\da-f-]{36}$/i.test(uploadedId)
    ) {
        return "The uploaded logo does not match the signed Cloudinary upload";
    }
    return null;
}

async function readPayload(request) {
    if (request.headers.get("content-type")?.includes("application/json")) {
        return { values: await request.json(), image: null };
    }
    const formData = await request.formData();
    const image = formData.get("image");
    return {
        values: Object.fromEntries(formData.entries()),
        image: image && typeof image.arrayBuffer === "function" && image.size > 0 ? image : null,
    };
}

async function storeUploadedImage(image) {
    if (!IMAGE_TYPES.has(image.type) || image.size > MAX_IMAGE_SIZE) {
        return { error: "Choose a JPG, PNG, or WebP logo up to 8 MB" };
    }
    const imageBuffer = Buffer.from(await image.arrayBuffer());
    const imageType = IMAGE_TYPES.get(image.type);
    if (!imageType.isValid(imageBuffer)) {
        return { error: "The uploaded file does not match its image type" };
    }

    const stored = await saveMediaBuffer(imageBuffer, {
        extension: imageType.extension,
        mimeType: image.type,
        localDirectory: "sponsors",
        cloudinaryFolder: process.env.CLOUDINARY_SPONSORS_FOLDER || "afc-sponsors",
    });
    return { stored };
}

async function removeSponsorImage(sponsor) {
    if (sponsor.cloudinary_public_id) {
        await deleteCloudinaryAsset(sponsor.cloudinary_public_id);
        return;
    }
    if (!sponsor.logo_path) return;

    const uploadRoot = path.resolve(process.cwd(), "public", "uploads", "sponsors");
    const localImagePath = path.resolve(process.cwd(), "public", sponsor.logo_path.replace(/^\/+/, ""));
    if (localImagePath.startsWith(`${uploadRoot}${path.sep}`)) {
        await fs.unlink(localImagePath).catch((error) => {
            if (error.code !== "ENOENT") throw error;
        });
    }
}

async function cleanupUnattachedImage(stored) {
    if (stored?.publicId) {
        await deleteCloudinaryAsset(stored.publicId).catch((error) => {
            console.error("Unable to remove an unreferenced sponsor logo:", error);
        });
    } else if (stored?.filePath) {
        await fs.unlink(stored.filePath).catch((error) => {
            if (error.code !== "ENOENT") console.error("Unable to remove an unreferenced sponsor logo:", error);
        });
    }
}

function validateFields(values, current = {}) {
    const name = values.name === undefined ? current.name : normalizeText(values.name);
    const websiteUrl = values.website_url === undefined
        ? current.website_url
        : normalizeWebsite(values.website_url);
    const sortOrder = normalizeOrder(values.sort_order, current.sort_order ?? 0);
    const isActive = values.is_active === undefined
        ? current.is_active ?? 1
        : values.is_active === true || values.is_active === "true" || values.is_active === "1" || values.is_active === 1
            ? 1
            : values.is_active === false || values.is_active === "false" || values.is_active === "0" || values.is_active === 0
                ? 0
                : undefined;

    if (typeof name !== "string" || !name || name.length > 150) {
        return { error: "Sponsor name is required and must be 150 characters or fewer" };
    }
    if (websiteUrl === undefined) return { error: "Enter a valid website URL beginning with http:// or https://" };
    if (sortOrder === undefined) return { error: "Display order must be a whole number between 0 and 9999" };
    if (isActive === undefined) return { error: "Sponsor status is invalid" };
    return { name, websiteUrl, sortOrder, isActive };
}

export async function GET(request) {
    try {
        const adminView = new URL(request.url).searchParams.get("admin") === "1";
        if (adminView && !(await requireAdmin(request))) {
            return failure("Admin access required", 401);
        }

        await ensureSponsorTable();
        const sponsors = await executeQuery(
            `SELECT id, name, website_url, logo_path, sort_order, is_active
             FROM site_sponsors
             ${adminView ? "" : "WHERE is_active = 1"}
             ORDER BY sort_order, id`
        );
        return NextResponse.json({
            sponsors,
            directUpload: adminView && Boolean(process.env.VERCEL),
        });
    } catch (error) {
        console.error("Unable to load sponsors:", error);
        return failure("Unable to load sponsors", 500);
    }
}

export async function POST(request) {
    if (!(await requireAdmin(request))) return failure("Admin access required", 401);

    let storedImage;
    try {
        const { values, image } = await readPayload(request);
        const fields = validateFields(values);
        if (fields.error) return failure(fields.error, 400);

        if (image) {
            const result = await storeUploadedImage(image);
            if (result.error) return failure(result.error, 400);
            storedImage = result.stored;
        } else if (values.image_path || values.public_id) {
            const imageError = validateCloudinaryImage(values.image_path, values.public_id);
            if (imageError) return failure(imageError, 400);
            storedImage = { assetPath: values.image_path, publicId: values.public_id };
        } else {
            return failure("Choose a sponsor logo to upload", 400);
        }

        await ensureSponsorTable();
        const result = await executeQuery(
            `INSERT INTO site_sponsors
                (name, website_url, logo_path, cloudinary_public_id, sort_order, is_active)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [fields.name, fields.websiteUrl, storedImage.assetPath, storedImage.publicId || null, fields.sortOrder, fields.isActive]
        );
        await recordAdminAction(request, {
            action: "create",
            resource: "sponsor",
            resourceId: result.insertId,
        });
        return NextResponse.json({ id: result.insertId }, { status: 201 });
    } catch (error) {
        await cleanupUnattachedImage(storedImage);
        console.error("Unable to add sponsor:", error);
        return failure(error.status ? error.message : "Unable to add sponsor", error.status || 500);
    }
}

export async function PUT(request) {
    if (!(await requireAdmin(request))) return failure("Admin access required", 401);

    let storedImage;
    let currentSponsor;
    try {
        const { values, image } = await readPayload(request);
        const id = Number(values.id);
        if (!Number.isSafeInteger(id) || id < 1) return failure("A valid sponsor ID is required", 400);

        await ensureSponsorTable();
        [currentSponsor] = await executeQuery(
            "SELECT id, name, website_url, logo_path, cloudinary_public_id, sort_order, is_active FROM site_sponsors WHERE id = ?",
            [id]
        );
        if (!currentSponsor) return failure("Sponsor not found", 404);

        const fields = validateFields(values, currentSponsor);
        if (fields.error) return failure(fields.error, 400);

        if (image) {
            const result = await storeUploadedImage(image);
            if (result.error) return failure(result.error, 400);
            storedImage = result.stored;
        } else if (values.image_path !== undefined || values.public_id !== undefined) {
            const imageError = validateCloudinaryImage(values.image_path, values.public_id);
            if (imageError) return failure(imageError, 400);
            storedImage = { assetPath: values.image_path, publicId: values.public_id };
        }

        const logoPath = storedImage?.assetPath || currentSponsor.logo_path;
        const publicId = storedImage ? storedImage.publicId || null : currentSponsor.cloudinary_public_id;
        await executeQuery(
            `UPDATE site_sponsors
             SET name = ?, website_url = ?, logo_path = ?, cloudinary_public_id = ?, sort_order = ?, is_active = ?
             WHERE id = ?`,
            [fields.name, fields.websiteUrl, logoPath, publicId, fields.sortOrder, fields.isActive, id]
        );
        await recordAdminAction(request, {
            action: "update",
            resource: "sponsor",
            resourceId: id,
        });

        let cleanupWarning = false;
        if (storedImage && (
            currentSponsor.logo_path !== storedImage.assetPath
            || currentSponsor.cloudinary_public_id !== (storedImage.publicId || null)
        )) {
            try {
                await removeSponsorImage(currentSponsor);
            } catch (cleanupError) {
                cleanupWarning = true;
                console.error("Unable to remove a replaced sponsor logo:", cleanupError);
            }
        }
        return NextResponse.json({ success: true, cleanupWarning });
    } catch (error) {
        await cleanupUnattachedImage(storedImage);
        console.error("Unable to update sponsor:", error);
        return failure(error.status ? error.message : "Unable to update sponsor", error.status || 500);
    }
}

export async function DELETE(request) {
    if (!(await requireAdmin(request))) return failure("Admin access required", 401);

    try {
        const { id } = await request.json();
        const sponsorId = Number(id);
        if (!Number.isSafeInteger(sponsorId) || sponsorId < 1) return failure("A valid sponsor ID is required", 400);

        await ensureSponsorTable();
        const [sponsor] = await executeQuery(
            "SELECT id, logo_path, cloudinary_public_id FROM site_sponsors WHERE id = ?",
            [sponsorId]
        );
        if (!sponsor) return failure("Sponsor not found", 404);

        await executeQuery("DELETE FROM site_sponsors WHERE id = ?", [sponsorId]);
        await recordAdminAction(request, {
            action: "delete",
            resource: "sponsor",
            resourceId: sponsorId,
        });
        let cleanupWarning = false;
        try {
            await removeSponsorImage(sponsor);
        } catch (cleanupError) {
            cleanupWarning = true;
            console.error("Unable to remove a deleted sponsor logo:", cleanupError);
        }
        return NextResponse.json({ success: true, cleanupWarning });
    } catch (error) {
        console.error("Unable to delete sponsor:", error);
        return failure("Unable to delete sponsor", 500);
    }
}
