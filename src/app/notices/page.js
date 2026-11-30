"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import styles from "./page.module.css";

const dateFormatter = new Intl.DateTimeFormat("en-BD", {
    day: "numeric",
    month: "short",
    year: "numeric",
});

function formatNoticeDate(value) {
    if (!value) return null;

    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? null : dateFormatter.format(date);
}

export default function NoticesPage() {
    const [notices, setNotices] = useState([]);
    const [search, setSearch] = useState("");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);
    const [reloadId, setReloadId] = useState(0);

    useEffect(() => {
        let isCurrent = true;

        async function loadNotices() {
            setLoading(true);
            setError(false);
            try {
                const response = await fetch("/api/notices", { cache: "no-store" });
                if (!response.ok) {
                    throw new Error(`Notice request failed (${response.status})`);
                }

                const data = await response.json();
                if (isCurrent) setNotices(Array.isArray(data.notices) ? data.notices : []);
            } catch (error) {
                console.error("Unable to load site notice:", error);
                if (isCurrent) setError(true);
            } finally {
                if (isCurrent) setLoading(false);
            }
        }

        loadNotices();
        return () => {
            isCurrent = false;
        };
    }, [reloadId]);

    const filteredNotices = notices.filter((notice) =>
        (notice.title || "").toLowerCase().includes(search.trim().toLowerCase())
    );

    return (
        <main className={styles.page}>
            <section className={styles.content} aria-labelledby="notices-title">
                <header className={styles.hero}>
                    <p className={styles.eyebrow}>
                        <span className={styles.liveDot} />
                        ADARSHA FUTANTA CLUB
                    </p>
                    <h1 className={styles.pageTitle} id="notices-title">Notice Board</h1>
                    <p className={styles.heroText}>
                        Club announcements and important updates, all in one place.
                    </p>
                    {!loading && !error && (
                        <div className={styles.count}>
                            <span className={styles.countNumber}>{notices.length}</span>
                            <span>{notices.length === 1 ? "active notice" : "active notices"}</span>
                        </div>
                    )}
                </header>

                {!loading && !error && notices.length > 0 && (
                    <div className={styles.toolbar}>
                        <label className={styles.searchBox}>
                            <svg viewBox="0 0 24 24" aria-hidden="true">
                                <circle cx="10.8" cy="10.8" r="6.8" />
                                <path d="m16 16 4.2 4.2" />
                            </svg>
                            <input
                                type="search"
                                value={search}
                                onChange={(event) => setSearch(event.target.value)}
                                placeholder="Search notices"
                                aria-label="Search notices by title"
                            />
                        </label>
                        <p className={styles.resultCount}>
                            Showing {filteredNotices.length} of {notices.length}
                        </p>
                    </div>
                )}

                {loading && (
                    <div className={styles.grid} aria-label="Loading notices">
                        {[1, 2].map((item) => (
                            <div className={styles.skeleton} key={item}>
                                <div className={styles.skeletonImage} />
                                <div className={styles.skeletonLine} />
                                <div className={styles.skeletonShortLine} />
                            </div>
                        ))}
                    </div>
                )}

                {!loading && error && (
                    <div className={styles.emptyState} role="alert">
                        <span className={styles.emptyIcon}>!</span>
                        <h2>Notices are unavailable</h2>
                        <p>We couldn&apos;t load the latest notices. Please try again.</p>
                        <button className={styles.retryButton} onClick={() => setReloadId((id) => id + 1)}>
                            Try again
                        </button>
                    </div>
                )}

                {!loading && !error && notices.length === 0 && (
                    <div className={styles.emptyState}>
                        <span className={styles.emptyIcon} aria-hidden="true">i</span>
                        <h2>You&apos;re all caught up</h2>
                        <p>There are no active notices right now. Please check back later.</p>
                    </div>
                )}

                {!loading && !error && notices.length > 0 && filteredNotices.length === 0 && (
                    <div className={styles.emptyState}>
                        <h2>No matching notices</h2>
                        <p>Try a different title or clear your search.</p>
                        <button className={styles.retryButton} onClick={() => setSearch("")}>
                            Clear search
                        </button>
                    </div>
                )}

                {!loading && !error && filteredNotices.length > 0 && (
                    <div className={styles.grid}>
                        {filteredNotices.map((notice) => {
                            const displayTitle = notice.title || "Club notice";
                            const noticeDate = formatNoticeDate(notice.created_at);
                            const externalLink = /^https?:\/\//i.test(notice.link || "");
                            const noticeContent = (
                                <>
                                    <div className={styles.imageFrame}>
                                        <Image
                                            className={styles.noticeImage}
                                            src={notice.image_path}
                                            alt={displayTitle}
                                            width={1200}
                                            height={900}
                                        />
                                        <span className={styles.activeBadge}>
                                            <span className={styles.badgeDot} />
                                            Active
                                        </span>
                                    </div>
                                    <div className={styles.noticeDetails}>
                                        <div className={styles.noticeMeta}>
                                            <span>OFFICIAL NOTICE</span>
                                            {noticeDate && (
                                                <time dateTime={notice.created_at}>
                                                    {noticeDate}
                                                </time>
                                            )}
                                        </div>
                                        <h2 className={styles.noticeTitle}>{displayTitle}</h2>
                                        {notice.link && (
                                            <span className={styles.linkLabel}>Open related link ↗</span>
                                        )}
                                    </div>
                                </>
                            );

                            return (
                                <article className={styles.notice} key={notice.id}>
                                    {notice.link ? (
                                        <a
                                            className={styles.noticeLink}
                                            href={notice.link}
                                            target={externalLink ? "_blank" : undefined}
                                            rel={externalLink ? "noopener noreferrer" : undefined}
                                        >
                                            {noticeContent}
                                        </a>
                                    ) : noticeContent}
                                </article>
                            );
                        })}
                    </div>
                )}
            </section>
        </main>
    );
}
