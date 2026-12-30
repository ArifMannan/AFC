import fs from "fs/promises";
import path from "path";
import { randomInt, randomUUID } from "crypto";
import { getToken } from "next-auth/jwt";
import { recordAdminAction } from "@/lib/adminTelemetry";
import { hasAdminAccess } from "@/lib/authRoles";
import { NextResponse } from "next/server";
import { executeQuery } from "@/lib/db";
import { ensureBlogTables } from "@/lib/blogStorage";
import { deleteCloudinaryAsset, saveMediaBuffer } from "@/lib/imageStorage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_IMAGE_SIZE = 8 * 1024 * 1024;
const MAX_PDF_SIZE = 20 * 1024 * 1024;
const MAX_ARTICLE_LENGTH = 100000;
const MAX_ARTICLE_STORAGE_LENGTH = MAX_ARTICLE_LENGTH * 5;
const IMAGE_TYPES = new Map([
    ["image/jpeg", {
        extension: "jpg",
        resourceType: "image",
        isValid: (bytes) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
    }],
    ["image/png", {
        extension: "png",
        resourceType: "image",
        isValid: (bytes) => bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
    }],
    ["image/webp", {
        extension: "webp",
        resourceType: "image",
        isValid: (bytes) => bytes.subarray(0, 4).toString() === "RIFF" && bytes.subarray(8, 12).toString() === "WEBP",
    }],
]);

function failure(message, status) {
    return NextResponse.json({ error: message }, { status });
}

async function insertWithGeneratedId(table, columns, values) {
    for (let attempt = 0; attempt < 5; attempt += 1) {
        const id = randomInt(1, 2 ** 31);
        try {
            await executeQuery(
                `INSERT INTO ${table} (id, ${columns})
                 VALUES (?, ${values.map(() => "?").join(", ")})`,
                [id, ...values]
            );
            return id;
        } catch (error) {
            if (error.code !== "ER_DUP_ENTRY" || attempt === 4) throw error;
        }
    }

    throw new Error(`Unable to allocate an ID for ${table}`);
}

async function requireAdmin(request) {
    const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
    return hasAdminAccess(token?.role);
}

function normalizeText(value) {
    return typeof value === "string" ? value.trim() : "";
}

function isValidArticleContent(value) {
    if (typeof value !== "string" || !value || value.length > MAX_ARTICLE_STORAGE_LENGTH) return false;

    let text = value;
    try {
        const document = JSON.parse(value);
        if (document?.type === "doc" && Array.isArray(document.content)) {
            const nodes = [document];
            const textParts = [];
            while (nodes.length) {
                const node = nodes.pop();
                if (node?.type === "text" && typeof node.text === "string") {
                    textParts.push(node.text);
                }
                if (Array.isArray(node?.content)) nodes.push(...node.content);
            }
            text = textParts.join("");
        }
    } catch {
        // Existing articles are stored as plain text.
    }

    return text.trim().length > 0 && text.length <= MAX_ARTICLE_LENGTH;
}

function normalizePublishedAt(value) {
    if (value === undefined) return undefined;
    if (value === null || value === "") return null;
    const date = String(value).slice(0, 10);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return undefined;
    const parsedDate = new Date(`${date}T00:00:00.000Z`);
    if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) {
        return undefined;
    }
    return `${date} 00:00:00`;
}

