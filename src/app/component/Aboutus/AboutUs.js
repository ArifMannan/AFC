"use client";

import React, { useEffect, useState } from "react";
import Image from "next/image";
import { FaUsers, FaGraduationCap, FaHandsHelping, FaFutbol } from "react-icons/fa";
import styles from "./AboutUs.module.css";

const FEATURE_ICONS = {
    users: FaUsers,
    graduation: FaGraduationCap,
    hands: FaHandsHelping,
    football: FaFutbol,
};

const Aboutus = () => {
    const [about, setAbout] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [reloadKey, setReloadKey] = useState(0);

    useEffect(() => {
        let active = true;

        async function loadAbout() {
            setLoading(true);
            setError("");
            try {
                const response = await fetch("/api/about-us", { cache: "no-store" });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error || "Unable to load About Us content");
                if (active) setAbout(data.about);
            } catch (loadError) {
                if (active) setError(loadError.message);
            } finally {
                if (active) setLoading(false);
            }
        }

        loadAbout();
        return () => {
            active = false;
        };
    }, [reloadKey]);

    if (loading) {
        return (
            <section className="section about">
                <div className={`container ${styles.state}`}>Loading About Us...</div>
            </section>
        );
    }

    if (error || !about) {
        return (
            <section className="section about">
                <div className={`container ${styles.state}`} role="alert">
                    <p>{error || "About Us content is not available."}</p>
                    <button className="btn btn-success" type="button" onClick={() => setReloadKey((key) => key + 1)}>
                        Try again
                    </button>
                </div>
            </section>
        );
    }

    return (
        <section className="section about">
            <div className="container">
                <div className="row align-items-center">
                    <div className="col-lg-6 mb-5 mb-lg-0">
                        <div className="row gx-2 about__thumb-wrapper">
                            {about.images.map((image, index) => (
                                <div key={`${image.image_path}-${index}`} className="col-6 mb-2">
                                    <div className="about-image-tile">
                                        <Image
                                            src={image.image_path}
                                            alt={image.alt}
                                            fill
                                            sizes="(max-width: 575px) 45vw, (max-width: 991px) 22vw, 18vw"
                                            className="rounded-3"
                                        />
                                    </div>
                                </div>
                            ))}
                            <div className="col-6 mb-2">
                                <div className="experience-badge">
                                    <strong>{about.experience_years}</strong>
                                    <span>Years of Experience</span>
                                </div>
                            </div>
                        </div>
                    </div>

                    <div className="col-lg-6">
                        <h5 className="text-success">{about.eyebrow}</h5>
                        <h2 className={`${styles.aboutTitle} fw-bold mb-3`}>{about.title}</h2>
                        <p className="mb-4">{about.description}</p>

                        <div className="about__features mb-4">
                            {about.features.map((feature, index) => {
                                const Icon = FEATURE_ICONS[feature.icon] || FaUsers;
                                return (
                                    <div key={`${feature.title}-${index}`} className="d-flex mb-3">
                                        <div className="me-3 about-feature-icon">
                                            <Icon size={34} aria-hidden="true" />
                                        </div>
                                        <div>
                                            <h6 className="mb-1">{feature.title}</h6>
                                            <p className="mb-0 text-muted">{feature.text}</p>
                                        </div>
                                    </div>
                                );
                            })}
                        </div>

                        <a href={about.read_more_url} className="btn btn-success">
                            {about.read_more_text}
                        </a>
                    </div>
                </div>
            </div>

            <style jsx>{`
                .about__thumb-wrapper {
                    position: relative;
                }
                .about-image-tile,
                .experience-badge {
                    position: relative;
                    width: 100%;
                    aspect-ratio: 7 / 6;
                    overflow: hidden;
                    border-radius: 12px;
                }
                .about-image-tile :global(img) {
                    object-fit: cover;
                }
                .experience-badge {
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    flex-direction: column;
                    padding: 18px;
                    background: linear-gradient(145deg, #ed6860, #c73d50);
                    box-shadow: 0 12px 28px rgba(183, 54, 68, 0.22);
                    color: #fff;
                    text-align: center;
                }
                .experience-badge strong {
                    font-size: clamp(24px, 3vw, 38px);
                    line-height: 1;
                }
                .experience-badge span {
                    margin-top: 9px;
                    font-size: 12px;
                    font-weight: 600;
                }
                .about-feature-icon {
                    color: #0e7a31;
                }
            `}</style>
        </section>
    );
};

export default Aboutus;
