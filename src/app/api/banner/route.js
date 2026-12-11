import fs from "fs/promises";
import path from "path";
import { randomInt } from "node:crypto";
import { getToken } from "next-auth/jwt";
import { recordAdminAction } from "@/lib/adminTelemetry";
import { hasAdminAccess } from "@/lib/authRoles";
import { NextResponse } from "next/server";
import pool, { executeQuery } from "@/lib/db";
import { deleteCloudinaryAsset, saveMediaBuffer } from "@/lib/imageStorage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_IMAGE_SIZE = 8 * 1024 * 1024;
const MAX_STORY_SIZE = 60 * 1024;
const DEFAULT_BANNERS = [
    {
        seqId: 1,
        sourceKey: "default-scholarship-exam",
        title: "Determined Minds at the Scholarship Examination Hall",
        imagePath: "/static/images/banner/scholarship-exam.jpg",
    },
    {
        seqId: 2,
        sourceKey: "default-exam-ceremony",
        title: "Scholarship Exam Completion Ceremony",
        imagePath: "/static/images/banner/banner0.jpeg",
    },
    {
        seqId: 3,
        sourceKey: "default-award-ceremony",
        title: "Scholarship Award Presentation Ceremony",
        imagePath: "/static/images/banner/b1.jpeg",
    },
    {
        seqId: 4,
        sourceKey: "default-cricket-news",
        title: "Destination for world Cricket News",
        imagePath: "/static/images/test.jpeg",
    },
];

let schemaPromise;

