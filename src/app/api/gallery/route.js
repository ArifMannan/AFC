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
const MAX_PHOTOS_PER_REQUEST = 20;
const DEFAULT_PHOTOS = [
    "img-0.jpeg", "img-1.jpg", "img-2.jpg", "img-3.jpg", "img-4.jpg", "img-5.jpg",
    "img-6.jpg", "img-7.jpg", "img-8.jpg", "img-9.jpg", "img-10.jpg", "img-11.jpg",
    "img-12.jpg", "img-13.jpg", "img-14.jpg", "img-15.jpg", "img-17.jpg", "img-18.jpg",
    "img-19.jpg", "img-20.jpg", "img-21.jpg",
];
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

let schemaPromise;

function failure(message, status) {
    return NextResponse.json({ error: message }, { status });
}

async function requireAdmin(request) {
    const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
    return hasAdminAccess(token?.role);
}

async function ensureGalleryTables() {
    if (!schemaPromise) {
        schemaPromise = (async () => {
            await executeQuery(`
                CREATE TABLE IF NOT EXISTS site_gallery_events (
                    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
                    title VARCHAR(180) NOT NULL,
                    event_date DATE NULL,
                    sort_order INT UNSIGNED NOT NULL DEFAULT 0,
                    is_active TINYINT(1) NOT NULL DEFAULT 1,
                    source_key VARCHAR(64) NULL,
                    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    UNIQUE KEY uq_site_gallery_events_source_key (source_key),
                    KEY idx_site_gallery_events_order (is_active, sort_order, id)
                )
            `);
            await executeQuery(`
                CREATE TABLE IF NOT EXISTS site_gallery_photos (
                    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
                    event_id INT UNSIGNED NOT NULL,
                    image_path VARCHAR(500) NOT NULL,
                    cloudinary_public_id VARCHAR(255) NULL,
                    sort_order INT UNSIGNED NOT NULL DEFAULT 0,
                    source_key VARCHAR(64) NULL,
                    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    UNIQUE KEY uq_site_gallery_photos_source_key (source_key),
                    KEY idx_site_gallery_photos_event_order (event_id, sort_order, id),
                    CONSTRAINT fk_site_gallery_photos_event
                        FOREIGN KEY (event_id) REFERENCES site_gallery_events(id) ON DELETE CASCADE
                )
            `);
            await executeQuery(`
                CREATE TABLE IF NOT EXISTS site_gallery_settings (
                    setting_key VARCHAR(64) NOT NULL,
                    setting_value VARCHAR(255) NOT NULL,
                    PRIMARY KEY (setting_key)
                )
            `);

            const [seedState] = await executeQuery(
                "SELECT setting_value FROM site_gallery_settings WHERE setting_key = 'defaults_seeded'"
            );
            if (!seedState) {
                await executeQuery(
                    `INSERT IGNORE INTO site_gallery_events (title, sort_order, source_key)
                     VALUES ('Club Moments', 0, 'legacy-gallery')`
                );
                const [event] = await executeQuery(
                    "SELECT id FROM site_gallery_events WHERE source_key = 'legacy-gallery'"
                );
                if (!event) throw new Error("Unable to seed the existing photo gallery");

                for (const [index, filename] of DEFAULT_PHOTOS.entries()) {
                    await executeQuery(
                        `INSERT IGNORE INTO site_gallery_photos
                            (event_id, image_path, sort_order, source_key)
                         VALUES (?, ?, ?, ?)`,
                        [
                            event.id,
                            `/static/images/gallery/${filename}`,
                            index,
                            `legacy-photo-${index + 1}`,
                        ]
                    );
                }
                await executeQuery(
                    "INSERT IGNORE INTO site_gallery_settings (setting_key, setting_value) VALUES ('defaults_seeded', '1')"
                );
            }
        })().catch((error) => {
            schemaPromise = null;
            throw error;
        });
    }

    await schemaPromise;
}

function normalizeEventDate(value) {
    if (value === null || value === undefined || value === "") return null;
    const date = String(value);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return undefined;
    const parsedDate = new Date(`${date}T00:00:00.000Z`);
    return Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date
        ? undefined
        : date;
}

