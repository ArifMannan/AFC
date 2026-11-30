"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import styles from "./sponsors.module.css";

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_IMAGE_SIZE = 8 * 1024 * 1024;

export default function AdminSponsors() {
    const [sponsors, setSponsors] = useState([]);
    const [directUpload, setDirectUpload] = useState(false);
    const [editing, setEditing] = useState(null);
    const [name, setName] = useState("");
    const [websiteUrl, setWebsiteUrl] = useState("");
    const [sortOrder, setSortOrder] = useState(0);
    const [logo, setLogo] = useState(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [busyId, setBusyId] = useState(null);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const logoInputRef = useRef(null);

    const loadSponsors = useCallback(async () => {
        setError("");
        try {
            const response = await fetch("/api/sponsors?admin=1", { cache: "no-store" });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to load sponsors");
            setSponsors(Array.isArray(data.sponsors) ? data.sponsors : []);
            setDirectUpload(data.directUpload === true);
        } catch (loadError) {
            setError(loadError.message);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadSponsors();
    }, [loadSponsors]);

    function resetForm() {
        setEditing(null);
        setName("");
        setWebsiteUrl("");
        setSortOrder(sponsors.length);
        setLogo(null);
        if (logoInputRef.current) logoInputRef.current.value = "";
    }

    function handleLogoChange(event) {
        const selectedLogo = event.target.files?.[0] || null;
        if (!selectedLogo) return;
        if (!IMAGE_TYPES.includes(selectedLogo.type)) {
            setLogo(null);
            setError("Choose a JPG, PNG, or WebP logo.");
            event.target.value = "";
            return;
        }
        if (selectedLogo.size < 1 || selectedLogo.size > MAX_IMAGE_SIZE) {
            setLogo(null);
            setError("Sponsor logos must be smaller than 8 MB.");
            event.target.value = "";
            return;
        }
        setLogo(selectedLogo);
        setError("");
    }

    function startEdit(sponsor) {
        setEditing(sponsor);
        setName(sponsor.name);
        setWebsiteUrl(sponsor.website_url || "");
        setSortOrder(sponsor.sort_order);
        setLogo(null);
        if (logoInputRef.current) logoInputRef.current.value = "";
        setError("");
        setSuccess("");
    }

    async function uploadLogo(file) {
        const signatureResponse = await fetch("/api/sponsors/upload-signature", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ file_type: file.type, file_size: file.size }),
        });
        const signatureData = await signatureResponse.json();
        if (!signatureResponse.ok) {
            throw new Error(signatureData.error || "Unable to prepare sponsor logo upload");
        }

        const cloudinaryForm = new FormData();
        cloudinaryForm.append("file", file);
        cloudinaryForm.append("api_key", signatureData.apiKey);
        cloudinaryForm.append("folder", signatureData.folder);
        cloudinaryForm.append("public_id", signatureData.publicId);
        cloudinaryForm.append("timestamp", String(signatureData.timestamp));
        cloudinaryForm.append("signature", signatureData.signature);

        const uploadResponse = await fetch(
            `https://api.cloudinary.com/v1_1/${signatureData.cloudName}/image/upload`,
            { method: "POST", body: cloudinaryForm }
        );
        const uploadedLogo = await uploadResponse.json();
        if (!uploadResponse.ok || !uploadedLogo.secure_url || !uploadedLogo.public_id) {
            throw new Error(uploadedLogo.error?.message || "Sponsor logo upload failed");
        }
        return { image_path: uploadedLogo.secure_url, public_id: uploadedLogo.public_id };
    }

    async function saveSponsor(event) {
        event.preventDefault();
        if (!editing && !logo) {
            setError("Choose a sponsor logo to upload.");
            return;
        }

        setSaving(true);
        setError("");
        setSuccess("");
        try {
            let response;
            if (directUpload) {
                const uploadedLogo = logo ? await uploadLogo(logo) : {};
                response = await fetch("/api/sponsors", {
                    method: editing ? "PUT" : "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        ...(editing ? { id: editing.id } : {}),
                        name,
                        website_url: websiteUrl,
                        sort_order: Number(sortOrder),
                        ...uploadedLogo,
                    }),
                });
            } else {
                const formData = new FormData();
                if (editing) formData.append("id", String(editing.id));
                formData.append("name", name);
                formData.append("website_url", websiteUrl);
                formData.append("sort_order", String(sortOrder));
                if (logo) formData.append("image", logo);
                response = await fetch("/api/sponsors", {
                    method: editing ? "PUT" : "POST",
                    body: formData,
                });
            }

            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to save sponsor");
            setSuccess(data.cleanupWarning
                ? "Sponsor saved, but the previous logo could not be removed."
                : editing ? "Sponsor updated." : "Sponsor added.");
            resetForm();
            await loadSponsors();
        } catch (saveError) {
            setError(saveError.message);
        } finally {
            setSaving(false);
        }
    }

    async function toggleActive(sponsor) {
        setBusyId(sponsor.id);
        setError("");
        setSuccess("");
        try {
            const response = await fetch("/api/sponsors", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id: sponsor.id, is_active: !sponsor.is_active }),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to update sponsor status");
            setSuccess(`Sponsor ${sponsor.is_active ? "deactivated" : "activated"}.`);
            await loadSponsors();
        } catch (updateError) {
            setError(updateError.message);
        } finally {
            setBusyId(null);
        }
    }

    async function deleteSponsor(sponsor) {
        if (!window.confirm(`Delete "${sponsor.name}"? This cannot be undone.`)) return;
        setBusyId(sponsor.id);
        setError("");
        setSuccess("");
        try {
            const response = await fetch("/api/sponsors", {
                method: "DELETE",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id: sponsor.id }),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to delete sponsor");
            setSuccess(data.cleanupWarning
                ? "Sponsor deleted, but its logo could not be removed from storage."
                : "Sponsor deleted.");
            if (editing?.id === sponsor.id) resetForm();
            await loadSponsors();
        } catch (deleteError) {
            setError(deleteError.message);
        } finally {
            setBusyId(null);
        }
    }

    return (
        <main className={styles.page}>
            <header className={styles.header}>
                <p className={styles.eyebrow}>Website content</p>
                <h1>Sponsors</h1>
                <p>Add your real sponsors, set their display order, and optionally link each logo to a website. Only active sponsors appear on the home page.</p>
            </header>

            {error && <p className={styles.error} role="alert">{error}</p>}
            {success && <p className={styles.success} role="status">{success}</p>}

            <form className={styles.form} onSubmit={saveSponsor}>
                <h2>{editing ? `Edit ${editing.name}` : "Add a sponsor"}</h2>
                <div className={styles.fields}>
                    <label>
                        Sponsor name
                        <input
                            type="text"
                            value={name}
                            onChange={(event) => setName(event.target.value)}
                            maxLength={150}
                            required
                        />
                    </label>
                    <label>
                        Website URL <span>(optional)</span>
                        <input
                            type="url"
                            value={websiteUrl}
                            onChange={(event) => setWebsiteUrl(event.target.value)}
                            maxLength={500}
                            placeholder="https://example.com"
                        />
                    </label>
                    <label>
                        Display order
                        <input
                            type="number"
                            min="0"
                            max="9999"
                            value={sortOrder}
                            onChange={(event) => setSortOrder(event.target.value)}
                            required
                        />
                    </label>
                    <label>
                        Logo {editing ? <span>(optional to replace)</span> : ""}
                        <input
                            ref={logoInputRef}
                            type="file"
                            accept=".jpg,.jpeg,.png,.webp,image/jpeg,image/png,image/webp"
                            onChange={handleLogoChange}
                            required={!editing}
                        />
                        <small>JPG, PNG, or WebP; up to 8 MB.</small>
                    </label>
                </div>
                {logo && <p className={styles.fileName}>Selected: {logo.name}</p>}
                <div className={styles.formActions}>
                    <button className={styles.primaryButton} type="submit" disabled={saving}>
                        {saving ? "Saving..." : editing ? "Save changes" : "Add sponsor"}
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
                    <h2>Sponsor list</h2>
                    <span>{sponsors.length} total</span>
                </div>
                {loading ? (
                    <p className={styles.empty}>Loading sponsors...</p>
                ) : sponsors.length === 0 ? (
                    <p className={styles.empty}>No sponsors have been added yet. Add your first sponsor above.</p>
                ) : (
                    <div className={styles.grid}>
                        {sponsors.map((sponsor) => (
                            <article className={styles.card} key={sponsor.id}>
                                <div className={styles.logoFrame}>
                                    <Image
                                        src={sponsor.logo_path}
                                        alt={`${sponsor.name} logo`}
                                        width={220}
                                        height={110}
                                        sizes="220px"
                                    />
                                </div>
                                <div className={styles.cardBody}>
                                    <div className={styles.cardTitle}>
                                        <h3>{sponsor.name}</h3>
                                        <span className={sponsor.is_active ? styles.active : styles.inactive}>
                                            {sponsor.is_active ? "Active" : "Inactive"}
                                        </span>
                                    </div>
                                    {sponsor.website_url && (
                                        <a className={styles.website} href={sponsor.website_url} target="_blank" rel="noopener noreferrer">
                                            {sponsor.website_url}
                                        </a>
                                    )}
                                    <p className={styles.order}>Display order: {sponsor.sort_order}</p>
                                    <div className={styles.cardActions}>
                                        <button type="button" onClick={() => startEdit(sponsor)}>Edit</button>
                                        <button
                                            type="button"
                                            onClick={() => toggleActive(sponsor)}
                                            disabled={busyId === sponsor.id}
                                        >
                                            {sponsor.is_active ? "Deactivate" : "Activate"}
                                        </button>
                                        <button
                                            className={styles.deleteButton}
                                            type="button"
                                            onClick={() => deleteSponsor(sponsor)}
                                            disabled={busyId === sponsor.id}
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
