"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import styles from "./page.module.css";

function formatDate(value) {
    if (!value) return "Date not set";
    const date = new Date(value);
    return Number.isNaN(date.getTime())
        ? "Date not set"
        : new Intl.DateTimeFormat("en-BD", { day: "numeric", month: "long", year: "numeric" }).format(date);
}

export default function BlogsPage() {
    const [posts, setPosts] = useState([]);
    const [issues, setIssues] = useState([]);
    const [search, setSearch] = useState("");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);
    const [reloadId, setReloadId] = useState(0);

    useEffect(() => {
        let isCurrent = true;

        async function loadContent() {
            setLoading(true);
            setError(false);
            try {
                const response = await fetch("/api/blogs", { cache: "no-store" });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error || "Unable to load blog and magazine content");
                if (!isCurrent) return;
                setPosts(Array.isArray(data.posts) ? data.posts : []);
                setIssues(Array.isArray(data.issues) ? data.issues : []);
            } catch (loadError) {
                console.error("Unable to load blogs and magazines:", loadError);
                if (isCurrent) setError(true);
            } finally {
                if (isCurrent) setLoading(false);
            }
        }

        loadContent();
        return () => {
            isCurrent = false;
        };
    }, [reloadId]);

    const searchTerm = search.trim().toLowerCase();
    const filteredPosts = useMemo(() => posts.filter((post) =>
        `${post.title} ${post.excerpt}`.toLowerCase().includes(searchTerm)
    ), [posts, searchTerm]);
    const filteredIssues = useMemo(() => issues.filter((issue) =>
        `${issue.title} ${issue.issue_number} ${issue.description}`.toLowerCase().includes(searchTerm)
    ), [issues, searchTerm]);

    return (
        <main className={styles.page}>
            <div className={styles.container}>
                <header className={styles.hero}>
                    <p className={styles.eyebrow}>ADARSHA FUTANTA CLUB · STORIES &amp; PUBLICATIONS</p>
                    <h1>Our Blogs &amp; Magazines</h1>
                    <p>Stories from our club, ideas from our community, and every new edition of our magazine.</p>
                    {!loading && !error && (
                        <div className={styles.count}>
                            <span>{posts.length} {posts.length === 1 ? "article" : "articles"}</span>
                            <span aria-hidden="true">·</span>
                            <span>{issues.length} {issues.length === 1 ? "magazine issue" : "magazine issues"}</span>
                        </div>
                    )}
                </header>

                {!loading && !error && (posts.length > 0 || issues.length > 0) && (
                    <div className={styles.toolbar}>
                        <label className={styles.search}>
                            <span aria-hidden="true">⌕</span>
                            <input
                                type="search"
                                value={search}
                                onChange={(event) => setSearch(event.target.value)}
                                placeholder="Search articles and magazines"
                                aria-label="Search articles and magazines"
                            />
                        </label>
                        <p>{filteredPosts.length + filteredIssues.length} matching items</p>
                    </div>
                )}

                {loading && (
                    <div className={styles.loadingGrid} aria-label="Loading blog and magazine content">
                        {[1, 2, 3].map((item) => <div className={styles.skeleton} key={item} />)}
                    </div>
                )}

                {!loading && error && (
                    <div className={styles.emptyState} role="alert">
                        <h2>Publications are unavailable</h2>
                        <p>We couldn&apos;t load the latest articles and magazine issues.</p>
                        <button type="button" onClick={() => setReloadId((id) => id + 1)}>Try again</button>
                    </div>
                )}

                {!loading && !error && posts.length === 0 && issues.length === 0 && (
                    <div className={styles.emptyState}>
                        <h2>Stories are on the way</h2>
                        <p>Our articles and magazine editions will appear here when they are published.</p>
                    </div>
                )}

                {!loading && !error && filteredPosts.length === 0 && filteredIssues.length === 0 && (posts.length > 0 || issues.length > 0) && (
                    <div className={styles.emptyState}>
                        <h2>No matching publications</h2>
                        <p>Try a different search or clear the current search.</p>
                        <button type="button" onClick={() => setSearch("")}>Clear search</button>
                    </div>
                )}

                {!loading && !error && filteredPosts.length > 0 && (
                    <section className={styles.section} aria-labelledby="articles-title">
                        <div className={styles.sectionHeading}>
                            <div>
                                <p className={styles.sectionEyebrow}>From our community</p>
                                <h2 id="articles-title">Latest articles</h2>
                            </div>
                            <span>{filteredPosts.length} {filteredPosts.length === 1 ? "article" : "articles"}</span>
                        </div>
                        <div className={styles.articleGrid}>
                            {filteredPosts.map((post) => (
                                <article className={styles.articleCard} key={post.id}>
                                    <Link className={styles.articleImage} href={`/blogs/${post.slug}`} aria-label={`Read ${post.title}`}>
                                        <Image src={post.cover_image_path} alt="" width={1000} height={650} />
                                    </Link>
                                    <div className={styles.articleBody}>
                                        <time dateTime={post.published_at || undefined}>{formatDate(post.published_at)}</time>
                                        <h3><Link href={`/blogs/${post.slug}`}>{post.title}</Link></h3>
                                        <p>{post.excerpt}</p>
                                        <Link className={styles.readLink} href={`/blogs/${post.slug}`}>
                                            Read article <span aria-hidden="true">→</span>
                                        </Link>
                                    </div>
                                </article>
                            ))}
                        </div>
                    </section>
                )}

                {!loading && !error && filteredIssues.length > 0 && (
                    <section className={styles.section} id="magazines" aria-labelledby="magazines-title">
                        <div className={styles.sectionHeading}>
                            <div>
                                <p className={styles.sectionEyebrow}>Our publication</p>
                                <h2 id="magazines-title">Magazine editions</h2>
                            </div>
                            <span>{filteredIssues.length} {filteredIssues.length === 1 ? "issue" : "issues"}</span>
                        </div>
                        <div className={styles.issueGrid}>
                            {filteredIssues.map((issue) => (
                                <article className={styles.issueCard} key={issue.id}>
                                    <div className={styles.issueCover}>
                                        {issue.cover_image_path ? (
                                            <Image src={issue.cover_image_path} alt={`${issue.title} cover`} width={520} height={680} />
                                        ) : (
                                            <div className={styles.coverFallback} aria-label="PDF magazine issue">
                                                <span>AFC</span>
                                                <strong>MAGAZINE</strong>
                                                <small>PDF EDITION</small>
                                            </div>
                                        )}
                                    </div>
                                    <div className={styles.issueBody}>
                                        <p className={styles.issueMeta}>
                                            {issue.issue_number || "Magazine issue"} <span>·</span> {formatDate(issue.published_at)}
                                        </p>
                                        <h3>{issue.title}</h3>
                                        <p className={styles.description}>{issue.description || "Read the latest edition of our club magazine."}</p>
                                        <a className={styles.pdfButton} href={issue.pdf_path} target="_blank" rel="noopener noreferrer">
                                            Read / download PDF <span aria-hidden="true">↗</span>
                                        </a>
                                    </div>
                                </article>
                            ))}
                        </div>
                    </section>
                )}
            </div>
        </main>
    );
}
