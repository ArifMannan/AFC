"use client";

import { usePathname } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import styles from "./NoticePopup.module.css";

export default function NoticePopup() {
    const pathname = usePathname();
    const [notice, setNotice] = useState(null);

    const closeNotice = useCallback(() => {
        if (notice) {
            window.sessionStorage.setItem("dismissed-notice-id", String(notice.id));
            setNotice(null);
        }
    }, [notice]);

    useEffect(() => {
        if (pathname === "/admin" || pathname.startsWith("/admin/") || pathname === "/notices") {
            setNotice(null);
            return;
        }

        let cancelled = false;

        async function fetchNotice() {
            try {
                const response = await fetch("/api/notices", { cache: "no-store" });
                if (!response.ok) {
                    throw new Error(`Notice request failed (${response.status})`);
                }

                const data = await response.json();
                if (!cancelled) {
                    if (!data.notice) {
                        setNotice(null);
                    } else {
                        const dismissedNoticeId = window.sessionStorage.getItem("dismissed-notice-id");
                        if (dismissedNoticeId !== String(data.notice.id)) {
                            setNotice(data.notice);
                        }
                    }
                }
            } catch (error) {
                console.error("Unable to load site notice:", error);
            }
        }

        fetchNotice();
        return () => {
            cancelled = true;
        };
    }, [pathname]);

    useEffect(() => {
        if (!notice) return undefined;

        const handleKeyDown = (event) => {
            if (event.key === "Escape") closeNotice();
        };

        window.addEventListener("keydown", handleKeyDown);
        return () => window.removeEventListener("keydown", handleKeyDown);
    }, [notice, closeNotice]);

    if (!notice) return null;
    const externalLink = /^https?:\/\//i.test(notice.link || "");
    const noticeImage = (
        <Image
            className={styles.image}
            src={notice.image_path}
            alt={notice.title || "Site notice"}
            width={1200}
            height={900}
        />
    );

    return (
        <div
            className={styles.backdrop}
            onClick={closeNotice}
            role="presentation"
        >
            <section
                className={styles.dialog}
                role="dialog"
                aria-modal="true"
                aria-labelledby="site-notice-title"
                onClick={(event) => event.stopPropagation()}
            >
                <div className={styles.heading}>
                    <div>
                        <span className={styles.eyebrow}>Notice</span>
                        <h2 id="site-notice-title">{notice.title || "গুরুত্বপূর্ণ নোটিশ"}</h2>
                    </div>
                    <button
                        type="button"
                        className={styles.close}
                        onClick={closeNotice}
                        aria-label="Close notice"
                    >
                        ×
                    </button>
                </div>
                {notice.link ? (
                    <a
                        className={styles.link}
                        href={notice.link}
                        target={externalLink ? "_blank" : undefined}
                        rel={externalLink ? "noopener noreferrer" : undefined}
                    >
                        {noticeImage}
                        <span>Open linked page ↗</span>
                    </a>
                ) : noticeImage}
            </section>
        </div>
    );
}
