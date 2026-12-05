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
const MAX_PDF_SIZE = 20 * 1024 * 1024;
const DEFAULT_RESULTS = [
    { year: 2024, sourceKey: "default-result-2024", filePath: "/static/images/scholarship-result/result-2024.jpg" },
    { year: 2023, sourceKey: "default-result-2023", filePath: "/static/images/scholarship-result/result-2023.jpg" },
    { year: 2022, sourceKey: "default-result-2022", filePath: "/static/images/scholarship-result/result-2022.jpg" },
    { year: 2019, sourceKey: "default-result-2019", filePath: "/static/images/scholarship-result/result-2019.jpg" },
];
const allowedFiles = new Map([
    ["application/pdf", {
        extension: "pdf",
        fileType: "pdf",
        resourceType: "raw",
        isValid: (bytes) => bytes.subarray(0, 5).toString() === "%PDF-",
    }],
    ["image/jpeg", {
        extension: "jpg",
        fileType: "image",
        resourceType: "image",
        isValid: (bytes) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
    }],
    ["image/png", {
        extension: "png",
        fileType: "image",
        resourceType: "image",
        isValid: (bytes) => bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
    }],
    ["image/webp", {
        extension: "webp",
        fileType: "image",
        resourceType: "image",
        isValid: (bytes) => bytes.subarray(0, 4).toString() === "RIFF" && bytes.subarray(8, 12).toString() === "WEBP",
    }],
]);

let schemaPromise;