function validateCloudinaryPhoto(photo) {
    if (!photo || typeof photo !== "object") return "An uploaded photo is invalid";
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const folder = process.env.CLOUDINARY_GALLERY_FOLDER || "afc-gallery";
    let parsedPath;
    try {
        parsedPath = new URL(photo.image_path);
    } catch {
        return "An uploaded photo URL is invalid";
    }
    const publicId = typeof photo.public_id === "string"
        ? photo.public_id.startsWith(`${folder}/`) ? photo.public_id.slice(folder.length + 1) : photo.public_id
        : "";
    if (
        !cloudName
        || parsedPath.protocol !== "https:"
        || parsedPath.hostname !== "res.cloudinary.com"
        || !parsedPath.pathname.startsWith(`/${cloudName}/image/upload/`)
        || !/^[\da-f-]{36}$/i.test(publicId)
    ) {
        return "The uploaded photo does not match the signed Cloudinary upload";
    }
    return null;
}

async function removeGalleryImage(photo) {
    if (photo.cloudinary_public_id) {
        await deleteCloudinaryAsset(photo.cloudinary_public_id);
        return;
    }
    if (!photo.image_path) return;

    const uploadRoot = path.resolve(process.cwd(), "public", "uploads", "gallery");
    const localImagePath = path.resolve(process.cwd(), "public", photo.image_path.replace(/^\/+/, ""));
    if (localImagePath.startsWith(`${uploadRoot}${path.sep}`)) {
        await fs.unlink(localImagePath).catch((error) => {
            if (error.code !== "ENOENT") throw error;
        });
    }
}

async function cleanupPhotos(photos) {
    let cleanupFailed = false;
    for (const photo of photos) {
        try {
            await removeGalleryImage(photo);
        } catch (error) {
            cleanupFailed = true;
            console.error("Unable to remove an unreferenced gallery photo:", error);
        }
    }
    return cleanupFailed;
}

function validUnattachedCloudinaryPhotos(photos) {
    return photos
        .filter((photo) => photo && !validateCloudinaryPhoto(photo))
        .map((photo) => ({
            image_path: photo.image_path,
            cloudinary_public_id: photo.public_id,
        }));
}

async function failureAfterCloudinaryCleanup(photos, message, status) {
    if (await cleanupPhotos(validUnattachedCloudinaryPhotos(photos))) {
        return failure("Unable to clean up uploaded gallery photos", 502);
    }
    return failure(message, status);
}

async function storePhotos(files, cloudinaryPhotos) {
    if (files.length + cloudinaryPhotos.length < 1 || files.length + cloudinaryPhotos.length > MAX_PHOTOS_PER_REQUEST) {
        throw Object.assign(new Error(`Choose between 1 and ${MAX_PHOTOS_PER_REQUEST} photos at a time`), { status: 400 });
    }

    const storedPhotos = [];
    try {
        const validCloudinaryPhotos = [];
        let cloudinaryValidationError = null;
        for (const photo of cloudinaryPhotos) {
            const imageError = validateCloudinaryPhoto(photo);
            if (imageError) {
                cloudinaryValidationError = imageError;
            } else {
                validCloudinaryPhotos.push({
                    image_path: photo.image_path,
                    cloudinary_public_id: photo.public_id,
                });
            }
        }
        if (cloudinaryValidationError) {
            await cleanupPhotos(validCloudinaryPhotos);
            throw Object.assign(new Error(cloudinaryValidationError), { status: 400 });
        }
        storedPhotos.push(...validCloudinaryPhotos);

        for (const file of files) {
            const imageType = imageTypes.get(file.type);
            if (!imageType || file.size < 1 || file.size > MAX_IMAGE_SIZE) {
                throw Object.assign(new Error("Use JPG, PNG, or WebP photos up to 8 MB each"), { status: 400 });
            }
            const imageBuffer = Buffer.from(await file.arrayBuffer());
            if (!imageType.isValid(imageBuffer)) {
                throw Object.assign(new Error("An uploaded file does not match its image type"), { status: 400 });
            }
            const storedImage = await saveMediaBuffer(imageBuffer, {
                extension: imageType.extension,
                mimeType: file.type,
                localDirectory: "gallery",
                cloudinaryFolder: process.env.CLOUDINARY_GALLERY_FOLDER || "afc-gallery",
            });
            storedPhotos.push({
                image_path: storedImage.assetPath,
                cloudinary_public_id: storedImage.publicId || null,
                filePath: storedImage.filePath,
            });
        }
        return storedPhotos;
    } catch (error) {
        await cleanupPhotos(storedPhotos);
        throw error;
    }
}

