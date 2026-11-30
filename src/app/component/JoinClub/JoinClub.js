"use client";

import { useEffect, useState } from "react";
import styles from "./JoinClub.module.css";

const EMPTY_FORM = {
    name: "",
    email: "",
    phone: "",
    occupation: "",
    message: "",
};

export default function JoinClub() {
    const [content, setContent] = useState(null);
    const [form, setForm] = useState(EMPTY_FORM);
    const [loading, setLoading] = useState(true);
    const [submitting, setSubmitting] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [reloadKey, setReloadKey] = useState(0);

    useEffect(() => {
        let isCurrent = true;

        async function loadContent() {
            setLoading(true);
            setError("");
            try {
                const response = await fetch("/api/join-club", { cache: "no-store" });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error || "Unable to load Join Club section");
                if (isCurrent) setContent(data.content);
            } catch (loadError) {
                if (isCurrent) setError(loadError.message);
            } finally {
                if (isCurrent) setLoading(false);
            }
        }

        loadContent();
        return () => {
            isCurrent = false;
        };
    }, [reloadKey]);

    function updateField(event) {
        const { name, value } = event.target;
        setForm((current) => ({ ...current, [name]: value }));
    }

    async function submitApplication(event) {
        event.preventDefault();
        setSubmitting(true);
        setError("");
        setSuccess("");
        try {
            const response = await fetch("/api/join-club", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(form),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to send membership request");
            setForm(EMPTY_FORM);
            setSuccess("Thank you! Your membership request has been sent for review.");
        } catch (submitError) {
            setError(submitError.message);
        } finally {
            setSubmitting(false);
        }
    }

    if (loading) {
        return (
            <section className={`section join-club ${styles.section}`} id="join-club">
                <div className={`container ${styles.state}`}>Loading membership information...</div>
            </section>
        );
    }

    if (error && !content) {
        return (
            <section className={`section join-club ${styles.section}`} id="join-club">
                <div className={`container ${styles.state}`} role="alert">
                    <p>{error}</p>
                    <button type="button" onClick={() => setReloadKey((key) => key + 1)}>Try again</button>
                </div>
            </section>
        );
    }

    if (!content?.is_active) return null;

    return (
        <section className={`section join-club ${styles.section}`} id="join-club">
            <div className={`container ${styles.container}`}>
                <div className={styles.layout}>
                    <div className={styles.intro}>
                        <p className={styles.eyebrow}>{content.eyebrow}</p>
                        <h2>{content.title}</h2>
                        <p className={styles.description}>{content.description}</p>
                        {content.benefits.length > 0 && (
                            <ul className={styles.benefits}>
                                {content.benefits.map((benefit, index) => (
                                    <li key={`${benefit}-${index}`}>
                                        <span aria-hidden="true">✓</span>
                                        {benefit}
                                    </li>
                                ))}
                            </ul>
                        )}
                    </div>

                    <div className={styles.formPanel}>
                        <h3>Membership request</h3>
                        <p>Your request is reviewed by the club team before any membership or directory listing is created.</p>
                        {error && <p className={styles.error} role="alert">{error}</p>}
                        {success && <p className={styles.success} role="status">{success}</p>}
                        <form onSubmit={submitApplication}>
                            <div className={styles.fields}>
                                <label>
                                    Full name
                                    <input
                                        name="name"
                                        value={form.name}
                                        onChange={updateField}
                                        maxLength={150}
                                        autoComplete="name"
                                        required
                                    />
                                </label>
                                <label>
                                    Phone number
                                    <input
                                        name="phone"
                                        type="tel"
                                        value={form.phone}
                                        onChange={updateField}
                                        maxLength={32}
                                        autoComplete="tel"
                                        required
                                    />
                                </label>
                                <label>
                                    Email address
                                    <input
                                        name="email"
                                        type="email"
                                        value={form.email}
                                        onChange={updateField}
                                        maxLength={254}
                                        autoComplete="email"
                                        required
                                    />
                                </label>
                                <label>
                                    Occupation <span>(optional)</span>
                                    <input
                                        name="occupation"
                                        value={form.occupation}
                                        onChange={updateField}
                                        maxLength={120}
                                        autoComplete="organization-title"
                                    />
                                </label>
                            </div>
                            <label className={styles.messageField}>
                                Message <span>(optional)</span>
                                <textarea
                                    name="message"
                                    value={form.message}
                                    onChange={updateField}
                                    maxLength={2000}
                                    rows={4}
                                />
                            </label>
                            <button className="cmn-button" type="submit" disabled={submitting}>
                                {submitting ? "Sending request..." : content.button_text}
                            </button>
                        </form>
                    </div>
                </div>
            </div>
        </section>
    );
}
