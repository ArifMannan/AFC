"use client";

import { useEffect, useState } from "react";
import styles from "./ShareActions.module.css";

export default function ShareActions({ title, text }) {
    const [pageUrl, setPageUrl] = useState("");
    const [status, setStatus] = useState("");
    const [canShare, setCanShare] = useState(false);
    const [isOpen, setIsOpen] = useState(false);

    useEffect(() => {
        setPageUrl(window.location.href);
        setCanShare(typeof navigator.share === "function");
    }, []);

    const encodedUrl = encodeURIComponent(pageUrl);
    const encodedText = encodeURIComponent(text || title || "Adarsha Futanta Club");

    async function copyLink() {
        try {
            await navigator.clipboard.writeText(pageUrl);
            setStatus("Link copied");
        } catch (error) {
            console.error("Unable to copy share link:", error);
            setStatus("Could not copy link. Copy it from your browser address bar.");
        }
    }

    async function sharePage() {
        if (!navigator.share) return;
        try {
            await navigator.share({ title, text, url: pageUrl });
        } catch (error) {
            if (error.name !== "AbortError") {
                console.error("Unable to share this page:", error);
                setStatus("Unable to open the share menu.");
            }
        }
    }

    return (
        <section className={styles.share} aria-label="Share this story">
            <div className={styles.shareTop}>
                <div className={styles.shareIntro}>
                    <strong>Share this story</strong>
                    <span>Pass it along to your community</span>
                </div>
                <button
                    className={styles.shareTrigger}
                    type="button"
                    aria-expanded={isOpen}
                    aria-controls="share-options"
                    onClick={() => {
                        setIsOpen((open) => !open);
                        setStatus("");
                    }}
                >
                    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none">
                        <path d="M12 16V4m0 0L7.5 8.5M12 4l4.5 4.5M5 13v6a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-6" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    {isOpen ? "Close" : "Share"}
                </button>
            </div>
            <div className={styles.shareActions} id="share-options" hidden={!isOpen}>
                <a
                    className={`${styles.shareButton} ${styles.facebook}`}
                    href={pageUrl ? `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}` : "#"}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(event) => { if (!pageUrl) event.preventDefault(); }}
                >
                    Facebook
                </a>
                <a
                    className={`${styles.shareButton} ${styles.whatsapp}`}
                    href={pageUrl ? `https://wa.me/?text=${encodeURIComponent(`${title || ""} ${pageUrl}`.trim())}` : "#"}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(event) => { if (!pageUrl) event.preventDefault(); }}
                >
                    WhatsApp
                </a>
                <a
                    className={`${styles.shareButton} ${styles.telegram}`}
                    href={pageUrl ? `https://t.me/share/url?url=${encodedUrl}&text=${encodedText}` : "#"}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={(event) => { if (!pageUrl) event.preventDefault(); }}
                >
                    Telegram
                </a>
                {canShare && (
                    <button className={`${styles.shareButton} ${styles.native}`} type="button" onClick={sharePage} disabled={!pageUrl}>
                        More options
                    </button>
                )}
                <button className={`${styles.shareButton} ${styles.copy}`} type="button" onClick={copyLink} disabled={!pageUrl}>
                    Copy link
                </button>
            </div>
            <span className={styles.status} role="status" aria-live="polite">{status}</span>
        </section>
    );
}