async function readRequestBody(request) {
    if (request.headers.get("content-type")?.includes("application/json")) {
        const body = await request.json();
        return {
            eventId: body.event_id ? Number(body.event_id) : null,
            title: body.title,
            eventDate: body.event_date,
            files: [],
            cloudinaryPhotos: Array.isArray(body.photos) ? body.photos : [],
        };
    }

    const formData = await request.formData();
    return {
        eventId: formData.get("event_id") ? Number(formData.get("event_id")) : null,
        title: formData.get("title"),
        eventDate: formData.get("event_date"),
        files: formData.getAll("photos").filter((file) => typeof file.arrayBuffer === "function" && file.size > 0),
        cloudinaryPhotos: [],
    };
}

export async function GET(request) {
    const adminView = new URL(request.url).searchParams.get("admin") === "1";
    if (adminView && !(await requireAdmin(request))) {
        return failure("Admin access required", 401);
    }

    try {
        await ensureGalleryTables();
        const rows = await executeQuery(
            `SELECT
                e.id AS event_id, e.title, e.event_date, e.sort_order AS event_sort_order,
                e.is_active, p.id AS photo_id, p.image_path, p.sort_order AS photo_sort_order
             FROM site_gallery_events e
             LEFT JOIN site_gallery_photos p ON p.event_id = e.id
             ${adminView ? "" : "WHERE e.is_active = 1"}
             ORDER BY e.sort_order, e.id, p.sort_order, p.id`
        );
        const eventsById = new Map();
        for (const row of rows) {
            if (!eventsById.has(row.event_id)) {
                eventsById.set(row.event_id, {
                    id: row.event_id,
                    title: row.title,
                    event_date: row.event_date,
                    sort_order: row.event_sort_order,
                    is_active: Boolean(row.is_active),
                    photos: [],
                });
            }
            if (row.photo_id) {
                eventsById.get(row.event_id).photos.push({
                    id: row.photo_id,
                    image_path: row.image_path,
                    sort_order: row.photo_sort_order,
                });
            }
        }
        return NextResponse.json({
            events: [...eventsById.values()],
            directUpload: Boolean(process.env.VERCEL),
        });
    } catch (error) {
        console.error("Unable to load photo gallery:", error);
        return failure("Unable to load the photo gallery", 500);
    }
}

