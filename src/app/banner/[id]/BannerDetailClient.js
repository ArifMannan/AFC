"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import StoryContent from "@/app/component/Banner/StoryContent";
import ShareActions from "@/app/component/ShareActions";
import styles from "./page.module.css";

function formatDate(value) {
    if (!value) return "";
    const date = new Date(`${value}T00:00:00`);
    return Number.isNaN(date.getTime())
        ? ""
        : new Intl.DateTimeFormat("en-BD", { day: "numeric", month: "long", year: "numeric" }).format(date);
}

export default function BannerDetailClient({ id }) {
    const [story, setStory] = useState(null);
    const [gallery, setGallery] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        let active = true;
        async function loadBanner() {
            try {
                const response = await fetch(`/api/banner?id=${encodeURIComponent(id)}`, { cache: "no-store" });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error || "Unable to load this story");
                if (active) {
                    setStory(data.banner);
                    setGallery(data.gallery);
                }
            } catch (loadError) {
                if (active) setError(loadError.message);
            } finally {
                if (active) setLoading(false);
            }
        }
        loadBanner();
        return () => { active = false; };
    }, [id]);

    return (
        <main className={styles.page}>
            <article className={styles.article}>
                <Link className={styles.backLink} href="/">← Back to homepage</Link>
                {loading ? (
                    <div className={styles.loading}>Loading story...</div>
                ) : error || !story ? (
                    <div className={styles.errorState} role="alert">
                        <h1>Story unavailable</h1>
                        <p>{error || "This banner may have been removed or is not currently active."}</p>
                        <Link href="/">Return to homepage</Link>
                    </div>
                ) : (
                    <>
                        <header className={styles.header}>
                            <p className={styles.eyebrow}>{story.sub_title || "Adarsha Futanta Club"}</p>
                            <h1>{story.title}</h1>
                            {story.excerpt && <p className={styles.excerpt}>{story.excerpt}</p>}
                            {(story.event_date || story.location) && (
                                <div className={styles.meta}>
                                    {story.event_date && <span>{formatDate(story.event_date)}</span>}
                                    {story.location && <span>{story.location}</span>}
                                </div>
                            )}
                        </header>

                        <div className={styles.cover}>
                            <Image src={story.image_path} alt={story.title} width={1600} height={900} priority />
                        </div>

                        {story.content && (
                            <div className={styles.content}>
                                <StoryContent content={story.content} />
                            </div>
                        )}

                        {gallery?.photos?.length > 0 && (
                            <section className={styles.gallery} aria-label={gallery.title}>
                                <div className={styles.galleryHeading}>
                                    <div>
                                        <p>Event gallery</p>
                                        <h2>{gallery.title}</h2>
                                    </div>
                                    {gallery.event_date && <time>{formatDate(gallery.event_date)}</time>}
                                </div>
                                <div className={styles.galleryGrid}>
                                    {gallery.photos.map((photo) => (
                                        <div className={styles.galleryPhoto} key={photo.id}>
                                            <Image src={photo.image_path} alt={`${story.title} gallery`} width={700} height={500} />
                                        </div>
                                    ))}
                                </div>
                            </section>
                        )}

                        <ShareActions
                            title={story.title}
                            text={story.excerpt || `Read "${story.title}" from Adarsha Futanta Club.`}
                        />

                        <footer className={styles.footer}>
                            <span>Adarsha Futanta Club</span>
                            <Link href="/our-members">Meet our members <span aria-hidden="true">→</span></Link>
                        </footer>
                    </>
                )}
            </article>
        </main>
    );
}
