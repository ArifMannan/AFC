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

const MAX_IMAGE_SIZE = 4 * 1024 * 1024;
const allowedTypes = new Map([
    ["image/jpeg", { extension: "jpg", signature: (bytes) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff }],
    ["image/png", { extension: "png", signature: (bytes) => bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])) }],
    ["image/gif", { extension: "gif", signature: (bytes) => bytes.subarray(0, 3).toString() === "GIF" }],
    ["image/webp", { extension: "webp", signature: (bytes) => bytes.subarray(0, 4).toString() === "RIFF" && bytes.subarray(8, 12).toString() === "WEBP" }],
]);

let schemaPromise;

async function ensureNoticesTable() {
    if (!schemaPromise) {
        schemaPromise = executeQuery(`
            CREATE TABLE IF NOT EXISTS site_notices (
                id INT UNSIGNED NOT NULL AUTO_INCREMENT,
                title VARCHAR(180) NOT NULL DEFAULT '',
                link VARCHAR(500) NULL,
                image_path VARCHAR(500) NOT NULL,
                cloudinary_public_id VARCHAR(255) NULL,
                is_active TINYINT(1) NOT NULL DEFAULT 1,
                created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                KEY idx_site_notices_active (is_active, created_at)
            )
        `).then(async () => {
            const columns = await executeQuery(
                "SHOW COLUMNS FROM site_notices LIKE 'cloudinary_public_id'"
            );
            if (columns.length === 0) {
                try {
                    await executeQuery(
                        "ALTER TABLE site_notices ADD COLUMN cloudinary_public_id VARCHAR(255) NULL AFTER image_path"
                    );
                } catch (error) {
                    if (error.code !== "ER_DUP_FIELDNAME") throw error;
                }
            }
            const linkColumn = await executeQuery("SHOW COLUMNS FROM site_notices LIKE 'link'");
            if (linkColumn.length === 0) {
                try {
                    await executeQuery("ALTER TABLE site_notices ADD COLUMN link VARCHAR(500) NULL AFTER title");
                } catch (error) {
                    if (error.code !== "ER_DUP_FIELDNAME") throw error;
                }
            }
        }).catch((error) => {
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
    if (link.startsWith("/") && !link.startsWith("//")) return !link.includes("\\");

    try {
        return ["http:", "https:"].includes(new URL(link).protocol);
    } catch {
        return false;
    }
}

export async function GET(request) {
    const adminView = new URL(request.url).searchParams.get("admin") === "1";
    if (adminView && !(await requireAdmin(request))) {
        return failure("Admin access required", 401);
    }

    try {
        await ensureNoticesTable();
        if (adminView) {
            const notices = await executeQuery(
                "SELECT id, title, link, image_path, is_active, created_at FROM site_notices ORDER BY created_at DESC"
            );
            return NextResponse.json({ notices });
        }

        const notices = await executeQuery(
            "SELECT id, title, link, image_path, created_at FROM site_notices WHERE is_active = 1 ORDER BY created_at DESC"
        );
        return NextResponse.json({ notices, notice: notices[0] || null });
    } catch (error) {
        console.error("Unable to load site notices:", error);
        return failure("Unable to load notices", 500);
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
        const link = String(formData.get("link") || "").trim();
        const image = formData.get("image");

        if (title.length > 180) {
            return failure("Title must be 180 characters or fewer", 400);
        }
        if (link.length > 500 || !isSafeLink(link)) {
            return failure("Enter a valid website URL or a path on this site", 400);
        }
        if (!image || typeof image.arrayBuffer !== "function" || image.size === 0) {
            return failure("An image is required", 400);
        }
        if (image.size > MAX_IMAGE_SIZE) {
            return failure("Image must be 8 MB or smaller", 400);
        }

        const imageType = allowedTypes.get(image.type);
        if (!imageType) {
            return failure("Upload a JPG, PNG, GIF, or WebP image", 400);
        }

        const imageBuffer = Buffer.from(await image.arrayBuffer());
        if (!imageType.signature(imageBuffer)) {
            return failure("The uploaded file is not a valid image", 400);
        }

        await ensureNoticesTable();
        storedImage = await saveMediaBuffer(imageBuffer, {
            ...imageType,
            mimeType: image.type,
            localDirectory: "notices",
            cloudinaryFolder: process.env.CLOUDINARY_API_FOLDER || "afc-notices",
        });

        const connection = await pool.getConnection();
        try {
            await connection.beginTransaction();
            const [result] = await connection.execute(
                "INSERT INTO site_notices (title, link, image_path, cloudinary_public_id, is_active) VALUES (?, ?, ?, ?, 1)",
                [title, link || null, storedImage.assetPath, storedImage.publicId || null]
            );
            await connection.commit();
            await recordAdminAction(request, {
                action: "create",
                resource: "site_notice",
                resourceId: result.insertId,
            });
            return NextResponse.json({ id: result.insertId }, { status: 201 });
        } catch (error) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }
    } catch (error) {
        if (storedImage?.filePath) {
            await fs.unlink(storedImage.filePath).catch((cleanupError) => {
                console.error("Unable to remove an unreferenced notice image:", cleanupError);
            });
        } else if (storedImage?.publicId) {
            await deleteCloudinaryAsset(storedImage.publicId).catch((cleanupError) => {
                console.error("Unable to remove an unreferenced Cloudinary notice image:", cleanupError);
            });
        }
        console.error("Unable to save site notice:", error);
        return failure(error.status ? error.message : "Unable to save notice", error.status || 500);
    }
}

export async function PUT(request) {
    if (!(await requireAdmin(request))) {
        return failure("Admin access required", 401);
    }

    try {
        const { id, is_active: isActive } = await request.json();
        const noticeId = Number(id);
        if (!Number.isSafeInteger(noticeId) || noticeId < 1 || typeof isActive !== "boolean") {
            return failure("A valid notice id and active status are required", 400);
        }

        await ensureNoticesTable();
        const connection = await pool.getConnection();
        try {
            await connection.beginTransaction();
            const [existingNotices] = await connection.execute(
                "SELECT id FROM site_notices WHERE id = ? FOR UPDATE",
                [noticeId]
            );
            if (existingNotices.length === 0) {
                await connection.rollback();
                return failure("Notice not found", 404);
            }
            await connection.execute(
                "UPDATE site_notices SET is_active = ? WHERE id = ?",
                [isActive ? 1 : 0, noticeId]
            );
            await connection.commit();
            await recordAdminAction(request, {
                action: "update",
                resource: "site_notice",
                resourceId: noticeId,
                details: { isActive },
            });
            return NextResponse.json({ success: true });
        } catch (error) {
            await connection.rollback();
            throw error;
        } finally {
            connection.release();
        }
    } catch (error) {
        console.error("Unable to update site notice:", error);
        return failure("Unable to update notice", 500);
    }
}

export async function DELETE(request) {
    if (!(await requireAdmin(request))) {
        return failure("Admin access required", 401);
    }

    try {
        const { id } = await request.json();
        const noticeId = Number(id);
        if (!Number.isSafeInteger(noticeId) || noticeId < 1) {
            return failure("A valid notice id is required", 400);
        }

        await ensureNoticesTable();
        const [notice] = await executeQuery(
            "SELECT image_path, cloudinary_public_id FROM site_notices WHERE id = ?",
            [noticeId]
        );
        if (!notice) return failure("Notice not found", 404);

        if (notice.cloudinary_public_id) {
            await deleteCloudinaryAsset(notice.cloudinary_public_id);
        }
        await executeQuery("DELETE FROM site_notices WHERE id = ?", [noticeId]);
        await recordAdminAction(request, {
            action: "delete",
            resource: "site_notice",
            resourceId: noticeId,
        });
        const uploadRoot = path.resolve(process.cwd(), "public", "uploads", "notices");
        const imagePath = path.resolve(process.cwd(), "public", notice.image_path.replace(/^\/+/, ""));
        if (imagePath.startsWith(`${uploadRoot}${path.sep}`)) {
            await fs.unlink(imagePath).catch((error) => {
                if (error.code !== "ENOENT") throw error;
            });
        }
        return NextResponse.json({ success: true });
    } catch (error) {
        console.error("Unable to delete site notice:", error);
        return failure("Unable to delete notice", 500);
    }
}
