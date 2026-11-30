"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import styles from "./ScholarshipResult.module.css";

const fallbackResults = [
    { id: "static-2024", year: 2024, title: "Adarsha Futanta Club Scholarship Examination 2024", subtitle: "Class Eight for both School & Madrasa", file_path: "/static/images/scholarship-result/result-2024.jpg", file_type: "image" },
    { id: "static-2023", year: 2023, title: "Adarsha Futanta Club Scholarship Examination 2023", subtitle: "Class Eight for both School & Madrasa", file_path: "/static/images/scholarship-result/result-2023.jpg", file_type: "image" },
    { id: "static-2022", year: 2022, title: "Adarsha Futanta Club Scholarship Examination 2022", subtitle: "Class Eight for both School & Madrasa", file_path: "/static/images/scholarship-result/result-2022.jpg", file_type: "image" },
    { id: "static-2019", year: 2019, title: "Adarsha Futanta Club Scholarship Examination 2019", subtitle: "Class Eight for both School & Madrasa", file_path: "/static/images/scholarship-result/result-2019.jpg", file_type: "image" },
];

export default function ScholarshipResults() {
    const [results, setResults] = useState(fallbackResults);
    const [search, setSearch] = useState("");
    const [openResult, setOpenResult] = useState(null);
    const [loading, setLoading] = useState(true);
    const [hasError, setHasError] = useState(false);
    const [retryId, setRetryId] = useState(0);

    useEffect(() => {
        let isCurrent = true;

        async function loadResults() {
            try {
                const response = await fetch("/api/scholarship-results", { cache: "no-store" });
                if (!response.ok) throw new Error(`Result request failed (${response.status})`);
                const data = await response.json();
                if (isCurrent) {
                    setResults(Array.isArray(data.results) ? data.results : []);
                    setHasError(false);
                }
            } catch (error) {
                console.error("Unable to load scholarship results:", error);
                if (isCurrent) setHasError(true);
            } finally {
                if (isCurrent) setLoading(false);
            }
        }

        setLoading(true);
        loadResults();
        return () => {
            isCurrent = false;
        };
    }, [retryId]);

    useEffect(() => {
        if (!openResult) return undefined;

        const previousOverflow = document.body.style.overflow;
        const closeOnEscape = (event) => {
            if (event.key === "Escape") setOpenResult(null);
        };
        document.body.style.overflow = "hidden";
        window.addEventListener("keydown", closeOnEscape);

        return () => {
            document.body.style.overflow = previousOverflow;
            window.removeEventListener("keydown", closeOnEscape);
        };
    }, [openResult]);

    const normalizedSearch = search.trim().toLowerCase();
    const filteredResults = results.filter((result) =>
        `${result.title} ${result.subtitle} ${result.year}`.toLowerCase().includes(normalizedSearch)
    );

    return (
        <section className={styles.section} aria-labelledby="scholarship-results-title">
            <div className={styles.container}>
                <header className={styles.header}>
                    <p className={styles.eyebrow}>Education & achievement</p>
                    <h2 id="scholarship-results-title">Scholarship Exam Results</h2>
                    <p>Browse scholarship examination results by year. Open a PDF or image to view it in full.</p>
                </header>

                {hasError && (
                    <div className={styles.notice} role="status">
                        Showing saved results while the latest list is unavailable.
                        <button type="button" onClick={() => setRetryId((id) => id + 1)}>Retry</button>
                    </div>
                )}

                <div className={styles.toolbar}>
                    <label className={styles.search}>
                        <svg viewBox="0 0 24 24" aria-hidden="true">
                            <circle cx="10.8" cy="10.8" r="6.8" />
                            <path d="m16 16 4.2 4.2" />
                        </svg>
                        <input
                            type="search"
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                            placeholder="Search by year or title"
                            aria-label="Search scholarship results"
                        />
                    </label>
                    <span className={styles.count}>
                        {loading ? "Updating results..." : `${filteredResults.length} result${filteredResults.length === 1 ? "" : "s"}`}
                    </span>
                </div>

                {!loading && filteredResults.length === 0 ? (
                    <div className={styles.empty}>
                        <span className={styles.emptyIcon} aria-hidden="true">↗</span>
                        <h3>{results.length === 0 ? "Results will appear here" : "No matching results"}</h3>
                        <p>
                            {results.length === 0
                                ? "There are no active scholarship results at the moment."
                                : "Try another year or clear the search."}
                        </p>
                        {search && (
                            <button type="button" onClick={() => setSearch("")}>Clear search</button>
                        )}
                    </div>
                ) : (
                    <div className={styles.grid}>
                        {filteredResults.map((result) => (
                            <article className={styles.card} key={result.id}>
                                <button
                                    type="button"
                                    className={styles.openCard}
                                    onClick={() => setOpenResult(result)}
                                    aria-label={`View ${result.title}`}
                                >
                                    <span className={styles.cardIcon}>
                                        {result.file_type === "pdf" ? (
                                            <span className={styles.pdfIcon}>PDF</span>
                                        ) : (
                                            <Image src={result.file_path} alt="" width={600} height={800} />
                                        )}
                                    </span>
                                    <span className={styles.cardBody}>
                                        <span className={styles.cardMeta}>
                                            <span className={styles.year}>{result.year}</span>
                                            <span className={styles.fileType}>
                                                {result.file_type === "pdf" ? "PDF DOCUMENT" : "IMAGE"}
                                            </span>
                                        </span>
                                        <span className={styles.cardTitle}>{result.title}</span>
                                        <span className={styles.subtitle}>{result.subtitle || "Scholarship examination result"}</span>
                                        <span className={styles.viewLink}>
                                            View full result <span aria-hidden="true">↗</span>
                                        </span>
                                    </span>
                                </button>
                            </article>
                        ))}
                    </div>
                )}

                {openResult && (
                    <div
                        className={styles.modalBackdrop}
                        onClick={() => setOpenResult(null)}
                        role="presentation"
                    >
                        <section
                            className={styles.modal}
                            role="dialog"
                            aria-modal="true"
                            aria-labelledby="result-modal-title"
                            onClick={(event) => event.stopPropagation()}
                        >
                            <header className={styles.modalHeader}>
                                <div>
                                    <span>{openResult.year} · Scholarship Examination</span>
                                    <h3 id="result-modal-title">{openResult.title}</h3>
                                </div>
                                <button
                                    type="button"
                                    className={styles.closeButton}
                                    onClick={() => setOpenResult(null)}
                                    aria-label="Close result"
                                >
                                    ×
                                </button>
                            </header>
                            {openResult.file_type === "pdf" ? (
                                <iframe
                                    className={styles.pdfViewer}
                                    src={openResult.file_path}
                                    title={openResult.title}
                                />
                            ) : (
                                <div className={styles.imageViewer}>
                                    <Image src={openResult.file_path} alt={openResult.title} width={1200} height={1600} />
                                </div>
                            )}
                            <footer className={styles.modalFooter}>
                                <span>{openResult.subtitle}</span>
                                <a href={openResult.file_path} target="_blank" rel="noreferrer">
                                    Open in new tab
                                </a>
                            </footer>
                        </section>
                    </div>
                )}
            </div>
        </section>
    );
}
