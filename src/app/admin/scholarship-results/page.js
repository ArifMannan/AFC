"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import styles from "./scholarship-results.module.css";

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_IMAGE_SIZE = 8 * 1024 * 1024;
const MAX_PDF_SIZE = 20 * 1024 * 1024;

export default function AdminScholarshipResults() {
    const [results, setResults] = useState([]);
    const [year, setYear] = useState(new Date().getFullYear());
    const [title, setTitle] = useState(`Adarsha Futanta Club Scholarship Examination ${new Date().getFullYear()}`);
    const [subtitle, setSubtitle] = useState("");
    const [file, setFile] = useState(null);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [directUpload, setDirectUpload] = useState(false);
    const [busyId, setBusyId] = useState(null);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const fileInputRef = useRef(null);

    const loadResults = useCallback(async () => {
        setError("");
        try {
            const response = await fetch("/api/scholarship-results?admin=1", { cache: "no-store" });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to load scholarship results");
            setResults(Array.isArray(data.results) ? data.results : []);
            setDirectUpload(data.directUpload === true);
        } catch (loadError) {
            setError(loadError.message);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadResults();
    }, [loadResults]);

    function handleYearChange(event) {
        const nextYear = event.target.value;
        setYear(nextYear);
        if (!title || title.startsWith("Adarsha Futanta Club Scholarship Examination ")) {
            setTitle(`Adarsha Futanta Club Scholarship Examination ${nextYear}`);
        }
    }

    function handleFileChange(event) {
        const selectedFile = event.target.files?.[0] || null;
        if (!selectedFile) return;

        const isPdf = selectedFile.type === "application/pdf";
        const isImage = IMAGE_TYPES.includes(selectedFile.type);
        if (!isPdf && !isImage) {
            setError("Choose a PDF, JPG, PNG, or WebP file.");
            return;
        }
        if (selectedFile.size > (isPdf ? MAX_PDF_SIZE : MAX_IMAGE_SIZE)) {
            setError(isPdf ? "PDF files must be 20 MB or smaller." : "Image files must be 8 MB or smaller.");
            return;
        }

        setFile(selectedFile);
        setError("");
    }

    async function handleSubmit(event) {
        event.preventDefault();
        if (!file) {
            setError("Choose a PDF or image file to upload.");
            return;
        }

        setSaving(true);
        setError("");
        setSuccess("");
        try {
            let response;
            let data;
            if (directUpload) {
                const fileType = file.type === "application/pdf" ? "pdf" : "image";
                const signatureResponse = await fetch("/api/scholarship-results/upload-signature", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({ file_type: fileType, file_size: file.size }),
                });
                const signatureData = await signatureResponse.json();
                if (!signatureResponse.ok) {
                    throw new Error(signatureData.error || "Unable to prepare the file upload");
                }

                const cloudinaryForm = new FormData();
                cloudinaryForm.append("file", file);
                cloudinaryForm.append("api_key", signatureData.apiKey);
                cloudinaryForm.append("folder", signatureData.folder);
                cloudinaryForm.append("public_id", signatureData.publicId);
                cloudinaryForm.append("timestamp", String(signatureData.timestamp));
                cloudinaryForm.append("signature", signatureData.signature);

                const uploadResponse = await fetch(
                    `https://api.cloudinary.com/v1_1/${signatureData.cloudName}/${signatureData.resourceType}/upload`,
                    { method: "POST", body: cloudinaryForm }
                );
                const uploadedFile = await uploadResponse.json();
                if (!uploadResponse.ok || !uploadedFile.secure_url || !uploadedFile.public_id) {
                    throw new Error(uploadedFile.error?.message || "Cloudinary file upload failed");
                }

                response = await fetch("/api/scholarship-results", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        year: String(year),
                        title,
                        subtitle,
                        file_type: fileType,
                        file_path: uploadedFile.secure_url,
                        public_id: uploadedFile.public_id,
                    }),
                });
                data = await response.json();
            } else {
                const formData = new FormData();
                formData.append("year", String(year));
                formData.append("title", title);
                formData.append("subtitle", subtitle);
                formData.append("file", file);

                response = await fetch("/api/scholarship-results", {
                    method: "POST",
                    body: formData,
                });
                data = await response.json();
            }
            if (!response.ok) throw new Error(data.error || "Unable to upload result");

            setTitle(`Adarsha Futanta Club Scholarship Examination ${year}`);
            setSubtitle("");
            setFile(null);
            if (fileInputRef.current) fileInputRef.current.value = "";
            setSuccess("Scholarship result uploaded and activated.");
            await loadResults();
        } catch (uploadError) {
            setError(uploadError.message);
        } finally {
            setSaving(false);
        }
    }

    async function toggleActive(result) {
        setBusyId(result.id);
        setError("");
        setSuccess("");
        try {
            const response = await fetch("/api/scholarship-results", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id: result.id, is_active: !result.is_active }),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to update result");

            setSuccess(result.is_active ? "Result deactivated." : "Result activated.");
            await loadResults();
        } catch (updateError) {
            setError(updateError.message);
        } finally {
            setBusyId(null);
        }
    }

    async function deleteResult(result) {
        if (!window.confirm(`Delete the ${result.year} scholarship result?`)) return;

        setBusyId(result.id);
        setError("");
        setSuccess("");
        try {
            const response = await fetch("/api/scholarship-results", {
                method: "DELETE",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id: result.id }),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to delete result");

            setSuccess("Scholarship result deleted.");
            await loadResults();
        } catch (deleteError) {
            setError(deleteError.message);
        } finally {
            setBusyId(null);
        }
    }

    return (
        <main className={styles.page}>
            <header className={styles.header}>
                <p className={styles.eyebrow}>Homepage content</p>
                <h1>Scholarship exam results</h1>
                <p>Upload a PDF for the sharpest, fixed-layout result, or use an image. Only active results appear on the homepage.</p>
            </header>

            {error && <p className={styles.error} role="alert">{error}</p>}
            {success && <p className={styles.success} role="status">{success}</p>}

            <form className={styles.form} onSubmit={handleSubmit}>
                <h2>Add a result</h2>
                <div className={styles.fields}>
                    <label>
                        Exam year
                        <input
                            type="number"
                            min="1900"
                            max="2200"
                            value={year}
                            onChange={handleYearChange}
                            required
                        />
                    </label>
                    <label>
                        Result title
                        <input
                            type="text"
                            maxLength={180}
                            value={title}
                            onChange={(event) => setTitle(event.target.value)}
                            required
                        />
                    </label>
                </div>
                <label>
                    Subtitle (optional)
                    <input
                        type="text"
                        maxLength={255}
                        value={subtitle}
                        onChange={(event) => setSubtitle(event.target.value)}
                        placeholder="e.g. Class Eight for School & Madrasa"
                    />
                </label>
                <label className={styles.fileField}>
                    Result file
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept="application/pdf,image/jpeg,image/png,image/webp"
                        onChange={handleFileChange}
                        required
                    />
                    <small>PDF up to 20 MB, or JPG/PNG/WebP up to 8 MB. PDFs keep the original layout crisp.</small>
                </label>
                {file && (
                    <div className={styles.selectedFile}>
                        <span className={file.type === "application/pdf" ? styles.pdfIcon : styles.imageIcon}>
                            {file.type === "application/pdf" ? "PDF" : "IMG"}
                        </span>
                        <span>{file.name}</span>
                        <button
                            type="button"
                            onClick={() => {
                                setFile(null);
                                if (fileInputRef.current) fileInputRef.current.value = "";
                            }}
                            aria-label="Remove selected file"
                        >
                            ×
                        </button>
                    </div>
                )}
                <button className={styles.submitButton} type="submit" disabled={saving}>
                    {saving ? "Uploading..." : "Upload and activate"}
                </button>
            </form>

            <section className={styles.resultsSection}>
                <div className={styles.sectionHeading}>
                    <h2>Uploaded results</h2>
                    <span>{results.filter((result) => result.is_active).length} active</span>
                </div>

                {loading ? (
                    <p className={styles.message}>Loading results...</p>
                ) : error && results.length === 0 ? (
                    <p className={styles.message}>Result list is unavailable. Use the form above to retry after fixing the connection.</p>
                ) : results.length === 0 ? (
                    <p className={styles.message}>No scholarship results uploaded yet.</p>
                ) : (
                    <div className={styles.grid}>
                        {results.map((result) => (
                            <article className={styles.card} key={result.id}>
                                <div className={styles.filePreview}>
                                    {result.file_type === "pdf" ? (
                                        <span className={styles.pdfIcon}>PDF</span>
                                    ) : (
                                        <Image src={result.file_path} alt={result.title} width={480} height={640} />
                                    )}
                                </div>
                                <div className={styles.cardBody}>
                                    <div className={styles.cardTopline}>
                                        <span className={result.is_active ? styles.active : styles.inactive}>
                                            {result.is_active ? "Active" : "Inactive"}
                                        </span>
                                        <span>{result.file_type.toUpperCase()}</span>
                                    </div>
                                    <h3>{result.title}</h3>
                                    <p>{result.subtitle || `Exam year ${result.year}`}</p>
                                    <div className={styles.actions}>
                                        <button
                                            type="button"
                                            onClick={() => toggleActive(result)}
                                            disabled={busyId === result.id}
                                        >
                                            {result.is_active ? "Deactivate" : "Activate"}
                                        </button>
                                        <button
                                            type="button"
                                            className={styles.deleteButton}
                                            onClick={() => deleteResult(result)}
                                            disabled={busyId === result.id}
                                        >
                                            Delete
                                        </button>
                                    </div>
                                </div>
                            </article>
                        ))}
                    </div>
                )}
            </section>
        </main>
    );
}