function normalizeSlug(value) {
    return value
        .normalize("NFKD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "")
        .slice(0, 160) || "article";
}

function normalizeActive(value, fallback = 1) {
    if (value === undefined) return fallback;
    if (value === true || value === "true" || value === "1" || value === 1) return 1;
    if (value === false || value === "false" || value === "0" || value === 0) return 0;
    return undefined;
}

function validateContent(values, type, current = {}) {
    const title = values.title === undefined ? current.title : normalizeText(values.title);
    const publishedAt = values.published_at === undefined
        ? current.published_at
        : normalizePublishedAt(values.published_at);
    const isActive = normalizeActive(values.is_active, current.is_active ?? 1);

    if (typeof title !== "string" || !title || title.length > 180) {
        return { error: "Title is required and must be 180 characters or fewer" };
    }
    if (publishedAt === undefined) return { error: "Enter a valid publication date" };
    if (isActive === undefined) return { error: "Publication status is invalid" };

    if (type === "post") {
        const excerpt = values.excerpt === undefined ? current.excerpt : normalizeText(values.excerpt);
        const content = values.content === undefined ? current.content : normalizeText(values.content);
        if (typeof excerpt !== "string" || excerpt.length > 500) {
            return { error: "Article summary must be 500 characters or fewer" };
        }
        if (!isValidArticleContent(content)) {
            return { error: `Article content is required and must be ${MAX_ARTICLE_LENGTH} characters or fewer` };
        }
        return { title, excerpt, content, publishedAt, isActive };
    }

    const issueNumber = values.issue_number === undefined
        ? current.issue_number
        : normalizeText(values.issue_number);
    const description = values.description === undefined
        ? current.description
        : normalizeText(values.description);
    if (typeof issueNumber !== "string" || issueNumber.length > 80) {
        return { error: "Issue number must be 80 characters or fewer" };
    }
    if (typeof description !== "string" || description.length > 500) {
        return { error: "Magazine description must be 500 characters or fewer" };
    }
    return { title, issueNumber, description, publishedAt, isActive };
}

async function readPayload(request) {
    if (request.headers.get("content-type")?.includes("application/json")) {
        return { values: await request.json(), files: {} };
    }
    const formData = await request.formData();
    const files = {};
    for (const key of ["cover", "pdf"]) {
        const file = formData.get(key);
        if (file && typeof file.arrayBuffer === "function" && file.size > 0) {
            files[key] = file;
        }
    }
    return { values: Object.fromEntries(formData.entries()), files };
}

function validateCloudAsset(filePath, publicId, resourceType, isPdf = false) {
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const folder = process.env.CLOUDINARY_BLOGS_FOLDER || "afc-blogs";
    let parsedPath;
    try {
        parsedPath = new URL(filePath);
    } catch {
        return "The uploaded file URL is invalid";
    }

    const relativePublicId = typeof publicId === "string" && publicId.startsWith(`${folder}/`)
        ? publicId.slice(folder.length + 1)
        : "";
    const validPublicId = isPdf
        ? /^[\da-f-]{36}\.pdf$/i.test(relativePublicId)
        : /^[\da-f-]{36}$/i.test(relativePublicId);
    if (
        !cloudName
        || parsedPath.protocol !== "https:"
        || parsedPath.hostname !== "res.cloudinary.com"
        || !parsedPath.pathname.startsWith(`/${cloudName}/${resourceType}/upload/`)
        || !validPublicId
    ) {
        return "The uploaded file does not match the signed Cloudinary upload";
    }
    return null;
}

async function saveLocalFile(file, isPdf = false) {
    if (isPdf) {
        if (file.type !== "application/pdf" || file.size > MAX_PDF_SIZE) {
            return { error: "Choose a PDF magazine file up to 20 MB" };
        }
    } else if (!IMAGE_TYPES.has(file.type) || file.size > MAX_IMAGE_SIZE) {
        return { error: "Choose a JPG, PNG, or WebP cover image up to 8 MB" };
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const fileType = isPdf
        ? { extension: "pdf", resourceType: "raw", isValid: (bytes) => bytes.subarray(0, 5).toString() === "%PDF-" }
        : IMAGE_TYPES.get(file.type);
    if (!fileType.isValid(buffer)) {
        return { error: "The uploaded file does not match its file type" };
    }

    const stored = await saveMediaBuffer(buffer, {
        extension: fileType.extension,
        mimeType: file.type,
        localDirectory: "blogs",
        cloudinaryFolder: process.env.CLOUDINARY_BLOGS_FOLDER || "afc-blogs",
        resourceType: fileType.resourceType,
    });
    return { stored };
}

async function resolveAsset(values, files, key, isPdf = false) {
    if (files[key]) {
        return saveLocalFile(files[key], isPdf);
    }

    const pathKey = isPdf ? "pdf_path" : "cover_path";
    const publicIdKey = isPdf ? "pdf_public_id" : "cover_public_id";
    if (values[pathKey] === undefined && values[publicIdKey] === undefined) {
        return { stored: null };
    }

    const resourceType = isPdf ? "raw" : "image";
    const imageError = validateCloudAsset(values[pathKey], values[publicIdKey], resourceType, isPdf);
    if (imageError) return { error: imageError };
    return {
        stored: {
            assetPath: values[pathKey],
            publicId: values[publicIdKey],
            resourceType,
        },
    };
}

async function removeStoredFile(filePath, publicId, resourceType = "image") {
    if (publicId) {
        await deleteCloudinaryAsset(publicId, resourceType);
        return;
    }
    if (!filePath) return;

    const uploadRoot = path.resolve(process.cwd(), "public", "uploads", "blogs");
    const localFilePath = path.resolve(process.cwd(), "public", filePath.replace(/^\/+/, ""));
    if (localFilePath.startsWith(`${uploadRoot}${path.sep}`)) {
        await fs.unlink(localFilePath).catch((error) => {
            if (error.code !== "ENOENT") throw error;
        });
    }
}

async function cleanupStoredFiles(files) {
    for (const file of files) {
        if (!file) continue;
        await removeStoredFile(file.assetPath, file.publicId, file.resourceType).catch((error) => {
            console.error("Unable to remove an unreferenced blog or magazine file:", error);
        });
    }
}

async function cleanupPreviousFiles(previousFiles, nextFiles) {
    let cleanupWarning = false;
    for (const previous of previousFiles) {
        if (!previous?.filePath || nextFiles.some((next) => next && next.filePath === previous.filePath)) continue;
        try {
            await removeStoredFile(previous.filePath, previous.publicId, previous.resourceType);
        } catch (error) {
            cleanupWarning = true;
            console.error("Unable to remove a replaced blog or magazine file:", error);
        }
    }
    return cleanupWarning;
}

export async function GET(request) {
    const adminView = new URL(request.url).searchParams.get("admin") === "1";
    if (adminView && !(await requireAdmin(request))) {
        return failure("Admin access required", 401);
    }

    try {
        await ensureBlogTables();
        const posts = await executeQuery(
            adminView
                ? `SELECT id, slug, title, excerpt, content, cover_image_path, published_at, is_active, created_at
                   FROM site_blog_posts ORDER BY COALESCE(published_at, created_at) DESC, id DESC`
                : `SELECT id, slug, title, IF(excerpt = '', LEFT(content, 240), excerpt) AS excerpt,
                          cover_image_path, published_at
                   FROM site_blog_posts WHERE is_active = 1
                   ORDER BY COALESCE(published_at, created_at) DESC, id DESC`
        );
        const issues = await executeQuery(
            adminView
                ? `SELECT id, title, issue_number, description, pdf_path, cover_image_path, published_at, is_active, created_at
                   FROM site_magazine_issues ORDER BY COALESCE(published_at, created_at) DESC, id DESC`
                : `SELECT id, title, issue_number, description, pdf_path, cover_image_path, published_at
                   FROM site_magazine_issues WHERE is_active = 1
                   ORDER BY COALESCE(published_at, created_at) DESC, id DESC`
        );
        return NextResponse.json({
            posts,
            issues,
            directUpload: adminView && Boolean(process.env.VERCEL),
        });
    } catch (error) {
        console.error("Unable to load blog posts and magazine issues:", error);
        return failure("Unable to load blogs and magazines", 500);
    }
}

export async function POST(request) {
    if (!(await requireAdmin(request))) return failure("Admin access required", 401);

    const storedFiles = [];
    try {
        const { values, files } = await readPayload(request);
        const type = values.type;
        if (type !== "post" && type !== "issue") return failure("Choose a blog post or magazine issue", 400);

        const content = validateContent(values, type);
        if (content.error) return failure(content.error, 400);

        const cover = await resolveAsset(values, files, "cover");
        if (cover.error) return failure(cover.error, 400);
        if (cover.stored) storedFiles.push(cover.stored);

        let pdf = { stored: null };
        if (type === "issue") {
            pdf = await resolveAsset(values, files, "pdf", true);
            if (pdf.error) {
                await cleanupStoredFiles(storedFiles);
                return failure(pdf.error, 400);
            }
            if (pdf.stored) storedFiles.push(pdf.stored);
        }

        if (type === "post" && !cover.stored) return failure("Upload a cover image for the article", 400);
        if (type === "issue" && !pdf.stored) {
            await cleanupStoredFiles(storedFiles);
            return failure("Upload a PDF file for the magazine issue", 400);
        }

        await ensureBlogTables();
        if (type === "post") {
            const slug = `${normalizeSlug(content.title)}-${randomUUID().slice(0, 8)}`;
            const id = await insertWithGeneratedId(
                "site_blog_posts",
                "slug, title, excerpt, content, cover_image_path, cover_cloudinary_public_id, published_at, is_active",
                [
                    slug,
                    content.title,
                    content.excerpt,
                    content.content,
                    cover.stored.assetPath,
                    cover.stored.publicId || null,
                    content.publishedAt,
                    content.isActive,
                ]
            );
            await recordAdminAction(request, {
                action: "create",
                resource: "blog_post",
                resourceId: id,
            });
            return NextResponse.json({ id, slug }, { status: 201 });
        }

        const id = await insertWithGeneratedId(
            "site_magazine_issues",
            "title, issue_number, description, pdf_path, pdf_cloudinary_public_id, cover_image_path, cover_cloudinary_public_id, published_at, is_active",
            [
                content.title,
                content.issueNumber,
                content.description,
                pdf.stored.assetPath,
                pdf.stored.publicId || null,
                cover.stored?.assetPath || null,
                cover.stored?.publicId || null,
                content.publishedAt,
                content.isActive,
            ]
        );
        await recordAdminAction(request, {
            action: "create",
            resource: "magazine_issue",
            resourceId: id,
        });
        return NextResponse.json({ id }, { status: 201 });
    } catch (error) {
        await cleanupStoredFiles(storedFiles);
        console.error("Unable to save blog or magazine content:", error);
        return failure(error.status ? error.message : "Unable to save blog or magazine content", error.status || 500);
    }
}

export async function PUT(request) {
    if (!(await requireAdmin(request))) return failure("Admin access required", 401);

    const storedFiles = [];
    try {
        const { values, files } = await readPayload(request);
        const type = values.type;
        const id = Number(values.id);
        if (
            (type !== "post" && type !== "issue")
            || !Number.isSafeInteger(id)
            || id < 1
        ) {
            return failure("A valid content type and ID are required", 400);
        }

        await ensureBlogTables();
        if (values.action === "status") {
            const isActive = normalizeActive(values.is_active);
            if (isActive === undefined) return failure("A valid publication status is required", 400);
            const table = type === "post" ? "site_blog_posts" : "site_magazine_issues";
            const result = await executeQuery(`UPDATE ${table} SET is_active = ? WHERE id = ?`, [isActive, id]);
            if (result.affectedRows === 0) return failure("Content not found", 404);
            await recordAdminAction(request, {
                action: "update_status",
                resource: type === "post" ? "blog_post" : "magazine_issue",
                resourceId: id,
                details: { isActive: Boolean(isActive) },
            });
            return NextResponse.json({ success: true });
        }

        const table = type === "post" ? "site_blog_posts" : "site_magazine_issues";
        const [current] = await executeQuery(`SELECT * FROM ${table} WHERE id = ?`, [id]);
        if (!current) return failure("Content not found", 404);

        const content = validateContent(values, type, type === "post"
            ? { ...current, published_at: current.published_at }
            : current);
        if (content.error) return failure(content.error, 400);

        const cover = await resolveAsset(values, files, "cover");
        if (cover.error) return failure(cover.error, 400);
        if (cover.stored) storedFiles.push(cover.stored);

        let pdf = { stored: null };
        if (type === "issue") {
            pdf = await resolveAsset(values, files, "pdf", true);
            if (pdf.error) {
                await cleanupStoredFiles(storedFiles);
                return failure(pdf.error, 400);
            }
            if (pdf.stored) storedFiles.push(pdf.stored);
        }

        if (type === "post") {
            await executeQuery(
                `UPDATE site_blog_posts
                 SET title = ?, excerpt = ?, content = ?, cover_image_path = ?,
                     cover_cloudinary_public_id = ?, published_at = ?, is_active = ?
                 WHERE id = ?`,
                [
                    content.title,
                    content.excerpt,
                    content.content,
                    cover.stored?.assetPath || current.cover_image_path,
                    cover.stored ? cover.stored.publicId || null : current.cover_cloudinary_public_id,
                    content.publishedAt,
                    content.isActive,
                    id,
                ]
            );
            const cleanupWarning = await cleanupPreviousFiles(
                [{ filePath: current.cover_image_path, publicId: current.cover_cloudinary_public_id, resourceType: "image" }],
                [{ filePath: cover.stored?.assetPath || current.cover_image_path }]
            );
            await recordAdminAction(request, {
                action: "update",
                resource: "blog_post",
                resourceId: id,
            });
            return NextResponse.json({ success: true, cleanupWarning });
        }

        await executeQuery(
            `UPDATE site_magazine_issues
             SET title = ?, issue_number = ?, description = ?, pdf_path = ?,
                 pdf_cloudinary_public_id = ?, cover_image_path = ?, cover_cloudinary_public_id = ?,
                 published_at = ?, is_active = ?
             WHERE id = ?`,
            [
                content.title,
                content.issueNumber,
                content.description,
                pdf.stored?.assetPath || current.pdf_path,
                pdf.stored ? pdf.stored.publicId || null : current.pdf_cloudinary_public_id,
                cover.stored?.assetPath || current.cover_image_path,
                cover.stored ? cover.stored.publicId || null : current.cover_cloudinary_public_id,
                content.publishedAt,
                content.isActive,
                id,
            ]
        );
        const cleanupWarning = await cleanupPreviousFiles(
            [
                { filePath: current.pdf_path, publicId: current.pdf_cloudinary_public_id, resourceType: "raw" },
                { filePath: current.cover_image_path, publicId: current.cover_cloudinary_public_id, resourceType: "image" },
            ],
            [
                { filePath: pdf.stored?.assetPath || current.pdf_path },
                { filePath: cover.stored?.assetPath || current.cover_image_path },
            ]
        );
        await recordAdminAction(request, {
            action: "update",
            resource: "magazine_issue",
            resourceId: id,
        });
        return NextResponse.json({ success: true, cleanupWarning });
    } catch (error) {
        await cleanupStoredFiles(storedFiles);
        console.error("Unable to update blog or magazine content:", error);
        return failure(error.status ? error.message : "Unable to update blog or magazine content", error.status || 500);
    }
}

export async function DELETE(request) {
    if (!(await requireAdmin(request))) return failure("Admin access required", 401);

    try {
        const body = await request.json();
        if (body.action === "unattached") {
            if (!Array.isArray(body.files) || body.files.length < 1 || body.files.length > 2) {
                return failure("A valid list of uploaded files is required", 400);
            }
            for (const file of body.files) {
                const resourceType = file.resource_type;
                const isPdf = resourceType === "raw";
                if (resourceType !== "image" && !isPdf) {
                    return failure("An uploaded file type is invalid", 400);
                }
                const imageError = validateCloudAsset(file.file_path, file.public_id, resourceType, isPdf);
                if (imageError) return failure(imageError, 400);
            }
            for (const file of body.files) {
                await deleteCloudinaryAsset(file.public_id, file.resource_type);
            }
            return NextResponse.json({ success: true });
        }

        const { type, id } = body;
        const contentId = Number(id);
        if (
            (type !== "post" && type !== "issue")
            || !Number.isSafeInteger(contentId)
            || contentId < 1
        ) {
            return failure("A valid content type and ID are required", 400);
        }

        await ensureBlogTables();
        if (type === "post") {
            const [post] = await executeQuery(
                "SELECT id, cover_image_path, cover_cloudinary_public_id FROM site_blog_posts WHERE id = ?",
                [contentId]
            );
            if (!post) return failure("Blog post not found", 404);
            await executeQuery("DELETE FROM site_blog_posts WHERE id = ?", [contentId]);
            await recordAdminAction(request, {
                action: "delete",
                resource: "blog_post",
                resourceId: contentId,
            });
            let cleanupWarning = false;
            try {
                await removeStoredFile(post.cover_image_path, post.cover_cloudinary_public_id, "image");
            } catch (error) {
                cleanupWarning = true;
                console.error("Unable to remove deleted blog cover:", error);
            }
            return NextResponse.json({ success: true, cleanupWarning });
        }

        const [issue] = await executeQuery(
            `SELECT id, pdf_path, pdf_cloudinary_public_id, cover_image_path, cover_cloudinary_public_id
             FROM site_magazine_issues WHERE id = ?`,
            [contentId]
        );
        if (!issue) return failure("Magazine issue not found", 404);
        await executeQuery("DELETE FROM site_magazine_issues WHERE id = ?", [contentId]);
        await recordAdminAction(request, {
            action: "delete",
            resource: "magazine_issue",
            resourceId: contentId,
        });
        let cleanupWarning = false;
        for (const file of [
            { path: issue.pdf_path, publicId: issue.pdf_cloudinary_public_id, resourceType: "raw" },
            { path: issue.cover_image_path, publicId: issue.cover_cloudinary_public_id, resourceType: "image" },
        ]) {
            try {
                await removeStoredFile(file.path, file.publicId, file.resourceType);
            } catch (error) {
                cleanupWarning = true;
                console.error("Unable to remove deleted magazine file:", error);
            }
        }
        return NextResponse.json({ success: true, cleanupWarning });
    } catch (error) {
        console.error("Unable to delete blog or magazine content:", error);
        return failure("Unable to delete blog or magazine content", 500);
    }
}