async function ensureResultsTable() {
    if (!schemaPromise) {
        schemaPromise = (async () => {
            const existingTables = await executeQuery(
                "SELECT TABLE_NAME FROM information_schema.tables WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ?",
                ["scholarship_results"]
            );
            const tableExists = existingTables.length > 0;

            await executeQuery(`
                CREATE TABLE IF NOT EXISTS scholarship_results (
                    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
                    year SMALLINT UNSIGNED NOT NULL,
                    title VARCHAR(180) NOT NULL,
                    subtitle VARCHAR(255) NOT NULL DEFAULT '',
                    file_path VARCHAR(500) NOT NULL,
                    file_type ENUM('pdf', 'image') NOT NULL,
                    cloudinary_public_id VARCHAR(255) NULL,
                    is_active TINYINT(1) NOT NULL DEFAULT 1,
                    source_key VARCHAR(64) NULL,
                    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    UNIQUE KEY uq_scholarship_results_source_key (source_key),
                    KEY idx_scholarship_results_active (is_active, year, created_at)
                )
            `);

            if (!tableExists) {
                for (const result of DEFAULT_RESULTS) {
                    await executeQuery(
                        `INSERT IGNORE INTO scholarship_results
                            (year, title, subtitle, file_path, file_type, is_active, source_key)
                         VALUES (?, ?, ?, ?, 'image', 1, ?)`,
                        [
                            result.year,
                            `Adarsha Futanta Club Scholarship Examination ${result.year}`,
                            "Class Eight for both School & Madrasa",
                            result.filePath,
                            result.sourceKey,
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

async function insertScholarshipResult(values) {
    for (let attempt = 0; attempt < 5; attempt += 1) {
        const id = randomInt(1, 2 ** 31);
        try {
            await pool.execute(
                `INSERT INTO scholarship_results
                    (id, year, title, subtitle, file_path, file_type, cloudinary_public_id, is_active)
                 VALUES (?, ?, ?, ?, ?, ?, ?, 1)`,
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

function validateResultDetails(year, title, subtitle) {
    if (!Number.isSafeInteger(year) || year < 1900 || year > 2200) {
        return "Enter a valid exam year";
    }
    if (!title || title.length > 180 || subtitle.length > 255) {
        return "A title of 1 to 180 characters and subtitle of up to 255 characters are allowed";
    }
    return null;
}

async function saveCloudinaryResult(request) {
    let uploadedAsset;
    try {
        const { year: inputYear, title: inputTitle, subtitle: inputSubtitle, file_type: fileType, file_path: filePath, public_id: publicId } = await request.json();
        const year = Number(inputYear);
        const title = String(inputTitle || "").trim();
        const subtitle = String(inputSubtitle || "").trim();
        const detailsError = validateResultDetails(year, title, subtitle);
        if (detailsError) return failure(detailsError, 400);
        if (fileType !== "pdf" && fileType !== "image") {
            return failure("Choose a valid result file type", 400);
        }

        const resourceType = fileType === "pdf" ? "raw" : "image";
        const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
        const folder = process.env.CLOUDINARY_RESULTS_FOLDER || "afc-scholarship-results";
        if (!cloudName || !process.env.CLOUDINARY_API_KEY || !process.env.CLOUDINARY_API_SECRET) {
            return failure("Cloudinary is not configured for direct uploads", 503);
        }

        let parsedPath;
        try {
            parsedPath = new URL(filePath);
        } catch {
            return failure("The uploaded file URL is invalid", 400);
        }
        const idPattern = fileType === "pdf" ? /^[\da-f-]{36}\.pdf$/i : /^[\da-f-]{36}$/i;
        const relativePublicId = typeof publicId === "string"
            ? publicId.startsWith(`${folder}/`) ? publicId.slice(folder.length + 1) : publicId
            : "";
        if (
            parsedPath.protocol !== "https:"
            || parsedPath.hostname !== "res.cloudinary.com"
            || !parsedPath.pathname.startsWith(`/${cloudName}/${resourceType}/upload/`)
            || !idPattern.test(relativePublicId)
        ) {
            return failure("The uploaded file does not match the signed Cloudinary upload", 400);
        }

        uploadedAsset = { publicId, resourceType };
        await ensureResultsTable();
        const resultId = await insertScholarshipResult(
            [year, title, subtitle, filePath, fileType, publicId]
        );
        return NextResponse.json({ id: resultId }, { status: 201 });
    } catch (error) {
        if (uploadedAsset) {
            await deleteCloudinaryAsset(uploadedAsset.publicId, uploadedAsset.resourceType).catch((cleanupError) => {
                console.error("Unable to remove an unreferenced Cloudinary result file:", cleanupError);
            });
        }
        console.error("Unable to save Cloudinary scholarship result:", error);
        return failure("Unable to save scholarship result", 500);
    }
}

export async function GET(request) {
    const adminView = new URL(request.url).searchParams.get("admin") === "1";
    if (adminView && !(await requireAdmin(request))) {
        return failure("Admin access required", 401);
    }

    try {
        await ensureResultsTable();
        const results = await executeQuery(
            adminView
                ? "SELECT id, year, title, subtitle, file_path, file_type, is_active, created_at FROM scholarship_results ORDER BY year DESC, created_at DESC"
                : "SELECT id, year, title, subtitle, file_path, file_type FROM scholarship_results WHERE is_active = 1 ORDER BY year DESC, created_at DESC"
        );
        return NextResponse.json({ results, directUpload: adminView && Boolean(process.env.VERCEL) });
    } catch (error) {
        console.error("Unable to load scholarship results:", error);
        return failure("Unable to load scholarship results", 500);
    }
}

export async function POST(request) {
    if (!(await requireAdmin(request))) {
        return failure("Admin access required", 401);
    }
    if (request.headers.get("content-type")?.includes("application/json")) {
        const response = await saveCloudinaryResult(request);
        if (response.status < 400) {
            await recordAdminAction(request, {
                action: "create",
                resource: "scholarship_result",
            });
        }
        return response;
    }

    let storedFile;
    try {
        const formData = await request.formData();
        const year = Number(formData.get("year"));
        const title = String(formData.get("title") || "").trim();
        const subtitle = String(formData.get("subtitle") || "").trim();
        const file = formData.get("file");

        const detailsError = validateResultDetails(year, title, subtitle);
        if (detailsError) return failure(detailsError, 400);
        if (!file || typeof file.arrayBuffer !== "function" || file.size === 0) {
            return failure("Upload a PDF or image file", 400);
        }

        const fileType = allowedFiles.get(file.type);
        if (!fileType) {
            return failure("Upload a PDF, JPG, PNG, or WebP file", 400);
        }
        if (file.size > (fileType.fileType === "pdf" ? MAX_PDF_SIZE : MAX_IMAGE_SIZE)) {
            return failure(fileType.fileType === "pdf" ? "PDF files must be 20 MB or smaller" : "Image files must be 8 MB or smaller", 400);
        }

        const fileBuffer = Buffer.from(await file.arrayBuffer());
        if (!fileType.isValid(fileBuffer)) {
            return failure("The uploaded file does not match its file type", 400);
        }

        await ensureResultsTable();
        storedFile = await saveMediaBuffer(fileBuffer, {
            extension: fileType.extension,
            mimeType: file.type,
            localDirectory: "scholarship-results",
            cloudinaryFolder: process.env.CLOUDINARY_RESULTS_FOLDER || "afc-scholarship-results",
            resourceType: fileType.resourceType,
        });

        const resultId = await insertScholarshipResult(
            [year, title, subtitle, storedFile.assetPath, fileType.fileType, storedFile.publicId || null]
        );
        await recordAdminAction(request, {
            action: "create",
            resource: "scholarship_result",
            resourceId: resultId,
        });
        return NextResponse.json({ id: resultId }, { status: 201 });
    } catch (error) {
        if (storedFile?.filePath) {
            await fs.unlink(storedFile.filePath).catch((cleanupError) => {
                console.error("Unable to remove an unreferenced result file:", cleanupError);
            });
        } else if (storedFile?.publicId) {
            await deleteCloudinaryAsset(storedFile.publicId, storedFile.resourceType).catch((cleanupError) => {
                console.error("Unable to remove an unreferenced Cloudinary result file:", cleanupError);
            });
        }
        console.error("Unable to save scholarship result:", error);
        return failure(error.status ? error.message : "Unable to save scholarship result", error.status || 500);
    }
}

export async function PUT(request) {
    if (!(await requireAdmin(request))) {
        return failure("Admin access required", 401);
    }

    try {
        const { id, is_active: isActive } = await request.json();
        const resultId = Number(id);
        if (!Number.isSafeInteger(resultId) || resultId < 1 || typeof isActive !== "boolean") {
            return failure("A valid result id and active status are required", 400);
        }

        await ensureResultsTable();
        const result = await executeQuery(
            "UPDATE scholarship_results SET is_active = ? WHERE id = ?",
            [isActive ? 1 : 0, resultId]
        );
        if (result.affectedRows === 0) {
            return failure("Result not found", 404);
        }
        await recordAdminAction(request, {
            action: "update",
            resource: "scholarship_result",
            resourceId: resultId,
            details: { isActive },
        });
        return NextResponse.json({ success: true });
    } catch (error) {
        console.error("Unable to update scholarship result:", error);
        return failure("Unable to update scholarship result", 500);
    }
}

export async function DELETE(request) {
    if (!(await requireAdmin(request))) {
        return failure("Admin access required", 401);
    }

    try {
        const { id } = await request.json();
        const resultId = Number(id);
        if (!Number.isSafeInteger(resultId) || resultId < 1) {
            return failure("A valid result id is required", 400);
        }

        await ensureResultsTable();
        const [result] = await executeQuery(
            "SELECT file_path, file_type, cloudinary_public_id FROM scholarship_results WHERE id = ?",
            [resultId]
        );
        if (!result) return failure("Result not found", 404);

        if (result.cloudinary_public_id) {
            await deleteCloudinaryAsset(result.cloudinary_public_id, result.file_type === "pdf" ? "raw" : "image");
        }
        await executeQuery("DELETE FROM scholarship_results WHERE id = ?", [resultId]);
        await recordAdminAction(request, {
            action: "delete",
            resource: "scholarship_result",
            resourceId: resultId,
        });

        const uploadRoot = path.resolve(process.cwd(), "public", "uploads", "scholarship-results");
        const filePath = path.resolve(process.cwd(), "public", result.file_path.replace(/^\/+/, ""));
        if (filePath.startsWith(`${uploadRoot}${path.sep}`)) {
            await fs.unlink(filePath).catch((error) => {
                if (error.code !== "ENOENT") throw error;
            });
        }

        return NextResponse.json({ success: true });
    } catch (error) {
        console.error("Unable to delete scholarship result:", error);
        return failure("Unable to delete scholarship result", 500);
    }
}
