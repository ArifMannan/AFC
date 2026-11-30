"use client";

import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import styles from "./about-us.module.css";

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_IMAGE_SIZE = 8 * 1024 * 1024;
const FEATURE_ICON_OPTIONS = [
    { value: "users", label: "Community / people" },
    { value: "graduation", label: "Education" },
    { value: "hands", label: "Helping hands" },
    { value: "football", label: "Sports" },
];

export default function AdminAboutUs() {
    const [form, setForm] = useState({
        eyebrow: "",
        title: "",
        description: "",
        experience_years: "",
        read_more_text: "",
        read_more_url: "",
    });
    const [images, setImages] = useState([]);
    const [imageFiles, setImageFiles] = useState([null, null, null]);
    const [features, setFeatures] = useState([]);
    const [directUpload, setDirectUpload] = useState(false);
    const [loading, setLoading] = useState(true);
    const [loaded, setLoaded] = useState(false);
    const [saving, setSaving] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    const loadAbout = useCallback(async () => {
        setError("");
        try {
            const response = await fetch("/api/about-us?admin=1", { cache: "no-store" });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to load About Us content");
            setForm({
                eyebrow: data.about.eyebrow,
                title: data.about.title,
                description: data.about.description,
                experience_years: data.about.experience_years,
                read_more_text: data.about.read_more_text,
                read_more_url: data.about.read_more_url,
            });
            setImages(data.about.images);
            setFeatures(data.about.features);
            setImageFiles([null, null, null]);
            setDirectUpload(data.directUpload === true);
            setLoaded(true);
        } catch (loadError) {
            setError(loadError.message);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadAbout();
    }, [loadAbout]);

    function updateField(event) {
        const { name, value } = event.target;
        setForm((current) => ({ ...current, [name]: value }));
    }

    function handleImageChange(index, event) {
        const file = event.target.files?.[0] || null;
        event.target.value = "";
        if (!file) return;
        if (!IMAGE_TYPES.includes(file.type)) {
            setImageFiles((current) => current.map((currentFile, currentIndex) => (
                currentIndex === index ? null : currentFile
            )));
            setError("Choose a JPG, PNG, or WebP image.");
            return;
        }
        if (file.size > MAX_IMAGE_SIZE) {
            setImageFiles((current) => current.map((currentFile, currentIndex) => (
                currentIndex === index ? null : currentFile
            )));
            setError("Each About Us image must be 8 MB or smaller.");
            return;
        }

        setError("");
        setImageFiles((current) => current.map((currentFile, currentIndex) => (
            currentIndex === index ? file : currentFile
        )));
    }

    function updateFeature(index, key, value) {
        setFeatures((current) => current.map((feature, featureIndex) => (
            featureIndex === index ? { ...feature, [key]: value } : feature
        )));
    }

    function addFeature() {
        if (features.length >= 6) {
            setError("You can add up to six features.");
            return;
        }
        setFeatures((current) => [...current, { icon: "users", title: "", text: "" }]);
        setError("");
    }

    function removeFeature(index) {
        if (features.length <= 1) {
            setError("At least one feature is required.");
            return;
        }
        setFeatures((current) => current.filter((_, featureIndex) => featureIndex !== index));
        setError("");
    }

    async function uploadToCloudinary(file) {
        const signatureResponse = await fetch("/api/about-us/upload-signature", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ file_type: file.type, file_size: file.size }),
        });
        const signatureData = await signatureResponse.json();
        if (!signatureResponse.ok) {
            throw new Error(signatureData.error || "Unable to prepare image upload");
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
        const uploadedImage = await uploadResponse.json();
        if (!uploadResponse.ok || !uploadedImage.secure_url || !uploadedImage.public_id) {
            throw new Error(uploadedImage.error?.message || "About Us image upload failed");
        }
        return { image_path: uploadedImage.secure_url, public_id: uploadedImage.public_id };
    }

    async function cleanupTemporaryImages(publicIds) {
        if (publicIds.length === 0) return;
        const response = await fetch("/api/about-us/upload-signature", {
            method: "DELETE",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ public_ids: publicIds }),
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || "Unable to clean up temporary About Us images");
    }

    async function saveAbout(event) {
        event.preventDefault();
        if (images.length !== 3 || images.some((image) => !image.image_path)) {
            setError("All three About Us image slots must have an image.");
            return;
        }

        setSaving(true);
        setError("");
        setSuccess("");
        try {
            let response;
            let data;
            if (directUpload) {
                const nextImages = [...images];
                const uploadedIds = [];
                try {
                    for (let index = 0; index < imageFiles.length; index += 1) {
                        if (!imageFiles[index]) continue;
                        const uploadedImage = await uploadToCloudinary(imageFiles[index]);
                        uploadedIds.push(uploadedImage.public_id);
                        nextImages[index] = { ...nextImages[index], ...uploadedImage };
                    }
                } catch (uploadError) {
                    try {
                        await cleanupTemporaryImages(uploadedIds);
                    } catch (cleanupError) {
                        console.error("Unable to clean up partially uploaded About Us images:", cleanupError);
                        throw new Error(`${uploadError.message}. Temporary image cleanup also failed.`);
                    }
                    throw uploadError;
                }

                response = await fetch("/api/about-us", {
                    method: "PUT",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ ...form, images: nextImages, features }),
                });
                data = await response.json();
            } else {
                const formData = new FormData();
                formData.append("content", JSON.stringify({ ...form, images, features }));
                imageFiles.forEach((file, index) => {
                    if (file) formData.append(`image_${index}`, file);
                });
                response = await fetch("/api/about-us", { method: "PUT", body: formData });
                data = await response.json();
            }
            if (!response.ok) throw new Error(data.error || "Unable to save About Us content");

            setSuccess(data.cleanupWarning
                ? "About Us updated, but an old image could not be removed."
                : "About Us section updated.");
            await loadAbout();
        } catch (saveError) {
            setError(saveError.message);
        } finally {
            setSaving(false);
        }
    }

    if (loading) {
        return <main className={styles.page}><p className={styles.message}>Loading About Us editor...</p></main>;
    }
    if (!loaded) {
        return (
            <main className={styles.page}>
                <header className={styles.header}>
                    <p className={styles.eyebrow}>Homepage content</p>
                    <h1>About Us section</h1>
                </header>
                {error && <p className={styles.error} role="alert">{error}</p>}
                <button className={styles.saveButton} type="button" onClick={loadAbout}>Try again</button>
            </main>
        );
    }

    return (
        <main className={styles.page}>
            <header className={styles.header}>
                <p className={styles.eyebrow}>Homepage content</p>
                <h1>About Us section</h1>
                <p>Edit the homepage introduction, image collage, experience badge, and feature list.</p>
            </header>

            {error && <p className={styles.error} role="alert">{error}</p>}
            {success && <p className={styles.success} role="status">{success}</p>}

            <form className={styles.editor} onSubmit={saveAbout}>
                <section className={styles.panel}>
                    <div className={styles.panelHeading}>
                        <div>
                            <h2>Section content</h2>
                            <p>Keep the heading and description clear for visitors.</p>
                        </div>
                    </div>
                    <div className={styles.fields}>
                        <label>
                            Small heading
                            <input name="eyebrow" value={form.eyebrow} onChange={updateField} maxLength={80} required />
                        </label>
                        <label>
                            Experience badge
                            <input
                                name="experience_years"
                                value={form.experience_years}
                                onChange={updateField}
                                maxLength={20}
                                placeholder="e.g. 18+"
                            />
                        </label>
                    </div>
                    <label>
                        Main title
                        <textarea name="title" value={form.title} onChange={updateField} maxLength={255} rows={2} required />
                    </label>
                    <label>
                        Description
                        <textarea name="description" value={form.description} onChange={updateField} maxLength={3000} rows={5} required />
                        <small>{form.description.length}/3000 characters</small>
                    </label>
                    <div className={styles.fields}>
                        <label>
                            Button text
                            <input name="read_more_text" value={form.read_more_text} onChange={updateField} maxLength={80} required />
                        </label>
                        <label>
                            Button link
                            <input name="read_more_url" value={form.read_more_url} onChange={updateField} maxLength={500} required placeholder="/about or https://..." />
                        </label>
                    </div>
                </section>

                <section className={styles.panel}>
                    <div className={styles.panelHeading}>
                        <div>
                            <h2>Image collage</h2>
                            <p>Replace any image. JPG, PNG, or WebP, up to 8 MB each.</p>
                        </div>
                    </div>
                    <div className={styles.imageGrid}>
                        {images.map((image, index) => (
                            <div className={styles.imageCard} key={`about-image-${index}`}>
                                <div className={styles.imagePreview}>
                                    <Image src={image.image_path} alt={image.alt} width={600} height={450} />
                                </div>
                                <label>
                                    Image {index + 1} alt text
                                    <input
                                        value={image.alt}
                                        onChange={(event) => setImages((current) => current.map((item, itemIndex) => (
                                            itemIndex === index ? { ...item, alt: event.target.value } : item
                                        )))}
                                        maxLength={150}
                                        required
                                    />
                                </label>
                                <label className={styles.fileInput}>
                                    Replace image
                                    <input
                                        type="file"
                                        accept="image/jpeg,image/png,image/webp"
                                        onChange={(event) => handleImageChange(index, event)}
                                    />
                                    {imageFiles[index] && <small>Selected: {imageFiles[index].name}</small>}
                                </label>
                            </div>
                        ))}
                    </div>
                </section>

                <section className={styles.panel}>
                    <div className={styles.panelHeading}>
                        <div>
                            <h2>Key features</h2>
                            <p>These items appear with icons beside the About Us text.</p>
                        </div>
                        <button className={styles.secondaryButton} type="button" onClick={addFeature} disabled={features.length >= 6}>
                            Add feature
                        </button>
                    </div>
                    <div className={styles.featureList}>
                        {features.map((feature, index) => (
                            <article className={styles.feature} key={`feature-${index}`}>
                                <div className={styles.fields}>
                                    <label>
                                        Icon
                                        <select value={feature.icon} onChange={(event) => updateFeature(index, "icon", event.target.value)}>
                                            {FEATURE_ICON_OPTIONS.map((option) => (
                                                <option value={option.value} key={option.value}>{option.label}</option>
                                            ))}
                                        </select>
                                    </label>
                                    <label>
                                        Feature title
                                        <input value={feature.title} onChange={(event) => updateFeature(index, "title", event.target.value)} maxLength={120} required />
                                    </label>
                                </div>
                                <label>
                                    Feature description
                                    <textarea value={feature.text} onChange={(event) => updateFeature(index, "text", event.target.value)} maxLength={500} rows={2} required />
                                </label>
                                <button
                                    className={styles.removeButton}
                                    type="button"
                                    onClick={() => removeFeature(index)}
                                    disabled={features.length <= 1}
                                >
                                    Remove feature
                                </button>
                            </article>
                        ))}
                    </div>
                </section>

                <div className={styles.saveBar}>
                    <p>Changes are published to the homepage when saved.</p>
                    <button className={styles.saveButton} type="submit" disabled={saving}>
                        {saving ? "Saving..." : "Save About Us"}
                    </button>
                </div>
            </form>
        </main>
    );
}
