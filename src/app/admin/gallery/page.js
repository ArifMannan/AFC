"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import styles from "./gallery.module.css";

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_IMAGE_SIZE = 8 * 1024 * 1024;
const MAX_PHOTOS_PER_REQUEST = 20;

function formatEventDate(value) {
    if (!value) return "Date not set";
    const date = new Date(value);
    return Number.isNaN(date.getTime())
        ? "Date not set"
        : new Intl.DateTimeFormat("en-BD", { day: "numeric", month: "short", year: "numeric" }).format(date);
}

function eventDateInputValue(value) {
    return value ? String(value).slice(0, 10) : "";
}

export default function AdminGallery() {
    const [events, setEvents] = useState([]);
    const [title, setTitle] = useState("");
    const [eventDate, setEventDate] = useState("");
    const [files, setFiles] = useState([]);
    const [editingEvent, setEditingEvent] = useState(null);
    const [directUpload, setDirectUpload] = useState(false);
    const [loading, setLoading] = useState(true);
    const [busyId, setBusyId] = useState("");
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const fileInputRef = useRef(null);

    const loadEvents = useCallback(async () => {
        setError("");
        try {
            const response = await fetch("/api/gallery?admin=1", { cache: "no-store" });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to load gallery albums");
            setEvents(Array.isArray(data.events) ? data.events : []);
            setDirectUpload(data.directUpload === true);
        } catch (loadError) {
            setError(loadError.message);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadEvents();
    }, [loadEvents]);

    function validateFiles(selectedFiles) {
        if (selectedFiles.length < 1 || selectedFiles.length > MAX_PHOTOS_PER_REQUEST) {
            throw new Error(`Choose between 1 and ${MAX_PHOTOS_PER_REQUEST} photos at a time.`);
        }
        for (const file of selectedFiles) {
            if (!IMAGE_TYPES.includes(file.type)) {
                throw new Error("Choose JPG, PNG, or WebP photos.");
            }
            if (file.size < 1 || file.size > MAX_IMAGE_SIZE) {
                throw new Error("Each photo must be smaller than 8 MB.");
            }
        }
    }

    async function uploadGalleryPhoto(file) {
        const signatureResponse = await fetch("/api/gallery/upload-signature", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ file_type: file.type, file_size: file.size }),
        });
        const signatureData = await signatureResponse.json();
        if (!signatureResponse.ok) {
            throw new Error(signatureData.error || "Unable to prepare a gallery photo upload");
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
        const uploadedPhoto = await uploadResponse.json();
        if (!uploadResponse.ok || !uploadedPhoto.secure_url || !uploadedPhoto.public_id) {
            throw new Error(uploadedPhoto.error?.message || "A gallery photo upload failed");
        }
        return { image_path: uploadedPhoto.secure_url, public_id: uploadedPhoto.public_id };
    }

    async function removeUnattachedPhotos(photos) {
        if (photos.length === 0) return;
        const response = await fetch("/api/gallery", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ type: "unattached", photos }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Unable to clean up uploaded gallery photos");
    }

    async function uploadPhotos(selectedFiles) {
        const photos = [];
        try {
            for (const file of selectedFiles) {
                photos.push(await uploadGalleryPhoto(file));
            }
        } catch (uploadError) {
            try {
                await removeUnattachedPhotos(photos);
            } catch (cleanupError) {
                console.error("Unable to clean up incomplete gallery uploads:", cleanupError);
            }
            throw uploadError;
        }
        return photos;
    }

    async function sendPhotos({ eventId, albumTitle, date, selectedFiles }) {
        let response;
        let uploadedPhotos = [];
        if (directUpload) {
            uploadedPhotos = await uploadPhotos(selectedFiles);
            response = await fetch("/api/gallery", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    event_id: eventId || null,
                    title: albumTitle,
                    event_date: date || null,
                    photos: uploadedPhotos,
                }),
            });
        } else {
            const formData = new FormData();
            if (eventId) formData.append("event_id", String(eventId));
            if (albumTitle) formData.append("title", albumTitle);
            formData.append("event_date", date || "");
            selectedFiles.forEach((file) => formData.append("photos", file));
            response = await fetch("/api/gallery", { method: "POST", body: formData });
        }
        const data = await response.json();
        if (!response.ok) {
            if (uploadedPhotos.length > 0) await removeUnattachedPhotos(uploadedPhotos);
            throw new Error(data.error || "Unable to save gallery photos");
        }
        return data;
    }

    async function createAlbum(event) {
        event.preventDefault();
        setError("");
        setSuccess("");
        try {
            validateFiles(files);
        } catch (validationError) {
            setError(validationError.message);
            return;
        }

        setBusyId("create");
        try {
            await sendPhotos({ eventId: null, albumTitle: title, date: eventDate, selectedFiles: files });
            setTitle("");
            setEventDate("");
            setFiles([]);
            if (fileInputRef.current) fileInputRef.current.value = "";
            setSuccess("Event album created.");
            await loadEvents();
        } catch (saveError) {
            setError(saveError.message);
        } finally {
            setBusyId("");
        }
    }

    async function addPhotos(eventAlbum, selectedFiles) {
        setError("");
        setSuccess("");
        try {
            validateFiles(selectedFiles);
        } catch (validationError) {
            setError(validationError.message);
            return;
        }

        setBusyId(`photos-${eventAlbum.id}`);
        try {
            await sendPhotos({
                eventId: eventAlbum.id,
                albumTitle: "",
                date: "",
                selectedFiles,
            });
            setSuccess(`Photos added to "${eventAlbum.title}".`);
            await loadEvents();
        } catch (saveError) {
            setError(saveError.message);
        } finally {
            setBusyId("");
        }
    }

    async function saveEvent(event) {
        event.preventDefault();
        if (!editingEvent) return;
        setBusyId(`event-${editingEvent.id}`);
        setError("");
        setSuccess("");
        try {
            const response = await fetch("/api/gallery", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    id: editingEvent.id,
                    title: editingEvent.title,
                    event_date: editingEvent.event_date || null,
                    sort_order: Number(editingEvent.sort_order),
                    is_active: editingEvent.is_active,
                }),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to update album");
            setEditingEvent(null);
            setSuccess("Album details updated.");
            await loadEvents();
        } catch (saveError) {
            setError(saveError.message);
        } finally {
            setBusyId("");
        }
    }

    async function updateAlbumStatus(eventAlbum) {
        setBusyId(`event-${eventAlbum.id}`);
        setError("");
        setSuccess("");
        try {
            const response = await fetch("/api/gallery", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    id: eventAlbum.id,
                    title: eventAlbum.title,
                    event_date: eventDateInputValue(eventAlbum.event_date) || null,
                    sort_order: eventAlbum.sort_order,
                    is_active: !eventAlbum.is_active,
                }),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to update album visibility");
            setSuccess(`Album ${eventAlbum.is_active ? "hidden" : "published"}.`);
            await loadEvents();
        } catch (updateError) {
            setError(updateError.message);
        } finally {
            setBusyId("");
        }
    }

    async function movePhoto(photo, targetEventId) {
        if (!targetEventId) return;
        setBusyId(`photo-${photo.id}`);
        setError("");
        setSuccess("");
        try {
            const response = await fetch("/api/gallery", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    action: "move-photo",
                    photo_id: photo.id,
                    event_id: Number(targetEventId),
                }),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to move photo");
            setSuccess("Photo moved to another album.");
            await loadEvents();
        } catch (moveError) {
            setError(moveError.message);
        } finally {
            setBusyId("");
        }
    }

    async function deleteGalleryContent(type, record) {
        const label = type === "event" ? `album "${record.title}" and all its photos` : "this photo";
        if (!window.confirm(`Delete ${label}? This cannot be undone.`)) return;
        setBusyId(`${type}-${record.id}`);
        setError("");
        setSuccess("");
        try {
            const response = await fetch("/api/gallery", {
                method: "DELETE",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ type, id: record.id }),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to delete gallery content");
            setSuccess(data.cleanupWarning
                ? "Gallery item deleted, but an unused image file could not be removed."
                : "Gallery item deleted.");
            await loadEvents();
        } catch (deleteError) {
            setError(deleteError.message);
        } finally {
            setBusyId("");
        }
    }

    return (
        <main className={styles.page}>
            <header className={styles.header}>
                <p className={styles.eyebrow}>Photo albums</p>
                <h1>Our Photo Gallery</h1>
                <p>Create event albums by title and date, then add all related photos to one collection.</p>
            </header>

            {error && <p className={styles.error} role="alert">{error}</p>}
            {success && <p className={styles.success} role="status">{success}</p>}

            <form className={styles.createForm} onSubmit={createAlbum}>
                <div>
                    <h2>Create event album</h2>
                    <p>For example, “Scholarship Examination 2019” or “Annual Sports Day”.</p>
                </div>
                <div className={styles.fields}>
                    <label>
                        Event title
                        <input
                            value={title}
                            onChange={(event) => setTitle(event.target.value)}
                            maxLength={180}
                            placeholder="Scholarship Examination 2019"
                            required
                        />
                    </label>
                    <label>
                        Event date <span>(optional)</span>
                        <input type="date" value={eventDate} onChange={(event) => setEventDate(event.target.value)} />
                    </label>
                </div>
                <label className={styles.fileLabel}>
                    Photos
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        multiple
                        onChange={(event) => setFiles(Array.from(event.target.files || []))}
                        required
                    />
                    <small>Select 1–20 JPG, PNG, or WebP photos, up to 8 MB each.</small>
                </label>
                {files.length > 0 && (
                    <p className={styles.fileSummary}>{files.length} photo{files.length === 1 ? "" : "s"} selected</p>
                )}
                <button className={styles.primaryButton} type="submit" disabled={busyId === "create"}>
                    {busyId === "create" ? "Creating album..." : "Create album"}
                </button>
            </form>

            <section className={styles.albums}>
                <div className={styles.sectionHeading}>
                    <div>
                        <h2>Event albums</h2>
                        <p>Edit each album title/date, publish or hide it, and add more photos anytime.</p>
                    </div>
                    <span>{events.length} albums</span>
                </div>

                {loading ? (
                    <p className={styles.emptyState}>Loading event albums...</p>
                ) : events.length === 0 ? (
                    <p className={styles.emptyState}>No albums yet. Create an event album above.</p>
                ) : (
                    <div className={styles.albumList}>
                        {events.map((eventAlbum) => (
                            <article className={styles.album} key={eventAlbum.id}>
                                {editingEvent?.id === eventAlbum.id ? (
                                    <form className={styles.editForm} onSubmit={saveEvent}>
                                        <div className={styles.fields}>
                                            <label>
                                                Album title
                                                <input
                                                    value={editingEvent.title}
                                                    onChange={(event) => setEditingEvent({ ...editingEvent, title: event.target.value })}
                                                    maxLength={180}
                                                    required
                                                />
                                            </label>
                                            <label>
                                                Event date
                                                <input
                                                    type="date"
                                                    value={eventDateInputValue(editingEvent.event_date)}
                                                    onChange={(event) => setEditingEvent({ ...editingEvent, event_date: event.target.value })}
                                                />
                                            </label>
                                            <label>
                                                Display order
                                                <input
                                                    type="number"
                                                    min="0"
                                                    max="9999"
                                                    value={editingEvent.sort_order}
                                                    onChange={(event) => setEditingEvent({ ...editingEvent, sort_order: event.target.value })}
                                                    required
                                                />
                                            </label>
                                        </div>
                                        <div className={styles.actions}>
                                            <button className={styles.primaryButton} type="submit" disabled={busyId === `event-${eventAlbum.id}`}>
                                                Save album
                                            </button>
                                            <button type="button" onClick={() => setEditingEvent(null)}>Cancel</button>
                                        </div>
                                    </form>
                                ) : (
                                    <div className={styles.albumHeader}>
                                        <div>
                                            <h3>{eventAlbum.title}</h3>
                                            <p>{formatEventDate(eventAlbum.event_date)} · {eventAlbum.photos.length} photos</p>
                                        </div>
                                        <span className={eventAlbum.is_active ? styles.active : styles.inactive}>
                                            {eventAlbum.is_active ? "Published" : "Hidden"}
                                        </span>
                                        <div className={styles.actions}>
                                            <button type="button" onClick={() => setEditingEvent({
                                                ...eventAlbum,
                                                event_date: eventDateInputValue(eventAlbum.event_date),
                                                sort_order: String(eventAlbum.sort_order),
                                            })}>
                                                Edit details
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => updateAlbumStatus(eventAlbum)}
                                                disabled={busyId === `event-${eventAlbum.id}`}
                                            >
                                                {eventAlbum.is_active ? "Hide album" : "Publish album"}
                                            </button>
                                            <label className={styles.fileButton}>
                                                Add photos
                                                <input
                                                    type="file"
                                                    accept="image/jpeg,image/png,image/webp"
                                                    multiple
                                                    onChange={(inputEvent) => {
                                                        const selectedFiles = Array.from(inputEvent.target.files || []);
                                                        inputEvent.target.value = "";
                                                        if (selectedFiles.length) addPhotos(eventAlbum, selectedFiles);
                                                    }}
                                                />
                                            </label>
                                            <button
                                                className={styles.deleteButton}
                                                type="button"
                                                onClick={() => deleteGalleryContent("event", eventAlbum)}
                                                disabled={busyId === `event-${eventAlbum.id}`}
                                            >
                                                Delete album
                                            </button>
                                        </div>
                                    </div>
                                )}
                                <div className={styles.photoGrid}>
                                    {eventAlbum.photos.map((photo) => (
                                        <div className={styles.photo} key={photo.id}>
                                            <Image src={photo.image_path} alt={`${eventAlbum.title} photo`} fill sizes="(max-width: 700px) 42vw, 180px" />
                                            <button
                                                type="button"
                                                onClick={() => deleteGalleryContent("photo", photo)}
                                                disabled={busyId === `photo-${photo.id}`}
                                                aria-label={`Delete photo from ${eventAlbum.title}`}
                                            >
                                                ×
                                            </button>
                                            <select
                                                aria-label={`Move photo from ${eventAlbum.title} to another album`}
                                                value=""
                                                disabled={busyId === `photo-${photo.id}` || events.length < 2}
                                                onChange={(event) => movePhoto(photo, event.target.value)}
                                            >
                                                <option value="">Move to album…</option>
                                                {events.filter((album) => album.id !== eventAlbum.id).map((album) => (
                                                    <option key={album.id} value={album.id}>{album.title}</option>
                                                ))}
                                            </select>
                                        </div>
                                    ))}
                                </div>
                            </article>
                        ))}
                    </div>
                )}
            </section>
        </main>
    );
}
