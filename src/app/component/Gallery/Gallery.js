"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import styles from "./Gallery.module.css";

function formatEventDate(value) {
    if (!value) return null;
    const date = new Date(value);
    return Number.isNaN(date.getTime())
        ? null
        : new Intl.DateTimeFormat("en-BD", { day: "numeric", month: "long", year: "numeric" }).format(date);
}

export default function PhotoGallery() {
    const [events, setEvents] = useState([]);
    const [selectedEventId, setSelectedEventId] = useState(null);
    const [currentIndex, setCurrentIndex] = useState(0);
    const [modalOpen, setModalOpen] = useState(false);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [reloadKey, setReloadKey] = useState(0);
    const selectedEvent = events.find((event) => event.id === selectedEventId);
    const photos = selectedEvent?.photos || [];

    useEffect(() => {
        let isCurrent = true;

        async function loadGallery() {
            setLoading(true);
            setError("");
            try {
                const response = await fetch("/api/gallery", { cache: "no-store" });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error || "Unable to load photo albums");
                if (isCurrent) setEvents(Array.isArray(data.events) ? data.events : []);
            } catch (loadError) {
                if (isCurrent) setError(loadError.message);
            } finally {
                if (isCurrent) setLoading(false);
            }
        }

        loadGallery();
        return () => {
            isCurrent = false;
        };
    }, [reloadKey]);

    useEffect(() => {
        if (!modalOpen) return undefined;
        const previousOverflow = document.body.style.overflow;
        document.body.style.overflow = "hidden";
        return () => {
            document.body.style.overflow = previousOverflow;
        };
    }, [modalOpen]);

    function openAlbum(event) {
        setSelectedEventId(event.id);
        setCurrentIndex(0);
        setModalOpen(false);
    }

    function closeAlbum() {
        setSelectedEventId(null);
        setModalOpen(false);
    }

    function moveImage(direction) {
        setCurrentIndex((index) => (index + direction + photos.length) % photos.length);
    }

    return (
        <section className={styles.section} aria-labelledby="gallery-title">
            <div className={`container ${styles.container}`}>
                <header className={styles.heading}>
                    <p className={styles.eyebrow}>Memories & moments</p>
                    <h2 id="gallery-title">Our Photo Gallery</h2>
                    <p>Browse club memories by event, celebration, or year.</p>
                </header>

                {loading ? (
                    <p className={styles.state}>Loading photo albums...</p>
                ) : error ? (
                    <div className={styles.state} role="alert">
                        <p>{error}</p>
                        <button type="button" onClick={() => setReloadKey((key) => key + 1)}>Try again</button>
                    </div>
                ) : selectedEvent ? (
                    <>
                        <div className={styles.albumHeading}>
                            <button className={styles.backButton} type="button" onClick={closeAlbum}>
                                <span aria-hidden="true">←</span> All albums
                            </button>
                            <div>
                                <h3>{selectedEvent.title}</h3>
                                <p>
                                    {formatEventDate(selectedEvent.event_date) || "Club event"}
                                    <span aria-hidden="true"> · </span>
                                    {photos.length} {photos.length === 1 ? "photo" : "photos"}
                                </p>
                            </div>
                        </div>
                        {photos.length === 0 ? (
                            <p className={styles.state}>No photos have been added to this album yet.</p>
                        ) : (
                            <div className={styles.photoGrid}>
                                {photos.map((photo, index) => (
                                    <button
                                        className={styles.photo}
                                        key={photo.id}
                                        type="button"
                                        onClick={() => {
                                            setCurrentIndex(index);
                                            setModalOpen(true);
                                        }}
                                        aria-label={`View photo ${index + 1} from ${selectedEvent.title}`}
                                    >
                                        <Image
                                            src={photo.image_path}
                                            alt={`${selectedEvent.title}, photo ${index + 1}`}
                                            fill
                                            sizes="(max-width: 600px) 90vw, (max-width: 1000px) 45vw, 350px"
                                        />
                                    </button>
                                ))}
                            </div>
                        )}
                    </>
                ) : events.length === 0 ? (
                    <p className={styles.state}>There are no published event albums yet.</p>
                ) : (
                    <div className={styles.albumGrid}>
                        {events.map((event) => (
                            <button
                                className={styles.albumCard}
                                key={event.id}
                                type="button"
                                onClick={() => openAlbum(event)}
                            >
                                <span className={styles.albumCover}>
                                    {event.photos[0] ? (
                                        <Image
                                            src={event.photos[0].image_path}
                                            alt=""
                                            fill
                                            sizes="(max-width: 600px) 90vw, (max-width: 1000px) 45vw, 350px"
                                        />
                                    ) : (
                                        <span className={styles.coverPlaceholder} aria-hidden="true">AFC</span>
                                    )}
                                    <span className={styles.photoCount}>
                                        {event.photos.length} {event.photos.length === 1 ? "photo" : "photos"}
                                    </span>
                                </span>
                                <span className={styles.albumInfo}>
                                    <strong>{event.title}</strong>
                                    <span>{formatEventDate(event.event_date) || "Club event"}</span>
                                    <span className={styles.viewAlbum}>View album <span aria-hidden="true">↗</span></span>
                                </span>
                            </button>
                        ))}
                    </div>
                )}
            </div>

            {modalOpen && photos[currentIndex] && (
                <div
                    className={styles.modalBackdrop}
                    onClick={() => setModalOpen(false)}
                    role="presentation"
                >
                    <section
                        className={styles.modal}
                        role="dialog"
                        aria-modal="true"
                        aria-label={`${selectedEvent.title} photo viewer`}
                        onClick={(event) => event.stopPropagation()}
                    >
                        <div className={styles.modalHeading}>
                            <div>
                                <strong>{selectedEvent.title}</strong>
                                <span>{currentIndex + 1} / {photos.length}</span>
                            </div>
                            <button type="button" onClick={() => setModalOpen(false)} aria-label="Close photo viewer">×</button>
                        </div>
                        <div className={styles.modalImage}>
                            <Image
                                src={photos[currentIndex].image_path}
                                alt={`${selectedEvent.title}, photo ${currentIndex + 1}`}
                                fill
                                sizes="90vw"
                            />
                        </div>
                        {photos.length > 1 && (
                            <div className={styles.modalControls}>
                                <button type="button" onClick={() => moveImage(-1)} aria-label="Previous photo">← Previous</button>
                                <button type="button" onClick={() => moveImage(1)} aria-label="Next photo">Next →</button>
                            </div>
                        )}
                    </section>
                </div>
            )}
        </section>
    );
}
