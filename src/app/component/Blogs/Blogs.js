"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import styles from "./Blogs.module.css";

function formatDate(value) {
    if (!value) return "";
    const date = new Date(value);
    return Number.isNaN(date.getTime())
        ? ""
        : new Intl.DateTimeFormat("en-BD", { day: "numeric", month: "short", year: "numeric" }).format(date);
}

export default function Blogs() {
    const [posts, setPosts] = useState([]);
    const [issues, setIssues] = useState([]);
    const [error, setError] = useState("");

    useEffect(() => {
        let cancelled = false;

        async function loadContent() {
            try {
                const response = await fetch("/api/blogs", { cache: "no-store" });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error || "Unable to load blog content");
                if (cancelled) return;
                setPosts(Array.isArray(data.posts) ? data.posts.slice(0, 3) : []);
                setIssues(Array.isArray(data.issues) ? data.issues.slice(0, 2) : []);
            } catch (loadError) {
                console.error("Unable to load blogs and magazines:", loadError);
                if (!cancelled) setError(loadError.message);
            }
        }

        loadContent();
        return () => {
            cancelled = true;
        };
    }, []);

    if (!posts.length && !issues.length && !error) return null;

    return (
        <section className={styles.section} aria-labelledby="home-blogs-title">
            <div className={styles.container}>
                <header className={styles.header}>
                    <div>
                        <p className={styles.eyebrow}>Stories, ideas &amp; editions</p>
                        <h2 id="home-blogs-title">Our Blogs &amp; Magazines</h2>
                        <p>Read club stories and explore the latest editions of our magazine.</p>
                    </div>
                    <Link className={styles.allLink} href="/blogs">Explore all <span aria-hidden="true">↗</span></Link>
                </header>

                {error ? (
                    <p className={styles.error} role="alert">{error}</p>
                ) : (
                    <>
                        {posts.length > 0 && (
                            <div className={styles.postGrid}>
                                {posts.map((post) => (
                                    <article className={styles.postCard} key={post.id}>
                                        <Link className={styles.postImage} href={`/blogs/${post.slug}`} aria-label={`Read ${post.title}`}>
                                            <Image src={post.cover_image_path} alt="" width={900} height={600} />
                                        </Link>
                                        <div className={styles.postBody}>
                                            <time>{formatDate(post.published_at)}</time>
                                            <h3><Link href={`/blogs/${post.slug}`}>{post.title}</Link></h3>
                                            <p>{post.excerpt}</p>
                                            <Link className={styles.readLink} href={`/blogs/${post.slug}`}>
                                                Read article <span aria-hidden="true">→</span>
                                            </Link>
                                        </div>
                                    </article>
                                ))}
                            </div>
                        )}

                        {issues.length > 0 && (
                            <div className={styles.magazines}>
                                <div className={styles.magazineHeading}>
                                    <div>
                                        <p className={styles.eyebrow}>From our press</p>
                                        <h3>Latest magazine issues</h3>
                                    </div>
                                    <Link href="/blogs#magazines">All issues <span aria-hidden="true">→</span></Link>
                                </div>
                                <div className={styles.issueGrid}>
                                    {issues.map((issue) => (
                                        <article className={styles.issueCard} key={issue.id}>
                                            {issue.cover_image_path ? (
                                                <Image
                                                    className={styles.issueCover}
                                                    src={issue.cover_image_path}
                                                    alt=""
                                                    width={420}
                                                    height={560}
                                                />
                                            ) : (
                                                <div className={styles.issuePlaceholder} aria-hidden="true">PDF</div>
                                            )}
                                            <div>
                                                <span className={styles.issueMeta}>
                                                    {issue.issue_number || "Magazine issue"}
                                                    {formatDate(issue.published_at) && ` · ${formatDate(issue.published_at)}`}
                                                </span>
                                                <h4>{issue.title}</h4>
                                                <p>{issue.description}</p>
                                                <a href={issue.pdf_path} target="_blank" rel="noopener noreferrer">
                                                    Read magazine <span aria-hidden="true">↗</span>
                                                </a>
                                            </div>
                                        </article>
                                    ))}
                                </div>
                            </div>
                        )}
                    </>
                )}
            </div>
        </section>
    );
}