export async function POST(request) {
    if (!(await requireAdmin(request))) return failure("Admin access required", 401);

    let requestBody;
    let storedPhotos = [];
    let newEventId = null;
    const insertedPhotoIds = [];
    try {
        const body = await readRequestBody(request);
        requestBody = body;
        await ensureGalleryTables();

        let eventId = body.eventId;
        if (eventId !== null) {
            if (!Number.isSafeInteger(eventId) || eventId < 1) {
                return await failureAfterCloudinaryCleanup(
                    body.cloudinaryPhotos,
                    "A valid album is required",
                    400
                );
            }
            const [event] = await executeQuery("SELECT id FROM site_gallery_events WHERE id = ?", [eventId]);
            if (!event) {
                return await failureAfterCloudinaryCleanup(
                    body.cloudinaryPhotos,
                    "Gallery album not found",
                    404
                );
            }
        } else {
            const title = String(body.title || "").trim();
            const eventDate = normalizeEventDate(body.eventDate);
            if (!title || title.length > 180) {
                return await failureAfterCloudinaryCleanup(
                    body.cloudinaryPhotos,
                    "Album title is required and must be 180 characters or fewer",
                    400
                );
            }
            if (eventDate === undefined) {
                return await failureAfterCloudinaryCleanup(body.cloudinaryPhotos, "Choose a valid event date", 400);
            }
            const [count] = await executeQuery("SELECT COUNT(*) AS event_count FROM site_gallery_events");
            const [result] = await pool.execute(
                "INSERT INTO site_gallery_events (title, event_date, sort_order) VALUES (?, ?, ?)",
                [title, eventDate, count.event_count]
            );
            eventId = result.insertId;
            newEventId = eventId;
        }

        storedPhotos = await storePhotos(body.files, body.cloudinaryPhotos);
        const [nextOrder] = await executeQuery(
            "SELECT COALESCE(MAX(sort_order), -1) + 1 AS next_order FROM site_gallery_photos WHERE event_id = ?",
            [eventId]
        );
        const firstPhotoOrder = Number(nextOrder.next_order);
        for (const [index, photo] of storedPhotos.entries()) {
            const [result] = await pool.execute(
                `INSERT INTO site_gallery_photos
                    (event_id, image_path, cloudinary_public_id, sort_order)
                 VALUES (?, ?, ?, ?)`,
                [eventId, photo.image_path, photo.cloudinary_public_id, firstPhotoOrder + index]
            );
            insertedPhotoIds.push(result.insertId);
        }
        await recordAdminAction(request, {
            action: newEventId ? "create" : "add_photos",
            resource: "gallery_album",
            resourceId: eventId,
            details: { photoCount: insertedPhotoIds.length },
        });
        return NextResponse.json({ success: true, event_id: eventId });
    } catch (error) {
        let photoRecordsRemain = false;
        if (insertedPhotoIds.length > 0) {
            const placeholders = insertedPhotoIds.map(() => "?").join(", ");
            await executeQuery(
                `DELETE FROM site_gallery_photos WHERE id IN (${placeholders})`,
                insertedPhotoIds
            ).catch((cleanupError) => {
                photoRecordsRemain = true;
                console.error("Unable to remove incomplete gallery photo records:", cleanupError);
            });
        }
        if (newEventId) {
            try {
                await executeQuery("DELETE FROM site_gallery_events WHERE id = ?", [newEventId]);
                photoRecordsRemain = false;
            } catch (cleanupError) {
                photoRecordsRemain = true;
                console.error("Unable to remove a failed gallery album:", cleanupError);
            }
        }
        if (photoRecordsRemain) {
            console.error("Retaining gallery photo files because a database row still references them.");
        } else {
            const cleanupTargets = storedPhotos.length > 0
                ? storedPhotos
                : validUnattachedCloudinaryPhotos(requestBody?.cloudinaryPhotos || []);
            await cleanupPhotos(cleanupTargets);
        }
        console.error("Unable to save gallery album photos:", error);
        return failure(error.status ? error.message : "Unable to save gallery photos", error.status || 500);
    }
}

export async function PUT(request) {
    if (!(await requireAdmin(request))) return failure("Admin access required", 401);

    try {
        const body = await request.json();
        if (body.action === "move-photo") {
            const photoId = Number(body.photo_id);
            const targetEventId = Number(body.event_id);
            if (!Number.isSafeInteger(photoId) || photoId < 1) return failure("A valid photo is required", 400);
            if (!Number.isSafeInteger(targetEventId) || targetEventId < 1) return failure("A valid destination album is required", 400);
            await ensureGalleryTables();
            const [photo] = await executeQuery("SELECT id FROM site_gallery_photos WHERE id = ?", [photoId]);
            if (!photo) return failure("Gallery photo not found", 404);
            const [event] = await executeQuery("SELECT id FROM site_gallery_events WHERE id = ?", [targetEventId]);
            if (!event) return failure("Destination album not found", 404);
            const [nextOrder] = await executeQuery(
                "SELECT COALESCE(MAX(sort_order), -1) + 1 AS next_order FROM site_gallery_photos WHERE event_id = ?",
                [targetEventId]
            );
            await executeQuery(
                "UPDATE site_gallery_photos SET event_id = ?, sort_order = ? WHERE id = ?",
                [targetEventId, Number(nextOrder.next_order), photoId]
            );
            await recordAdminAction(request, {
                action: "move_photo",
                resource: "gallery_photo",
                resourceId: photoId,
                details: { destinationAlbumId: targetEventId },
            });
            return NextResponse.json({ success: true });
        }

        const eventId = Number(body.id);
        const title = String(body.title || "").trim();
        const eventDate = normalizeEventDate(body.event_date);
        const sortOrder = Number(body.sort_order);
        const isActive = body.is_active;
        if (!Number.isSafeInteger(eventId) || eventId < 1) return failure("A valid album is required", 400);
        if (!title || title.length > 180) return failure("Album title is required and must be 180 characters or fewer", 400);
        if (eventDate === undefined) return failure("Choose a valid event date", 400);
        if (!Number.isSafeInteger(sortOrder) || sortOrder < 0 || sortOrder > 9999) {
            return failure("Album order must be a whole number between 0 and 9999", 400);
        }
        if (typeof isActive !== "boolean") return failure("Provide a valid album visibility status", 400);

        await ensureGalleryTables();
        const [result] = await pool.execute(
            "UPDATE site_gallery_events SET title = ?, event_date = ?, sort_order = ?, is_active = ? WHERE id = ?",
            [title, eventDate, sortOrder, isActive ? 1 : 0, eventId]
        );
        if (result.affectedRows === 0) {
            const [event] = await executeQuery("SELECT id FROM site_gallery_events WHERE id = ?", [eventId]);
            if (!event) return failure("Gallery album not found", 404);
        }
        await recordAdminAction(request, {
            action: "update",
            resource: "gallery_album",
            resourceId: eventId,
        });
        return NextResponse.json({ success: true });
    } catch (error) {
        console.error("Unable to update gallery album:", error);
        return failure("Unable to update the gallery album", 500);
    }
}

