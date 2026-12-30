"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import StoryContent from "@/app/component/Banner/StoryContent";
import ShareActions from "@/app/component/ShareActions";
import styles from "./page.module.css";

function formatDate(value) {
    if (!value) return "Date not set";
    const date = new Date(value);
    return Number.isNaN(date.getTime())
        ? "Date not set"
        : new Intl.DateTimeFormat("en-BD", { day: "numeric", month: "long", year: "numeric" }).format(date);
}

export default function BlogArticleClient({ slug }) {
    const [post, setPost] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState(false);

    useEffect(() => {
        let isCurrent = true;

        async function loadPost() {
            setLoading(true);
            setError(false);
            try {
                const response = await fetch(`/api/blogs/${encodeURIComponent(slug)}`, { cache: "no-store" });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error || "Unable to load blog article");
                if (isCurrent) setPost(data.post);
            } catch (loadError) {
                console.error("Unable to load blog article:", loadError);
                if (isCurrent) setError(true);
            } finally {
                if (isCurrent) setLoading(false);
            }
        }

        if (slug) loadPost();
        return () => {
            isCurrent = false;
        };
    }, [slug]);

    return (
        <main className={styles.page}>
            <article className={styles.article}>
                <Link className={styles.backLink} href="/blogs">← Back to Blogs &amp; Magazines</Link>
                {loading ? (
                    <div className={styles.loading} aria-label="Loading article" />
                ) : error || !post ? (
                    <div className={styles.errorState} role="alert">
                        <h1>Article unavailable</h1>
                        <p>This article may have been removed or is not currently published.</p>
                        <Link href="/blogs">Browse all publications</Link>
                    </div>
                ) : (
                    <>
                        <header className={styles.header}>
                            <p className={styles.eyebrow}>AFC · STORIES &amp; IDEAS</p>
                            <h1>{post.title}</h1>
                            {post.excerpt && <p className={styles.excerpt}>{post.excerpt}</p>}
                            <time dateTime={post.published_at || undefined}>{formatDate(post.published_at)}</time>
                        </header>
                        <div className={styles.cover}>
                            <Image src={post.cover_image_path} alt={post.title} width={1400} height={900} priority />
                        </div>
                        <div className={styles.content}>
                            <StoryContent content={post.content} />
                        </div>
                        <ShareActions
                            title={post.title}
                            text={post.excerpt || `Read "${post.title}" from Adarsha Futanta Club.`}
                        />
                        <footer className={styles.footer}>
                            <span>Published by Adarsha Futanta Club</span>
                            <Link href="/blogs">More stories <span aria-hidden="true">→</span></Link>
                        </footer>
                    </>
                )}
            </article>
        </main>
    );
}
