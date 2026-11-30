"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import styles from "./sponsors.module.css";

export default function Sponsors() {
    const [sponsors, setSponsors] = useState([]);
    const [error, setError] = useState("");

    useEffect(() => {
        let cancelled = false;

        async function loadSponsors() {
            try {
                const response = await fetch("/api/sponsors", { cache: "no-store" });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error || "Unable to load sponsors");
                if (!cancelled) setSponsors(Array.isArray(data.sponsors) ? data.sponsors : []);
            } catch (loadError) {
                console.error("Unable to load sponsors:", loadError);
                if (!cancelled) setError(loadError.message);
            }
        }

        loadSponsors();
        return () => {
            cancelled = true;
        };
    }, []);

    if (!sponsors.length && !error) return null;

    return (
        <section className={styles.section} aria-labelledby="sponsors-title">
            <div className={styles.container}>
                <h2 id="sponsors-title" className={styles.title}>Our Sponsors</h2>
                {error ? (
                    <p className={styles.error} role="alert">{error}</p>
                ) : (
                    <ul className={styles.list}>
                        {sponsors.map((sponsor) => (
                            <li className={styles.item} key={sponsor.id}>
                                {sponsor.website_url ? (
                                    <a
                                        className={styles.logoLink}
                                        href={sponsor.website_url}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        aria-label={`Visit ${sponsor.name} website`}
                                    >
                                        <Image
                                            className={styles.logo}
                                            src={sponsor.logo_path}
                                            alt={sponsor.name}
                                            width={220}
                                            height={110}
                                            sizes="(max-width: 575px) 140px, 220px"
                                        />
                                    </a>
                                ) : (
                                    <div className={styles.logoLink}>
                                        <Image
                                            className={styles.logo}
                                            src={sponsor.logo_path}
                                            alt={sponsor.name}
                                            width={220}
                                            height={110}
                                            sizes="(max-width: 575px) 140px, 220px"
                                        />
                                    </div>
                                )}
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </section>
    );
}
