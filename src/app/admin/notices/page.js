"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import styles from "./notices.module.css";

export default function AdminNoticesPage() {
    const [notices, setNotices] = useState([]);
    const [title, setTitle] = useState("");
    const [link, setLink] = useState("");
    const [image, setImage] = useState(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [busyId, setBusyId] = useState(null);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const formRef = useRef(null);

    const loadNotices = useCallback(async () => {
        setError("");
        try {
            const response = await fetch("/api/notices?admin=1", { cache: "no-store" });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to load notices");
            setNotices(data.notices);
        } catch (loadError) {
            setError(loadError.message);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadNotices();
    }, [loadNotices]);

    async function handleSubmit(event) {
        event.preventDefault();
        if (!image) {
            setError("Please choose an image to upload.");
            return;
        }

        setSaving(true);
        setError("");
        setSuccess("");
        try {
            const formData = new FormData();
            formData.append("title", title);
            formData.append("link", link);
            formData.append("image", image);
            const response = await fetch("/api/notices", { method: "POST", body: formData });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to upload notice");

            setTitle("");
            setLink("");
            setImage(null);
            formRef.current?.reset();
            setSuccess("Notice uploaded and set as active.");
            await loadNotices();
        } catch (submitError) {
            setError(submitError.message);
        } finally {
            setSaving(false);
        }
    }

    async function setActive(notice) {
        setBusyId(notice.id);
        setError("");
        setSuccess("");
        try {
            const response = await fetch("/api/notices", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id: notice.id, is_active: !notice.is_active }),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to update notice");
            setSuccess(notice.is_active ? "Notice deactivated." : "Notice activated.");
            await loadNotices();
        } catch (updateError) {
            setError(updateError.message);
        } finally {
            setBusyId(null);
        }
    }

    async function deleteNotice(notice) {
        if (!window.confirm("Delete this notice image?")) return;

        setBusyId(notice.id);
        setError("");
        setSuccess("");
        try {
            const response = await fetch("/api/notices", {
                method: "DELETE",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id: notice.id }),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to delete notice");
            setSuccess("Notice deleted.");
            await loadNotices();
        } catch (deleteError) {
            setError(deleteError.message);
        } finally {
            setBusyId(null);
        }
    }

    return (
        <main className={styles.page}>
            <h1>Site Notices</h1>
            <p className={styles.intro}>Upload an image notice. Each active notice appears on the public notice page, and the newest active notice appears as a popup when visitors enter the website.</p>

            {error && <p className={styles.error} role="alert">{error}</p>}
            {success && <p className={styles.success} role="status">{success}</p>}

            <form ref={formRef} className={styles.form} onSubmit={handleSubmit}>
                <h2>Upload notice image</h2>
                <label htmlFor="notice-title">Title (optional)</label>
                <input
                    id="notice-title"
                    type="text"
                    maxLength={180}
                    value={title}
                    onChange={(event) => setTitle(event.target.value)}
                    placeholder="e.g. Important announcement"
                />
                <label htmlFor="notice-link">Link (optional)</label>
                <input
                    id="notice-link"
                    type="text"
                    maxLength={500}
                    value={link}
                    onChange={(event) => setLink(event.target.value)}
                    placeholder="/notices or https://example.com"
                    autoComplete="url"
                />
                <small className={styles.helpText}>Clicking the notice image opens this URL. Use a site path or an http(s) URL.</small>
                <label htmlFor="notice-image">Image (JPG, PNG, GIF or WebP; max 4 MB)</label>
                <input
                    id="notice-image"
                    type="file"
                    accept="image/jpeg,image/png,image/gif,image/webp"
                    onChange={(event) => setImage(event.target.files?.[0] || null)}
                    required
                />
                <button type="submit" disabled={saving}>
                    {saving ? "Uploading..." : "Upload and activate"}
                </button>
            </form>

            <section className={styles.list}>
                <h2>Uploaded notices</h2>
                {loading ? (
                    <p>Loading notices...</p>
                ) : notices.length === 0 ? (
                    <p>No notices have been uploaded yet.</p>
                ) : (
                    <div className={styles.grid}>
                        {notices.map((notice) => (
                            <article className={styles.card} key={notice.id}>
                                <Image src={notice.image_path} alt={notice.title || "Notice"} width={600} height={450} />
                                <div className={styles.details}>
                                    <h3>{notice.title || "Untitled notice"}</h3>
                                    {notice.link ? (
                                        <a
                                            href={notice.link}
                                            target={/^https?:\/\//i.test(notice.link) ? "_blank" : undefined}
                                            rel={/^https?:\/\//i.test(notice.link) ? "noopener noreferrer" : undefined}
                                        >
                                            Open linked page
                                        </a>
                                    ) : (
                                        <span>No link</span>
                                    )}
                                    <span className={notice.is_active ? styles.active : styles.inactive}>
                                        {notice.is_active ? "Active" : "Inactive"}
                                    </span>
                                    <div className={styles.actions}>
                                        <button
                                            type="button"
                                            onClick={() => setActive(notice)}
                                            disabled={busyId === notice.id}
                                        >
                                            {notice.is_active ? "Deactivate" : "Activate"}
                                        </button>
                                        <button
                                            type="button"
                                            className={styles.delete}
                                            onClick={() => deleteNotice(notice)}
                                            disabled={busyId === notice.id}
                                        >
                                            Delete
                                        </button>
                                    </div>
                                </div>
                            </article>
                        ))}
                    </div>
                )}
            </section>
        </main>
    );
}
