"use client";

import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import styles from "./MemberCard.module.css";

export default function MemberCard({ member, compact = false }) {
    const [imageFailed, setImageFailed] = useState(false);
    const tones = [styles.toneGreen, styles.toneTeal, styles.toneAmber, styles.toneViolet];
    const tone = tones[Number(member.id) % tones.length] || styles.toneGreen;
    const initials = member.name
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part[0])
        .join("")
        .toUpperCase();

    return (
        <article className={`${styles.card} ${tone} ${compact ? styles.compact : ""}`}>
            <span className={styles.accentTop} aria-hidden="true" />
            <span className={styles.accentBottom} aria-hidden="true" />
            <div className={styles.avatar}>
                <div className={styles.ring} aria-hidden="true" />
                <div className={styles.photo}>
                    {member.image_path && !imageFailed ? (
                        <Image
                            src={member.image_path}
                            alt={member.name}
                            fill
                            sizes={compact ? "62px" : "(max-width: 600px) 120px, 140px"}
                            className={styles.image}
                            onError={() => setImageFailed(true)}
                        />
                    ) : (
                        <span className={styles.initials} aria-label={`${member.name} initials`}>
                            {initials}
                        </span>
                    )}
                </div>
            </div>
            <div className={styles.details}>
                <h3>{member.name}</h3>
                {member.role && <p className={styles.clubDesignation}>{member.role}</p>}
                {(member.profession || member.organization) && (
                    <p className={styles.workInfo}>
                        {member.profession && <span className={styles.workDesignation}>{member.profession}</span>}
                        {member.profession && member.organization && <span className={styles.separator}> at </span>}
                        {member.organization && <span className={styles.company}>{member.organization}</span>}
                    </p>
                )}
                <Link href={`/our-members/${member.id}`} className={styles.seeMore}>
                    See more
                </Link>
            </div>
        </article>
    );
}