export async function DELETE(request) {
    if (!(await requireAdmin(request))) return failure("Admin access required", 401);

    try {
        const body = await request.json();
        if (body.type === "unattached") {
            if (!Array.isArray(body.photos) || body.photos.length > MAX_PHOTOS_PER_REQUEST) {
                return failure("A valid photo list is required", 400);
            }
            const validatedPhotos = [];
            let validationError = null;
            for (const photo of body.photos) {
                const imageError = validateCloudinaryPhoto(photo);
                if (imageError) {
                    validationError = imageError;
                } else {
                    validatedPhotos.push({
                        image_path: photo.image_path,
                        cloudinary_public_id: photo.public_id,
                    });
                }
            }
            if (validationError) {
                const cleanupFailed = await cleanupPhotos(validatedPhotos);
                if (cleanupFailed) return failure("Unable to clean up uploaded gallery photos", 502);
                return failure(validationError, 400);
            }
            if (await cleanupPhotos(validatedPhotos)) {
                return failure("Unable to clean up uploaded gallery photos", 502);
            }
            return NextResponse.json({ success: true });
        }

        const { type, id } = body;
        const recordId = Number(id);
        if (!Number.isSafeInteger(recordId) || recordId < 1) return failure("A valid gallery record is required", 400);
        if (type !== "event" && type !== "photo") return failure("Choose a valid gallery record type", 400);
        await ensureGalleryTables();

        if (type === "photo") {
            const [photo] = await executeQuery(
                "SELECT id, image_path, cloudinary_public_id FROM site_gallery_photos WHERE id = ?",
                [recordId]
            );
            if (!photo) return failure("Gallery photo not found", 404);
            await executeQuery("DELETE FROM site_gallery_photos WHERE id = ?", [recordId]);
            await recordAdminAction(request, {
                action: "delete",
                resource: "gallery_photo",
                resourceId: recordId,
            });
            try {
                await removeGalleryImage(photo);
            } catch (error) {
                console.error("Unable to remove deleted gallery photo:", error);
                return NextResponse.json({ success: true, cleanupWarning: true });
            }
            return NextResponse.json({ success: true, cleanupWarning: false });
        }

        const photos = await executeQuery(
            "SELECT image_path, cloudinary_public_id FROM site_gallery_photos WHERE event_id = ?",
            [recordId]
        );
        const [event] = await executeQuery("SELECT id FROM site_gallery_events WHERE id = ?", [recordId]);
        if (!event) return failure("Gallery album not found", 404);
        await executeQuery("DELETE FROM site_gallery_events WHERE id = ?", [recordId]);
        await recordAdminAction(request, {
            action: "delete",
            resource: "gallery_album",
            resourceId: recordId,
            details: { photoCount: photos.length },
        });
        let cleanupWarning = false;
        for (const photo of photos) {
            try {
                await removeGalleryImage(photo);
            } catch (error) {
                cleanupWarning = true;
                console.error("Unable to remove deleted gallery photo:", error);
            }
        }
        return NextResponse.json({ success: true, cleanupWarning });
    } catch (error) {
        console.error("Unable to delete gallery content:", error);
        return failure("Unable to delete gallery content", 500);
    }
}
