"use client";

import { useEffect, useMemo, useState } from "react";
import MemberCard from "../component/OurTeam/MemberCard";
import styles from "./page.module.css";

export default function TeamPage() {
    const [categories, setCategories] = useState([]);
    const [selectedCategory, setSelectedCategory] = useState("all");
    const [search, setSearch] = useState("");
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const [reloadKey, setReloadKey] = useState(0);

    useEffect(() => {
        let active = true;

        async function loadMembers() {
            setLoading(true);
            setError("");
            try {
                const response = await fetch("/api/members", { cache: "no-store" });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error || "Unable to load members");
                if (active) setCategories(Array.isArray(data.categories) ? data.categories : []);
            } catch (loadError) {
                if (active) setError(loadError.message);
            } finally {
                if (active) setLoading(false);
            }
        }

        loadMembers();
        return () => {
            active = false;
        };
    }, [reloadKey]);

    const visibleCategories = useMemo(() => {
        const query = search.trim().toLowerCase();
        return categories
            .filter((category) => selectedCategory === "all" || String(category.id) === selectedCategory)
            .map((category) => {
                if (!query || category.name.toLowerCase().includes(query)) return category;
                return {
                    ...category,
                    members: category.members.filter((member) => (
                        `${member.name} ${member.role} ${member.profession || ""} ${member.organization || ""}`.toLowerCase().includes(query)
                    )),
                };
            })
            .filter((category) => category.members.length > 0);
    }, [categories, search, selectedCategory]);

    const memberCount = categories.reduce((total, category) => total + category.members.length, 0);

    return (
        <main className={styles.page}>
            <header className={styles.hero}>
                <p className={styles.eyebrow}>People behind our work</p>
                <h1>Our Members</h1>
                <p>Meet the advisors, directors, and team members building a stronger community together.</p>
                <div className={styles.stats}>
                    <span><strong>{categories.length}</strong> active categories</span>
                    <span><strong>{memberCount}</strong> active members</span>
                </div>
            </header>

            <section className={styles.directory} aria-label="Member directory">
                <div className={styles.controls}>
                    <label className={styles.search}>
                        <span className={styles.visuallyHidden}>Search members or categories</span>
                        <span aria-hidden="true">⌕</span>
                        <input
                            type="search"
                            value={search}
                            onChange={(event) => setSearch(event.target.value)}
                            placeholder="Search members or categories"
                        />
                    </label>
                    <nav className={styles.filters} aria-label="Filter by category">
                        <button
                            type="button"
                            className={selectedCategory === "all" ? styles.selected : ""}
                            onClick={() => setSelectedCategory("all")}
                        >
                            All members
                        </button>
                        {categories.map((category) => (
                            <button
                                type="button"
                                key={category.id}
                                className={selectedCategory === String(category.id) ? styles.selected : ""}
                                onClick={() => setSelectedCategory(String(category.id))}
                            >
                                {category.name}
                            </button>
                        ))}
                    </nav>
                </div>

                {loading ? (
                    <p className={styles.message}>Loading member directory...</p>
                ) : error ? (
                    <div className={styles.message} role="alert">
                        <p>{error}</p>
                        <button type="button" onClick={() => setReloadKey((key) => key + 1)}>Try again</button>
                    </div>
                ) : visibleCategories.length === 0 ? (
                    <p className={styles.message}>
                        {search ? "No members match your search." : "No active member profiles are available yet."}
                    </p>
                ) : (
                    <div className={styles.categoryList}>
                        {visibleCategories.map((category) => (
                            <section className={styles.category} key={category.id}>
                                <header className={styles.categoryHeader}>
                                    <div>
                                        <p>Member category</p>
                                        <h2>{category.name}</h2>
                                    </div>
                                    <span>{category.members.length} {category.members.length === 1 ? "member" : "members"}</span>
                                </header>
                                <div className={styles.members}>
                                    {category.members.map((member) => (
                                        <MemberCard key={member.id} member={member} />
                                    ))}
                                </div>
                            </section>
                        ))}
                    </div>
                )}
            </section>
        </main>
    );
}
