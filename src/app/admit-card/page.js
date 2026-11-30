"use client";

import Image from "next/image";
import { QRCodeSVG } from "qrcode.react";
import { useCallback, useEffect, useRef, useState } from "react";
import styles from "./page.module.css";

export default function AdmitCardPage() {
    const [classRoll, setClassRoll] = useState("");
    const [studentName, setStudentName] = useState("");
    const [mathAnswer, setMathAnswer] = useState("");
    const [challenge, setChallenge] = useState(null);
    const [challengeLoading, setChallengeLoading] = useState(true);
    const [challengeError, setChallengeError] = useState("");
    const [card, setCard] = useState(null);
    const [error, setError] = useState("");
    const [loading, setLoading] = useState(false);
    const [downloadError, setDownloadError] = useState("");
    const [downloading, setDownloading] = useState(false);
    const cardRef = useRef(null);

    const loadChallenge = useCallback(async () => {
        setChallengeLoading(true);
        setChallengeError("");
        try {
            const response = await fetch("/api/admit-cards", { cache: "no-store" });
            const result = await response.json();
            if (!response.ok || !result.challenge) {
                throw new Error(result.error || "Unable to load the security check.");
            }
            setChallenge(result.challenge);
            setMathAnswer("");
        } catch (requestError) {
            setChallenge(null);
            setChallengeError(requestError.message || "Unable to load the security check.");
        } finally {
            setChallengeLoading(false);
        }
    }, []);

    useEffect(() => {
        void loadChallenge();
    }, [loadChallenge]);

    async function findCard(event) {
        event.preventDefault();
        setCard(null);
        setError("");
        if (!challenge) {
            setError("Load the security check before searching.");
            return;
        }
        setLoading(true);
        try {
            const response = await fetch("/api/admit-cards", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                cache: "no-store",
                body: JSON.stringify({
                    classRoll,
                    studentName,
                    mathAnswer,
                    challengeToken: challenge.token,
                }),
            });
            const result = await response.json();
            if (result.challenge) {
                setChallenge(result.challenge);
                setMathAnswer("");
            }
            if (!response.ok) {
                setError(result.error || "Unable to verify the details.");
                if (!result.challenge) await loadChallenge();
                return;
            }
            if (!result.challenge) await loadChallenge();
            setCard(result.card);
        } catch (requestError) {
            setError(requestError.message || "Unable to find the admit card right now.");
            await loadChallenge();
        } finally {
            setLoading(false);
        }
    }

    function printCard() {
        document.body.classList.add("afc-admit-card-print");
        window.addEventListener(
            "afterprint",
            () => document.body.classList.remove("afc-admit-card-print"),
            { once: true }
        );
        window.print();
    }

    async function downloadCard() {
        if (!cardRef.current) return;

        setDownloading(true);
        setDownloadError("");
        try {
            const [{ default: html2canvas }, { jsPDF }] = await Promise.all([
                import("html2canvas"),
                import("jspdf"),
            ]);
            const canvas = await html2canvas(cardRef.current, {
                backgroundColor: "#ffffff",
                scale: 2,
                useCORS: true,
                windowWidth: Math.max(document.documentElement.clientWidth, 1200),
            });
            const pdf = new jsPDF({
                orientation: "landscape",
                unit: "mm",
                format: "a4",
                compress: true,
            });
            const pageWidth = pdf.internal.pageSize.getWidth();
            const pageHeight = pdf.internal.pageSize.getHeight();
            const margin = 8;
            const scale = Math.min(
                (pageWidth - margin * 2) / canvas.width,
                (pageHeight - margin * 2) / canvas.height
            );
            const width = canvas.width * scale;
            const height = canvas.height * scale;
            const x = (pageWidth - width) / 2;
            const y = (pageHeight - height) / 2;
            const roll = String(card.roll_no || "")
                .replace(/[^\w-]/g, "-") || "student";

            pdf.addImage(canvas.toDataURL("image/png"), "PNG", x, y, width, height);
            pdf.save(`AFCS-2026-Admit-Card-${roll}.pdf`);
        } catch (downloadFailure) {
            console.error("Unable to download admit card:", downloadFailure);
            setDownloadError("Could not create the PDF. Please try printing and choose Save as PDF.");
        } finally {
            setDownloading(false);
        }
    }

    return (
        <main className={styles.page}>
            <section className={styles.hero}>
                <div className={styles.heroContent}>
                    <span className={styles.eyebrow}>AFCS 2026 · SCHOLARSHIP EXAMINATION</span>
                    <h1>Admit Card Download</h1>
                    <p>Enter your details to find your admit card, then download a PDF or print it.</p>
                </div>
                <div className={styles.heroMark} aria-hidden="true">A</div>
            </section>

            <section className={styles.content}>
                <form className={styles.lookup} onSubmit={findCard}>
                    <div className={styles.sectionHeading}>
                        <span className={styles.step}>01</span>
                        <div>
                            <h2>Enter Student Details</h2>
                            <p>Use the same details shown on your admit card.</p>
                        </div>
                    </div>

                    <div className={styles.fields}>
                        <label>
                            <span>Student Name <b>*</b></span>
                            <input
                                type="text"
                                value={studentName}
                                onChange={(event) => setStudentName(event.target.value)}
                                placeholder="Enter your full name"
                                maxLength={180}
                                autoComplete="name"
                                required
                            />
                        </label>
                        <label>
                            <span>Class Roll <b>*</b></span>
                            <input
                                type="text"
                                value={classRoll}
                                onChange={(event) => setClassRoll(event.target.value)}
                                placeholder="Enter your class roll"
                                maxLength={80}
                                autoComplete="off"
                                required
                            />
                        </label>
                        <label>
                            <span>Security Check <b>*</b></span>
                            <div className={styles.challengeRow}>
                                <strong>{challenge?.question || (challengeLoading ? "Loading sum..." : "Sum unavailable")}</strong>
                                <input
                                    type="text"
                                    inputMode="numeric"
                                    value={mathAnswer}
                                    onChange={(event) => setMathAnswer(event.target.value)}
                                    placeholder="Answer"
                                    aria-label="Answer to the sum"
                                    maxLength={2}
                                    autoComplete="off"
                                    required
                                    disabled={!challenge || challengeLoading}
                                />
                                <button
                                    className={styles.refreshChallenge}
                                    type="button"
                                    onClick={loadChallenge}
                                    aria-label="Load a new sum"
                                    disabled={challengeLoading}
                                >
                                    ↻
                                </button>
                            </div>
                        </label>
                    </div>

                    {error && <p className={styles.error} role="alert">{error}</p>}
                    {challengeError && (
                        <p className={styles.error} role="alert">
                            {challengeError}{" "}
                            <button type="button" onClick={loadChallenge}>Reload security check</button>
                        </p>
                    )}
                    <div className={styles.formFooter}>
                        <p>Your details are only used to find the matching admit card.</p>
                        <button type="submit" disabled={loading || challengeLoading || !challenge}>
                            {loading ? "Searching..." : challengeLoading ? "Loading sum..." : "Find Admit Card"}
                            {!loading && !challengeLoading && <span aria-hidden="true">→</span>}
                        </button>
                    </div>
                </form>

                {card && (
                    <section className={styles.result} aria-live="polite">
                        <div className={styles.resultHeading}>
                            <div>
                                <span className={styles.eyebrow}>Your admit card is ready</span>
                                <h2>Review or download your card</h2>
                            </div>
                            <div className={styles.cardActions}>
                                <button
                                    className={styles.downloadButton}
                                    type="button"
                                    onClick={downloadCard}
                                    disabled={downloading}
                                >
                                    <span aria-hidden="true">↓</span>
                                    {downloading ? "Preparing PDF..." : "Download PDF"}
                                </button>
                                <button className={styles.printButton} type="button" onClick={printCard}>
                                    Print
                                </button>
                            </div>
                        </div>

                        {downloadError && <p className={styles.error} role="alert">{downloadError}</p>}

                        <article className={styles.admitCard} data-print-admit-card ref={cardRef}>
                            <div className={styles.watermark} aria-hidden="true">
                                <Image
                                    src="/static/images/logo-no-bg.png"
                                    alt=""
                                    width={420}
                                    height={540}
                                />
                            </div>
                            <header className={styles.cardHeader}>
                                <Image
                                    src="/static/images/logo-no-bg.png"
                                    alt="Adarsha Futanta Club logo"
                                    width={84}
                                    height={108}
                                    className={styles.logo}
                                />
                                <div className={styles.cardTitle}>
                                    <p className={styles.cardOrg}>ADARSHA FUTANTA CLUB</p>
                                    <h2>Scholarship Examination 2026</h2>
                                    <p className={styles.examCenter}>
                                        Exam Center: {card.exam_center || "—"}
                                    </p>
                                    <span className={styles.admitLabel}>OFFICIAL ADMIT CARD</span>
                                </div>
                                <div className={styles.rollBadge}>
                                    <small>ROLL NO.</small>
                                    <strong>{card.roll_no}</strong>
                                </div>
                            </header>

                            <div className={styles.cardBody}>
                                <div className={styles.candidateArea}>
                                    <div className={styles.studentDetails}>
                                        <div className={`${styles.detail} ${styles.full}`}>
                                            <span>Name of Student</span><strong>{card.student_name}</strong>
                                        </div>
                                        <div className={styles.detail}>
                                            <span>Father&apos;s Name</span><strong>{card.father_name || "—"}</strong>
                                        </div>
                                        <div className={styles.detail}>
                                            <span>Mother&apos;s Name</span><strong>{card.mother_name || "—"}</strong>
                                        </div>
                                        <div className={`${styles.detail} ${styles.full}`}>
                                            <span>Name of Institute</span><strong>{card.institute_name}</strong>
                                        </div>
                                        <div className={styles.detail}>
                                            <span>Institute EIIN No.</span><strong>{card.institute_eiin || "—"}</strong>
                                        </div>
                                        <div className={styles.detail}>
                                            <span>Class Roll</span><strong>{card.class_roll || "—"}</strong>
                                        </div>
                                        <div className={`${styles.detail} ${styles.full}`}>
                                            <span>Exam Date &amp; Time</span><strong>{card.exam_date_time || "—"}</strong>
                                        </div>
                                    </div>

                                    <div className={styles.cardSidePanel}>
                                        <div className={styles.photoBox}>
                                            <span>STUDENT PHOTO</span>
                                            <small>Attach photo here</small>
                                        </div>
                                        <div className={styles.qrPanel}>
                                            <QRCodeSVG
                                                value={`AFCS-2026|ROLL-${card.roll_no}`}
                                                size={100}
                                                level="M"
                                                marginSize={2}
                                                title={`Admit card QR code for roll ${card.roll_no}`}
                                            />
                                            <span>ADMIT CARD ID</span>
                                            <strong>{card.roll_no}</strong>
                                        </div>
                                    </div>
                                </div>

                                <div className={styles.signatures}>
                                    <div><span>Signature of Exam Controller</span></div>
                                    <div><span>Signature of Chairman</span></div>
                                </div>
                            </div>
                            <footer className={styles.cardFooter}>
                                <span>AFCS · Scholarship Examination 2026</span>
                                <span>Please bring this admit card on exam day</span>
                            </footer>
                        </article>
                    </section>
                )}
            </section>
        </main>
    );
}