async function ensureBannerTable() {
    if (!schemaPromise) {
        schemaPromise = (async () => {
            const existingTables = await executeQuery(
                "SELECT TABLE_NAME FROM information_schema.tables WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?",
                ["site_banners"]
            );
            const tableExists = existingTables.length > 0;

            await executeQuery(`
                CREATE TABLE IF NOT EXISTS site_banners (
                    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
                    seq_id INT UNSIGNED NOT NULL DEFAULT 0,
                    title VARCHAR(180) NOT NULL,
                    sub_title VARCHAR(255) NOT NULL DEFAULT '',
                    link VARCHAR(500) NOT NULL DEFAULT '',
                    excerpt VARCHAR(500) NOT NULL DEFAULT '',
                    content TEXT NULL,
                    event_date DATE NULL,
                    location VARCHAR(255) NOT NULL DEFAULT '',
                    gallery_event_id INT UNSIGNED NULL,
                    image_path VARCHAR(500) NOT NULL,
                    cloudinary_public_id VARCHAR(255) NULL,
                    is_active TINYINT(1) NOT NULL DEFAULT 1,
                    source_key VARCHAR(64) NULL,
                    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    UNIQUE KEY uq_site_banners_source_key (source_key),
                    KEY idx_site_banners_active (is_active, seq_id, created_at)
                )
            `);
            const bannerColumns = await executeQuery("SHOW COLUMNS FROM site_banners");
            const extraColumns = [
                ["excerpt", "VARCHAR(500) NOT NULL DEFAULT ''"],
                ["content", "TEXT NULL"],
                ["event_date", "DATE NULL"],
                ["location", "VARCHAR(255) NOT NULL DEFAULT ''"],
                ["gallery_event_id", "INT UNSIGNED NULL"],
            ];
            for (const [field, definition] of extraColumns) {
                if (!bannerColumns.some((column) => column.Field === field)) {
                    await executeQuery(`ALTER TABLE site_banners ADD COLUMN ${field} ${definition}`);
                }
            }

            if (!tableExists) {
                for (const banner of DEFAULT_BANNERS) {
                    await executeQuery(
                        `INSERT IGNORE INTO site_banners
                            (seq_id, title, sub_title, link, image_path, is_active, source_key)
                         VALUES (?, ?, ?, ?, ?, 1, ?)`,
                        [
                            banner.seqId,
                            banner.title,
                            "Welcome To Our club",
                            "/auth/signin",
                            banner.imagePath,
                            banner.sourceKey,
                        ]
                    );
                }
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

function isSafeLink(link) {
    if (!link) return true;
    if (link.startsWith("/") && !link.startsWith("//")) return true;

    try {
        return ["http:", "https:"].includes(new URL(link).protocol);
    } catch {
        return false;
    }
}

async function insertBanner(values) {
    for (let attempt = 0; attempt < 5; attempt += 1) {
        const id = randomInt(1, 2 ** 31);
        try {
            await pool.execute(
                `INSERT INTO site_banners
                    (id, seq_id, title, sub_title, link, excerpt, content, event_date,
                     location, gallery_event_id, image_path, cloudinary_public_id, is_active)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
                [id, ...values]
            );
            return id;
        } catch (error) {
            if (error.code !== "ER_DUP_ENTRY" || attempt === 4) {
                throw error;
            }
        }
    }
}

export async function GET(request) {
    const url = new URL(request.url);
    const adminView = url.searchParams.get("admin") === "1";
    const bannerId = Number(url.searchParams.get("id"));
    if (adminView && !(await requireAdmin(request))) {
        return failure("Admin access required", 401);
    }

    try {
        await ensureBannerTable();
        if (Number.isSafeInteger(bannerId) && bannerId > 0) {
            const [banner] = await executeQuery(
                `SELECT b.id, b.seq_id, b.title, b.sub_title, b.link, b.excerpt, b.content,
                        b.event_date, b.location, b.gallery_event_id, b.image_path, b.is_active
                 FROM site_banners b
                 WHERE b.id = ? AND b.is_active = 1`,
                [bannerId]
            );
            if (!banner) return failure("Banner not found", 404);
            let gallery = null;
            if (banner.gallery_event_id) {
                const [event] = await executeQuery(
                    "SELECT id, title, event_date FROM site_gallery_events WHERE id = ? AND is_active = 1",
                    [banner.gallery_event_id]
                );
                if (event) {
                    const photos = await executeQuery(
                        "SELECT id, image_path FROM site_gallery_photos WHERE event_id = ? ORDER BY sort_order, id",
                        [event.id]
                    );
                    gallery = { ...event, photos };
                }
            }
            return NextResponse.json({ banner, gallery });
        }
        const banners = await executeQuery(
            adminView
                ? "SELECT id, seq_id, title, sub_title, link, excerpt, content, event_date, location, gallery_event_id, image_path, is_active, created_at FROM site_banners ORDER BY seq_id ASC, created_at DESC"
                : "SELECT id, seq_id, title, sub_title, link, excerpt, image_path FROM site_banners WHERE is_active = 1 ORDER BY seq_id ASC, created_at DESC"
        );
        return NextResponse.json({ banners });
    } catch (error) {
        console.error("Unable to load banners:", error);
        return failure("Unable to load banners", 500);
    }
}

export async function POST(request) {
    if (!(await requireAdmin(request))) {
        return failure("Admin access required", 401);
    }

    let storedImage;
    try {
        const formData = await request.formData();
        const title = String(formData.get("title") || "").trim();
        const subTitle = String(formData.get("sub_title") || "").trim();
        const link = String(formData.get("link") || "").trim();
        const excerpt = String(formData.get("excerpt") || "").trim();
        const content = String(formData.get("content") || "").trim();
        const eventDate = String(formData.get("event_date") || "").trim();
        const location = String(formData.get("location") || "").trim();
        const galleryEventIdValue = String(formData.get("gallery_event_id") || "").trim();
        const galleryEventId = galleryEventIdValue ? Number(galleryEventIdValue) : null;
        const seqId = Number(formData.get("seq_id"));
        const image = formData.get("image");

        if (!title || title.length > 180) {
            return failure("A title of 1 to 180 characters is required", 400);
        }
        if (subTitle.length > 255 || link.length > 500 || !isSafeLink(link)) {
            return failure("Subtitle or link is invalid", 400);
        }
        if (excerpt.length > 500 || location.length > 255) {
            return failure("Banner summary or location is too long", 400);
        }
        if (Buffer.byteLength(content, "utf8") > MAX_STORY_SIZE) {
            return failure("Full story must be smaller than 60 KB", 400);
        }
        if (eventDate && !/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) {
            return failure("Choose a valid event date", 400);
        }
        if (galleryEventId !== null && (!Number.isSafeInteger(galleryEventId) || galleryEventId < 1)) {
            return failure("Choose a valid gallery album", 400);
        }
        if (!Number.isSafeInteger(seqId) || seqId < 1 || seqId > 9999) {
            return failure("Sequence must be a whole number between 1 and 9999", 400);
        }
        if (!image || typeof image.arrayBuffer !== "function" || image.size === 0) {
            return failure("A cropped banner image is required", 400);
        }
        if (image.type !== "image/jpeg" || image.size > MAX_IMAGE_SIZE) {
            return failure("Use a cropped JPEG image smaller than 8 MB", 400);
        }

        const imageBuffer = Buffer.from(await image.arrayBuffer());
        if (
            imageBuffer.length < 3
            || imageBuffer[0] !== 0xff
            || imageBuffer[1] !== 0xd8
            || imageBuffer[2] !== 0xff
        ) {
            return failure("The uploaded file is not a valid JPEG image", 400);
        }

        await ensureBannerTable();
        storedImage = await saveMediaBuffer(imageBuffer, {
            extension: "jpg",
            mimeType: image.type,
            localDirectory: "banners",
            cloudinaryFolder: process.env.CLOUDINARY_BANNER_FOLDER || "afc-banners",
        });

        const bannerId = await insertBanner(
            [
                seqId,
                title,
                subTitle,
                link,
                excerpt,
                content,
                eventDate || null,
                location,
                galleryEventId,
                storedImage.assetPath,
                storedImage.publicId || null,
            ]
        );
        await recordAdminAction(request, {
            action: "create",
            resource: "banner",
            resourceId: bannerId,
        });
        return NextResponse.json({ id: bannerId }, { status: 201 });
    } catch (error) {
        if (storedImage?.filePath) {
            await fs.unlink(storedImage.filePath).catch((cleanupError) => {
                console.error("Unable to remove an unreferenced banner image:", cleanupError);
            });
        } else if (storedImage?.publicId) {
            await deleteCloudinaryAsset(storedImage.publicId).catch((cleanupError) => {
                console.error("Unable to remove an unreferenced Cloudinary banner image:", cleanupError);
            });
        }
        console.error("Unable to save banner:", error);
        return failure(error.status ? error.message : "Unable to save banner", error.status || 500);
    }
}

export async function PUT(request) {
    if (!(await requireAdmin(request))) {
        return failure("Admin access required", 401);
    }

    try {
        if (request.headers.get("content-type")?.includes("multipart/form-data")) {
            const formData = await request.formData();
            if (formData.get("action") !== "edit") {
                return failure("A valid banner edit action is required", 400);
            }

            const bannerId = Number(formData.get("id"));
            const title = String(formData.get("title") || "").trim();
            const subTitle = String(formData.get("sub_title") || "").trim();
            const link = String(formData.get("link") || "").trim();
            const excerpt = String(formData.get("excerpt") || "").trim();
            const content = String(formData.get("content") || "").trim();
            const eventDate = String(formData.get("event_date") || "").trim();
            const location = String(formData.get("location") || "").trim();
            const galleryEventIdValue = String(formData.get("gallery_event_id") || "").trim();
            const galleryEventId = galleryEventIdValue ? Number(galleryEventIdValue) : null;
            const seqId = Number(formData.get("seq_id"));
            const image = formData.get("image");

            if (!Number.isSafeInteger(bannerId) || bannerId < 1) {
                return failure("A valid banner id is required", 400);
            }
            if (!title || title.length > 180) {
                return failure("A title of 1 to 180 characters is required", 400);
            }
            if (subTitle.length > 255 || link.length > 500 || !isSafeLink(link)) {
                return failure("Subtitle or link is invalid", 400);
            }
            if (excerpt.length > 500 || location.length > 255) {
                return failure("Banner summary or location is too long", 400);
            }
            if (Buffer.byteLength(content, "utf8") > MAX_STORY_SIZE) {
                return failure("Full story must be smaller than 60 KB", 400);
            }
            if (eventDate && !/^\d{4}-\d{2}-\d{2}$/.test(eventDate)) {
                return failure("Choose a valid event date", 400);
            }
            if (galleryEventId !== null && (!Number.isSafeInteger(galleryEventId) || galleryEventId < 1)) {
                return failure("Choose a valid gallery album", 400);
            }
            if (!Number.isSafeInteger(seqId) || seqId < 1 || seqId > 9999) {
                return failure("Sequence must be a whole number between 1 and 9999", 400);
            }

            await ensureBannerTable();
            const [currentBanner] = await executeQuery(
                "SELECT image_path, cloudinary_public_id FROM site_banners WHERE id = ?",
                [bannerId]
            );
            if (!currentBanner) return failure("Banner not found", 404);

            let storedImage = null;
            if (image && typeof image.arrayBuffer === "function" && image.size > 0) {
                if (image.type !== "image/jpeg" || image.size > MAX_IMAGE_SIZE) {
                    return failure("Use a cropped JPEG banner image smaller than 8 MB", 400);
                }
                const imageBuffer = Buffer.from(await image.arrayBuffer());
                if (
                    imageBuffer.length < 3
                    || imageBuffer[0] !== 0xff
                    || imageBuffer[1] !== 0xd8
                    || imageBuffer[2] !== 0xff
                ) {
                    return failure("The uploaded file is not a valid JPEG image", 400);
                }
                storedImage = await saveMediaBuffer(imageBuffer, {
                    extension: "jpg",
                    mimeType: image.type,
                    localDirectory: "banners",
                    cloudinaryFolder: process.env.CLOUDINARY_BANNER_FOLDER || "afc-banners",
                });
            }

            try {
                await pool.execute(
                    `UPDATE site_banners
                     SET seq_id = ?, title = ?, sub_title = ?, link = ?, excerpt = ?, content = ?,
                         event_date = ?, location = ?, gallery_event_id = ?
                         ${storedImage ? ", image_path = ?, cloudinary_public_id = ?" : ""}
                     WHERE id = ?`,
                    storedImage
                        ? [
                            seqId, title, subTitle, link, excerpt, content, eventDate || null,
                            location, galleryEventId, storedImage.assetPath, storedImage.publicId || null, bannerId,
                        ]
                        : [
                            seqId, title, subTitle, link, excerpt, content, eventDate || null,
                            location, galleryEventId, bannerId,
                        ]
                );
            } catch (error) {
                if (storedImage?.filePath) {
                    await fs.unlink(storedImage.filePath).catch(() => {});
                } else if (storedImage?.publicId) {
                    await deleteCloudinaryAsset(storedImage.publicId).catch(() => {});
                }
                throw error;
            }

            let cleanupWarning = false;
            if (storedImage) {
                try {
                    if (currentBanner.cloudinary_public_id) {
                        await deleteCloudinaryAsset(currentBanner.cloudinary_public_id);
                    } else if (currentBanner.image_path) {
                        const uploadRoot = path.resolve(process.cwd(), "public", "uploads", "banners");
                        const imagePath = path.resolve(process.cwd(), "public", currentBanner.image_path.replace(/^\/+/, ""));
                        if (imagePath.startsWith(`${uploadRoot}${path.sep}`)) {
                            await fs.unlink(imagePath).catch((error) => {
                                if (error.code !== "ENOENT") throw error;
                            });
                        }
                    }
                } catch (cleanupError) {
                    cleanupWarning = true;
                    console.error("Unable to remove replaced banner image:", cleanupError);
                }
            }

            await recordAdminAction(request, {
                action: "update",
                resource: "banner",
                resourceId: bannerId,
            });
            return NextResponse.json({ success: true, cleanupWarning });
        }

        const { id, is_active: isActive } = await request.json();
        const bannerId = Number(id);
        if (!Number.isSafeInteger(bannerId) || bannerId < 1 || typeof isActive !== "boolean") {
            return failure("A valid banner id and active status are required", 400);
        }

        await ensureBannerTable();
        const result = await executeQuery(
            "UPDATE site_banners SET is_active = ? WHERE id = ?",
            [isActive ? 1 : 0, bannerId]
        );
        if (result.affectedRows === 0) {
            return failure("Banner not found", 404);
        }
        await recordAdminAction(request, {
            action: "update",
            resource: "banner",
            resourceId: bannerId,
            details: { isActive },
        });
        return NextResponse.json({ success: true });
    } catch (error) {
        console.error("Unable to update banner:", error);
        return failure("Unable to update banner", 500);
    }
}

export async function DELETE(request) {
    if (!(await requireAdmin(request))) {
        return failure("Admin access required", 401);
    }

    try {
        const { id } = await request.json();
        const bannerId = Number(id);
        if (!Number.isSafeInteger(bannerId) || bannerId < 1) {
            return failure("A valid banner id is required", 400);
        }

        await ensureBannerTable();
        const [banner] = await executeQuery(
            "SELECT image_path, cloudinary_public_id FROM site_banners WHERE id = ?",
            [bannerId]
        );
        if (!banner) return failure("Banner not found", 404);

        if (banner.cloudinary_public_id) {
            await deleteCloudinaryAsset(banner.cloudinary_public_id);
        }
        await executeQuery("DELETE FROM site_banners WHERE id = ?", [bannerId]);
        await recordAdminAction(request, {
            action: "delete",
            resource: "banner",
            resourceId: bannerId,
        });

        const uploadRoot = path.resolve(process.cwd(), "public", "uploads", "banners");
        const imagePath = path.resolve(process.cwd(), "public", banner.image_path.replace(/^\/+/, ""));
        if (imagePath.startsWith(`${uploadRoot}${path.sep}`)) {
            await fs.unlink(imagePath).catch((error) => {
                if (error.code !== "ENOENT") throw error;
            });
        }

        return NextResponse.json({ success: true });
    } catch (error) {
        console.error("Unable to delete banner:", error);
        return failure("Unable to delete banner", 500);
    }
}
