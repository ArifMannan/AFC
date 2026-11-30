"use client";

import { useCallback, useEffect, useState } from "react";
import styles from "./join-club.module.css";

const EMPTY_CONTENT = {
    eyebrow: "",
    title: "",
    description: "",
    benefits: [],
    button_text: "",
    is_active: true,
};

const STATUS_OPTIONS = [
    { value: "pending", label: "Pending" },
    { value: "contacted", label: "Contacted" },
    { value: "approved", label: "Approved" },
    { value: "declined", label: "Declined" },
];

function formatDate(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime())
        ? "Date unavailable"
        : new Intl.DateTimeFormat("en-BD", {
            day: "numeric",
            month: "short",
            year: "numeric",
            hour: "numeric",
            minute: "2-digit",
        }).format(date);
}

export default function AdminJoinClub() {
    const [content, setContent] = useState(EMPTY_CONTENT);
    const [benefitsText, setBenefitsText] = useState("");
    const [applications, setApplications] = useState([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [busyId, setBusyId] = useState(null);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    const loadJoinClub = useCallback(async () => {
        setError("");
        try {
            const response = await fetch("/api/join-club?admin=1", { cache: "no-store" });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to load Join Club settings");
            setContent(data.content);
            setBenefitsText(data.content.benefits.join("\n"));
            setApplications(Array.isArray(data.applications) ? data.applications : []);
        } catch (loadError) {
            setError(loadError.message);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadJoinClub();
    }, [loadJoinClub]);

    function updateContentField(event) {
        const { name, value } = event.target;
        setContent((current) => ({ ...current, [name]: value }));
    }

    async function saveContent(event) {
        event.preventDefault();
        setSaving(true);
        setError("");
        setSuccess("");
        try {
            const response = await fetch("/api/join-club", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    type: "content",
                    content: {
                        ...content,
                        benefits: benefitsText.split("\n").map((benefit) => benefit.trim()).filter(Boolean),
                    },
                }),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to save Join Club settings");
            setSuccess("Join Club section updated.");
            await loadJoinClub();
        } catch (saveError) {
            setError(saveError.message);
        } finally {
            setSaving(false);
        }
    }

    async function updateApplicationStatus(application, status) {
        setBusyId(application.id);
        setError("");
        setSuccess("");
        try {
            const response = await fetch("/api/join-club", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ type: "application", id: application.id, status }),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to update application status");
            setSuccess(`${application.name}'s request marked as ${status}.`);
            await loadJoinClub();
        } catch (updateError) {
            setError(updateError.message);
        } finally {
            setBusyId(null);
        }
    }

    async function deleteApplication(application) {
        if (!window.confirm(`Delete the membership request from ${application.name}?`)) return;
        setBusyId(application.id);
        setError("");
        setSuccess("");
        try {
            const response = await fetch("/api/join-club", {
                method: "DELETE",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id: application.id }),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to delete membership request");
            setSuccess("Membership request deleted.");
            await loadJoinClub();
        } catch (deleteError) {
            setError(deleteError.message);
        } finally {
            setBusyId(null);
        }
    }

    return (
        <main className={styles.page}>
            <header className={styles.header}>
                <p className={styles.eyebrow}>Membership requests</p>
                <h1>Join Club</h1>
                <p>Manage the public section and review prospective member applications.</p>
            </header>

            {error && <p className={styles.error} role="alert">{error}</p>}
            {success && <p className={styles.success} role="status">{success}</p>}

            {loading ? (
                <p className={styles.state}>Loading Join Club settings...</p>
            ) : (
                <>
                    <form className={styles.panel} onSubmit={saveContent}>
                        <div className={styles.panelHeading}>
                            <div>
                                <h2>Section content</h2>
                                <p>Edit the title, description, benefits, and application button on the homepage.</p>
                            </div>
                            <label className={styles.toggle}>
                                <input
                                    type="checkbox"
                                    checked={content.is_active}
                                    onChange={(event) => setContent({ ...content, is_active: event.target.checked })}
                                />
                                Show on homepage
                            </label>
                        </div>

                        <div className={styles.fields}>
                            <label>
                                Section label
                                <input name="eyebrow" value={content.eyebrow} onChange={updateContentField} maxLength={80} required />
                            </label>
                            <label>
                                Title
                                <input name="title" value={content.title} onChange={updateContentField} maxLength={180} required />
                            </label>
                        </div>
                        <label className={styles.field}>
                            Description
                            <textarea name="description" value={content.description} onChange={updateContentField} maxLength={2000} rows={4} required />
                        </label>
                        <label className={styles.field}>
                            Benefits (one per line, up to 6)
                            <textarea value={benefitsText} onChange={(event) => setBenefitsText(event.target.value)} rows={4} />
                        </label>
                        <label className={styles.field}>
                            Form button text
                            <input name="button_text" value={content.button_text} onChange={updateContentField} maxLength={80} required />
                        </label>
                        <button className={styles.primaryButton} type="submit" disabled={saving}>
                            {saving ? "Saving..." : "Save section"}
                        </button>
                    </form>

                    <section className={styles.panel}>
                        <div className={styles.panelHeading}>
                            <div>
                                <h2>Applications</h2>
                                <p>Requests stay separate from the public Our Team directory until you add an accepted member there.</p>
                            </div>
                            <span className={styles.count}>{applications.length} requests</span>
                        </div>

                        {applications.length === 0 ? (
                            <p className={styles.state}>No membership requests have been received yet.</p>
                        ) : (
                            <div className={styles.applicationList}>
                                {applications.map((application) => (
                                    <article className={styles.application} key={application.id}>
                                        <div className={styles.applicationHeader}>
                                            <div>
                                                <h3>{application.name}</h3>
                                                <p>{formatDate(application.created_at)}</p>
                                            </div>
                                            <select
                                                aria-label={`Application status for ${application.name}`}
                                                value={application.status}
                                                onChange={(event) => updateApplicationStatus(application, event.target.value)}
                                                disabled={busyId === application.id}
                                            >
                                                {STATUS_OPTIONS.map((status) => (
                                                    <option key={status.value} value={status.value}>{status.label}</option>
                                                ))}
                                            </select>
                                        </div>
                                        <div className={styles.contactDetails}>
                                            <a href={`tel:${application.phone}`}>{application.phone}</a>
                                            <a href={`mailto:${application.email}`}>{application.email}</a>
                                            {application.occupation && <span>{application.occupation}</span>}
                                        </div>
                                        {application.message && <p className={styles.applicationMessage}>{application.message}</p>}
                                        <button
                                            className={styles.deleteButton}
                                            type="button"
                                            onClick={() => deleteApplication(application)}
                                            disabled={busyId === application.id}
                                        >
                                            Delete request
                                        </button>
                                    </article>
                                ))}
                            </div>
                        )}
                    </section>
                </>
            )}
        </main>
    );
}
