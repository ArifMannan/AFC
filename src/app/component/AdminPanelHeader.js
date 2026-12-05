"use client";

import Link from "next/link";
import { signOut, useSession } from "next-auth/react";
import styles from "./AdminPanelHeader.module.css";

export default function AdminPanelHeader({ sidebarToggled, onSidebarToggle }) {
    const { data: session } = useSession();
    const role = session?.user?.role;
    const roleLabel = role === "superadmin" ? "Superadmin" : role === "admin" ? "Admin" : "Member";

    return (
        <header className={styles.header}>
            <div className={styles.identityGroup}>
                <button
                    type="button"
                    className={styles.menuToggle}
                    aria-label={sidebarToggled ? "Close admin navigation" : "Open admin navigation"}
                    aria-controls="admin-navigation-sidebar"
                    aria-expanded={sidebarToggled}
                    onClick={onSidebarToggle}
                >
                    <span className={styles.hamburgerIcon} aria-hidden="true">
                        <span />
                        <span />
                        <span />
                    </span>
                </button>
                <div className={styles.identity}>
                    <span className={styles.eyebrow}>AFC CONTROL PANEL</span>
                    <strong>Welcome, {session?.user?.name || "Account"}</strong>
                    <span className={styles.role}>{roleLabel}</span>
                </div>
            </div>
            <nav className={styles.actions} aria-label="Admin account actions">
                <Link href="/">Visit website</Link>
                <Link href="/admin/profile">My profile</Link>
                <button type="button" onClick={() => signOut({ redirectTo: "/" })}>Sign out</button>
            </nav>
        </header>
    );
}
