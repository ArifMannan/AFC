"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import styles from "./page.module.css";

function textLines(value) {
    if (!value) return [];
    return String(value).split(/[\n,]+/).map((item) => item.trim()).filter(Boolean);
}

export default function MemberProfilePage() {
    const params = useParams();
    const [member, setMember] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");

    useEffect(() => {
        let active = true;
        async function loadMember() {
            try {
                const response = await fetch(`/api/members?id=${encodeURIComponent(params.id)}`, { cache: "no-store" });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error || "Unable to load member profile");
                if (active) setMember(data.member);
            } catch (loadError) {
                if (active) setError(loadError.message);
            } finally {
                if (active) setLoading(false);
            }
        }
        loadMember();
        return () => { active = false; };
    }, [params.id]);

    if (loading) return <main className={styles.page}><p className={styles.message}>Loading member profile...</p></main>;
    if (error || !member) return (
        <main className={styles.page}>
            <div className={styles.message} role="alert">
                <p>{error || "Member profile not found."}</p>
                <Link href="/our-members">Back to members</Link>
            </div>
        </main>
    );

    const careerItems = textLines(member.career);
    const contributionItems = textLines(member.club_contributions);
    const initials = member.name.split(/\s+/).slice(0, 2).map((part) => part[0]).join("").toUpperCase();

    return (
        <main className={styles.page}>
            <Link href="/our-members" className={styles.backLink}>&larr; Back to members</Link>
            <article className={styles.profile}>
                <section className={styles.hero}>
                    <div className={styles.photo}>
                        {member.image_path ? (
                            <Image src={member.image_path} alt={member.name} fill sizes="240px" />
                        ) : (
                            <span>{initials}</span>
                        )}
                    </div>
                    <div className={styles.identity}>
                        <span className={styles.status}>{member.profile_status || "Active Member"}</span>
                        {member.leadership_team && <p className={styles.leadership}>{member.leadership_team}</p>}
                        <h1>{member.name}</h1>
                        {member.role && <h2>{member.role}</h2>}
                        {member.member_since && <p className={styles.since}>Member since {member.member_since}</p>}
                    </div>
                </section>

                <div className={styles.layout}>
                    <aside className={styles.sidebar}>
                        <h3>Professional Overview</h3>
                        <dl>
                            {member.profession && <><dt>Work designation</dt><dd>{member.profession}</dd></>}
                            {member.organization && <><dt>Company</dt><dd>{member.organization}</dd></>}
                            {member.education && <><dt>Education</dt><dd>{member.education}</dd></>}
                            {member.location && <><dt>Location</dt><dd>{member.location}</dd></>}
                        </dl>
                    </aside>

                    <div className={styles.content}>
                        {member.about_me && <section><h3>About Me</h3><p>{member.about_me}</p></section>}
                        {careerItems.length > 0 && (
                            <section>
                                <h3>Career &amp; Business</h3>
                                <ul>{careerItems.map((item) => <li key={item}>{item}</li>)}</ul>
                            </section>
                        )}
                        {member.journey && <section><h3>My Journey</h3><p>{member.journey}</p></section>}
                        {contributionItems.length > 0 && (
                            <section>
                                <h3>Club Contributions</h3>
                                <ul>{contributionItems.map((item) => <li key={item}>{item}</li>)}</ul>
                            </section>
                        )}
                        {member.member_message && (
                            <blockquote className={styles.messageCard}>
                                &ldquo;{member.member_message}&rdquo;
                            </blockquote>
                        )}
                        <div className={styles.connect}>
                            <span>Connect with Member</span>
                        </div>
                    </div>
                </div>
            </article>
        </main>
    );
}
