"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import ArticleEditor from "./ArticleEditor";
import styles from "./blogs.module.css";

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_IMAGE_SIZE = 8 * 1024 * 1024;
const MAX_PDF_SIZE = 20 * 1024 * 1024;

function localDateValue() {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

function dateInputValue(value) {
    if (!value) return "";
    if (value instanceof Date) return value.toISOString().slice(0, 10);
    return String(value).slice(0, 10);
}

function formatDate(value) {
    const dateValue = dateInputValue(value);
    if (!dateValue) return "Date not set";
    const date = new Date(`${dateValue}T00:00:00`);
    return Number.isNaN(date.getTime())
        ? "Date not set"
        : new Intl.DateTimeFormat("en-BD", { day: "numeric", month: "short", year: "numeric" }).format(date);
}

function articleSummary(value) {
    try {
        const document = JSON.parse(value || "");
        if (document?.type === "doc" && Array.isArray(document.content)) {
            const nodes = [document];
            const text = [];
            while (nodes.length) {
                const node = nodes.pop();
                if (["paragraph", "heading", "listItem", "blockquote"].includes(node?.type)) text.push(" ");
                if (node?.type === "text" && typeof node.text === "string") text.push(node.text);
                if (Array.isArray(node?.content)) nodes.push(...node.content.slice().reverse());
            }
            return text.join("").replace(/\s+/g, " ").trim().slice(0, 320);
        }
    } catch {
        // Older posts store their body as plain text.
    }
    return String(value || "").replace(/\s+/g, " ").trim().slice(0, 320);
}

export default function AdminBlogs() {
    const [posts, setPosts] = useState([]);
    const [issues, setIssues] = useState([]);
    const [directUpload, setDirectUpload] = useState(false);
    const [type, setType] = useState("post");
    const [editing, setEditing] = useState(null);
    const [title, setTitle] = useState("");
    const [excerpt, setExcerpt] = useState("");
    const [content, setContent] = useState("");
    const [issueNumber, setIssueNumber] = useState("");
    const [description, setDescription] = useState("");
    const [publishedAt, setPublishedAt] = useState(localDateValue);
    const [cover, setCover] = useState(null);
    const [pdf, setPdf] = useState(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [busyKey, setBusyKey] = useState("");
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const coverInputRef = useRef(null);
    const pdfInputRef = useRef(null);

    const loadContent = useCallback(async () => {
        setError("");
        try {
            const response = await fetch("/api/blogs?admin=1", { cache: "no-store" });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to load blog and magazine content");
            setPosts(Array.isArray(data.posts) ? data.posts : []);
            setIssues(Array.isArray(data.issues) ? data.issues : []);
            setDirectUpload(data.directUpload === true);
        } catch (loadError) {
            setError(loadError.message);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadContent();
    }, [loadContent]);

    function resetForm() {
        setType("post");
        setEditing(null);
        setTitle("");
        setExcerpt("");
        setContent("");
        setIssueNumber("");
        setDescription("");
        setPublishedAt(localDateValue());
        setCover(null);
        setPdf(null);
        if (coverInputRef.current) coverInputRef.current.value = "";
        if (pdfInputRef.current) pdfInputRef.current.value = "";
    }

    function changeType(event) {
        setType(event.target.value);
        setCover(null);
        setPdf(null);
        if (coverInputRef.current) coverInputRef.current.value = "";
        if (pdfInputRef.current) pdfInputRef.current.value = "";
        setError("");
    }

    function validateCover(file) {
        if (!file) return true;
        if (!IMAGE_TYPES.includes(file.type)) {
            setError("Choose a JPG, PNG, or WebP cover image.");
            return false;
        }
        if (file.size < 1 || file.size > MAX_IMAGE_SIZE) {
            setError("Cover images must be smaller than 8 MB.");
            return false;
        }
        return true;
    }

    function handleCoverChange(event) {
        const selectedCover = event.target.files?.[0] || null;
        if (!selectedCover) return;
        if (!validateCover(selectedCover)) {
            setCover(null);
            event.target.value = "";
            return;
        }
        setCover(selectedCover);
        setError("");
    }

    function handlePdfChange(event) {
        const selectedPdf = event.target.files?.[0] || null;
        if (!selectedPdf) return;
        if (selectedPdf.type !== "application/pdf") {
            setPdf(null);
            setError("Choose a valid PDF magazine file.");
            event.target.value = "";
            return;
        }
        if (selectedPdf.size < 1 || selectedPdf.size > MAX_PDF_SIZE) {
            setPdf(null);
            setError("Magazine PDFs must be 20 MB or smaller.");
            event.target.value = "";
            return;
        }
        setPdf(selectedPdf);
        setError("");
    }

    function startEdit(item, itemType) {
        setType(itemType);
        setEditing({ ...item, type: itemType });
        setTitle(item.title || "");
        setExcerpt(item.excerpt || "");
        setContent(item.content || "");
        setIssueNumber(item.issue_number || "");
        setDescription(item.description || "");
        setPublishedAt(dateInputValue(item.published_at));
        setCover(null);
        setPdf(null);
        if (coverInputRef.current) coverInputRef.current.value = "";
        if (pdfInputRef.current) pdfInputRef.current.value = "";
        setError("");
        setSuccess("");
        window.scrollTo({ top: 0, behavior: "smooth" });
    }

    async function uploadCloudFile(file) {
        const signatureResponse = await fetch("/api/blogs/upload-signature", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ file_type: file.type, file_size: file.size }),
        });
        const signatureData = await signatureResponse.json();
        if (!signatureResponse.ok) {
            throw new Error(signatureData.error || "Unable to prepare the file upload");
        }

        const cloudinaryForm = new FormData();
        cloudinaryForm.append("file", file);
        cloudinaryForm.append("api_key", signatureData.apiKey);
        cloudinaryForm.append("folder", signatureData.folder);
        cloudinaryForm.append("public_id", signatureData.publicId);
        cloudinaryForm.append("timestamp", String(signatureData.timestamp));
        cloudinaryForm.append("signature", signatureData.signature);

        const uploadResponse = await fetch(
            `https://api.cloudinary.com/v1_1/${signatureData.cloudName}/${signatureData.resourceType}/upload`,
            { method: "POST", body: cloudinaryForm }
        );
        const uploadedFile = await uploadResponse.json();
        if (!uploadResponse.ok || !uploadedFile.secure_url || !uploadedFile.public_id) {
            throw new Error(uploadedFile.error?.message || "File upload failed");
        }
        return file.type === "application/pdf"
            ? {
                values: {
                    pdf_path: uploadedFile.secure_url,
                    pdf_public_id: uploadedFile.public_id,
                },
                cleanup: {
                    file_path: uploadedFile.secure_url,
                    public_id: uploadedFile.public_id,
                    resource_type: "raw",
                },
            }
            : {
                values: {
                    cover_path: uploadedFile.secure_url,
                    cover_public_id: uploadedFile.public_id,
                },
                cleanup: {
                    file_path: uploadedFile.secure_url,
                    public_id: uploadedFile.public_id,
                    resource_type: "image",
                },
            };
    }

    async function cleanUnattachedUploads(uploads) {
        if (!uploads.length) return;
        const response = await fetch("/api/blogs", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                action: "unattached",
                files: uploads.map((upload) => upload.cleanup),
            }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Unable to clean up an incomplete upload");
    }

    async function saveContent(event) {
        event.preventDefault();
        if (!title.trim()) {
            setError("Enter a title.");
            return;
        }
        if (type === "post" && !editing && !cover) {
            setError("Choose a cover image for the article.");
            return;
        }
        if (type === "post" && !content.trim()) {
            setError("Write the article content before publishing.");
            return;
        }
        if (type === "issue" && !editing && !pdf) {
            setError("Choose the magazine PDF file.");
            return;
        }

        setSaving(true);
        setError("");
        setSuccess("");
        const uploadedAssets = [];
        let saveRequestStarted = false;
        try {
            let response;
            if (directUpload) {
                const uploadedCover = cover ? await uploadCloudFile(cover) : {};
                if (uploadedCover.cleanup) uploadedAssets.push(uploadedCover);
                const uploadedPdf = pdf ? await uploadCloudFile(pdf) : {};
                if (uploadedPdf.cleanup) uploadedAssets.push(uploadedPdf);
                saveRequestStarted = true;
                response = await fetch("/api/blogs", {
                    method: editing ? "PUT" : "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        ...(editing ? { id: editing.id } : {}),
                        type,
                        title,
                        excerpt,
                        content,
                        issue_number: issueNumber,
                        description,
                        published_at: publishedAt,
                        ...uploadedCover.values,
                        ...uploadedPdf.values,
                    }),
                });
            } else {
                const formData = new FormData();
                if (editing) formData.append("id", String(editing.id));
                formData.append("type", type);
                formData.append("title", title);
                formData.append("excerpt", excerpt);
                formData.append("content", content);
                formData.append("issue_number", issueNumber);
                formData.append("description", description);
                formData.append("published_at", publishedAt);
                if (cover) formData.append("cover", cover);
                if (pdf) formData.append("pdf", pdf);
                saveRequestStarted = true;
                response = await fetch("/api/blogs", {
                    method: editing ? "PUT" : "POST",
                    body: formData,
                });
            }

            const data = await response.json();
            if (!response.ok) {
                if (directUpload && uploadedAssets.length) {
                    await cleanUnattachedUploads(uploadedAssets);
                    uploadedAssets.length = 0;
                }
                throw new Error(data.error || "Unable to save content");
            }
            uploadedAssets.length = 0;
            const wasEditing = Boolean(editing);
            const cleanupWarning = data.cleanupWarning;
            resetForm();
            setSuccess(cleanupWarning
                ? "Content saved, but an older file could not be removed."
                : wasEditing ? "Content updated." : type === "post" ? "Blog post published." : "Magazine issue published.");
            await loadContent();
        } catch (saveError) {
            if (directUpload && !saveRequestStarted && uploadedAssets.length) {
                try {
                    await cleanUnattachedUploads(uploadedAssets);
                } catch (cleanupError) {
                    console.error("Unable to clean up incomplete blog or magazine uploads:", cleanupError);
                    setError(`${saveError.message}. Uploaded files could not be cleaned up.`);
                    return;
                }
            }
            setError(saveError.message);
        } finally {
            setSaving(false);
        }
    }

    async function toggleActive(item, itemType) {
        const key = `${itemType}-${item.id}`;
        setBusyKey(key);
        setError("");
        setSuccess("");
        try {
            const response = await fetch("/api/blogs", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    action: "status",
                    type: itemType,
                    id: item.id,
                    is_active: !item.is_active,
                }),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to update publication status");
            setSuccess(`${itemType === "post" ? "Article" : "Magazine issue"} ${item.is_active ? "unpublished" : "published"}.`);
            await loadContent();
        } catch (updateError) {
            setError(updateError.message);
        } finally {
            setBusyKey("");
        }
    }

    async function deleteContent(item, itemType) {
        const label = itemType === "post" ? "article" : "magazine issue";
        if (!window.confirm(`Delete "${item.title}"? This ${label} and its uploaded files will be removed.`)) return;
        const key = `${itemType}-${item.id}`;
        setBusyKey(key);
        setError("");
        setSuccess("");
        try {
            const response = await fetch("/api/blogs", {
                method: "DELETE",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ type: itemType, id: item.id }),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || `Unable to delete ${label}`);
            if (editing?.id === item.id && editing?.type === itemType) resetForm();
            setSuccess(data.cleanupWarning
                ? `${label === "article" ? "Article" : "Magazine issue"} deleted, but a stored file could not be removed.`
                : `${label === "article" ? "Article" : "Magazine issue"} deleted.`);
            await loadContent();
        } catch (deleteError) {
            setError(deleteError.message);
        } finally {
            setBusyKey("");
        }
    }

    const items = [
        ...posts.map((post) => ({ ...post, type: "post" })),
        ...issues.map((issue) => ({ ...issue, type: "issue" })),
    ].sort((a, b) => new Date(b.published_at || b.created_at) - new Date(a.published_at || a.created_at));

    return (
        <main className={styles.page}>
            <header className={styles.header}>
                <p className={styles.eyebrow}>Website content</p>
                <h1>Blogs &amp; Magazines</h1>
                <p>Publish club stories and articles, or share complete magazine issues as downloadable PDFs. Inactive content stays in admin and is hidden from visitors.</p>
            </header>

            {error && <p className={styles.error} role="alert">{error}</p>}
            {success && <p className={styles.success} role="status">{success}</p>}

            <form className={styles.form} onSubmit={saveContent}>
                <div className={styles.formHeading}>
                    <div>
                        <h2>{editing ? "Edit content" : "Create content"}</h2>
                        <p>{editing ? "Update the content or replace its files." : "Choose a post or a magazine issue to publish."}</p>
                    </div>
                    <label className={styles.typeField}>
                        Content type
                        <select value={type} onChange={changeType} disabled={Boolean(editing)}>
                            <option value="post">Blog article</option>
                            <option value="issue">Magazine PDF issue</option>
                        </select>
                    </label>
                </div>

                <div className={styles.fields}>
                    <label className={styles.wideField}>
                        {type === "post" ? "Article title" : "Magazine title"}
                        <input
                            type="text"
                            value={title}
                            onChange={(event) => setTitle(event.target.value)}
                            maxLength={180}
                            required
                        />
                    </label>
                    {type === "post" ? (
                        <>
                            <label className={styles.wideField}>
                                Short summary
                                <textarea
                                    value={excerpt}
                                    onChange={(event) => setExcerpt(event.target.value)}
                                    maxLength={500}
                                    rows={2}
                                    placeholder="A short introduction shown on the blog cards"
                                />
                            </label>
                            <div className={`${styles.wideField} ${styles.articleField}`}>
                                <div className={styles.articleFieldHeading}>
                                    <strong>Article text</strong>
                                    <span>Write and format your story</span>
                                </div>
                                <ArticleEditor value={content} onChange={setContent} />
                            </div>
                            <label>
                                Cover image
                                <input
                                    ref={coverInputRef}
                                    type="file"
                                    accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                                    onChange={handleCoverChange}
                                    required={!editing}
                                />
                                <small>JPG, PNG, or WebP; up to 8 MB{editing ? ". Optional when editing." : "."}</small>
                            </label>
                        </>
                    ) : (
                        <>
                            <label>
                                Issue number / edition
                                <input
                                    type="text"
                                    value={issueNumber}
                                    onChange={(event) => setIssueNumber(event.target.value)}
                                    maxLength={80}
                                    placeholder="e.g. Vol. 02, Issue 01"
                                />
                            </label>
                            <label>
                                Publication date
                                <input
                                    type="date"
                                    value={publishedAt}
                                    onChange={(event) => setPublishedAt(event.target.value)}
                                />
                            </label>
                            <label className={styles.wideField}>
                                Description
                                <textarea
                                    value={description}
                                    onChange={(event) => setDescription(event.target.value)}
                                    maxLength={500}
                                    rows={3}
                                    placeholder="Briefly describe this issue"
                                />
                            </label>
                            <label>
                                Magazine PDF
                                <input
                                    ref={pdfInputRef}
                                    type="file"
                                    accept=".pdf,application/pdf"
                                    onChange={handlePdfChange}
                                    required={!editing}
                                />
                                <small>PDF up to 20 MB{editing ? ". Optional when editing." : "."}</small>
                            </label>
                            <label>
                                Cover image <span>(optional)</span>
                                <input
                                    ref={coverInputRef}
                                    type="file"
                                    accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                                    onChange={handleCoverChange}
                                />
                                <small>JPG, PNG, or WebP; up to 8 MB.</small>
                            </label>
                        </>
                    )}
                    {type === "post" && (
                        <label>
                            Publication date
                            <input
                                type="date"
                                value={publishedAt}
                                onChange={(event) => setPublishedAt(event.target.value)}
                            />
                        </label>
                    )}
                </div>
                {cover && <p className={styles.fileName}>Cover selected: {cover.name}</p>}
                {pdf && <p className={styles.fileName}>PDF selected: {pdf.name}</p>}
                <div className={styles.formActions}>
                    <button className={styles.primaryButton} type="submit" disabled={saving}>
                        {saving ? "Saving..." : editing ? "Save changes" : type === "post" ? "Publish article" : "Publish magazine issue"}
                    </button>
                    {editing && (
                        <button className={styles.secondaryButton} type="button" onClick={resetForm} disabled={saving}>
                            Cancel
                        </button>
                    )}
                </div>
            </form>

            <section className={styles.listSection}>
                <div className={styles.listHeader}>
                    <h2>Published content</h2>
                    <span>{posts.length} articles · {issues.length} magazine issues</span>
                </div>
                {loading ? (
                    <p className={styles.empty}>Loading content...</p>
                ) : items.length === 0 ? (
                    <p className={styles.empty}>No articles or magazine issues yet. Add your first item above.</p>
                ) : (
                    <div className={styles.grid}>
                        {items.map((item) => {
                            const coverPath = item.cover_image_path;
                            const itemType = item.type;
                            const key = `${itemType}-${item.id}`;
                            return (
                                <article className={styles.card} key={key}>
                                    {coverPath ? (
                                        <div className={styles.cover}>
                                            <Image src={coverPath} alt="" width={900} height={600} />
                                        </div>
                                    ) : (
                                        <div className={styles.pdfCover}>
                                            <span>PDF</span>
                                            <small>MAGAZINE ISSUE</small>
                                        </div>
                                    )}
                                    <div className={styles.cardBody}>
                                        <div className={styles.cardMeta}>
                                            <span className={itemType === "post" ? styles.articleBadge : styles.magazineBadge}>
                                                {itemType === "post" ? "ARTICLE" : "MAGAZINE"}
                                            </span>
                                            <span className={item.is_active ? styles.active : styles.inactive}>
                                                {item.is_active ? "Published" : "Hidden"}
                                            </span>
                                        </div>
                                        <h3>{item.title}</h3>
                                        {itemType === "issue" && item.issue_number && <p className={styles.issueNumber}>{item.issue_number}</p>}
                                        <p className={styles.summary}>
                                            {itemType === "post"
                                                ? item.excerpt || articleSummary(item.content) || "Article content"
                                                : item.description || "Download this magazine issue as a PDF."}
                                        </p>
                                        <time>{formatDate(item.published_at)}</time>
                                        {itemType === "issue" && (
                                            <a className={styles.pdfLink} href={item.pdf_path} target="_blank" rel="noopener noreferrer">
                                                Open PDF
                                            </a>
                                        )}
                                        <div className={styles.cardActions}>
                                            <button type="button" onClick={() => startEdit(item, itemType)}>Edit</button>
                                            <button
                                                type="button"
                                                onClick={() => toggleActive(item, itemType)}
                                                disabled={busyKey === key}
                                            >
                                                {item.is_active ? "Unpublish" : "Publish"}
                                            </button>
                                            <button
                                                className={styles.deleteButton}
                                                type="button"
                                                onClick={() => deleteContent(item, itemType)}
                                                disabled={busyKey === key}
                                            >
                                                Delete
                                            </button>
                                        </div>
                                    </div>
                                </article>
                            );
                        })}
                    </div>
                )}
            </section>
        </main>
    );
}
