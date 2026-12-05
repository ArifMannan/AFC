'use client';
import React, { useState } from "react";
import ProtectedRoute from "../component/ProtectedRoute";
import AdminPanelHeader from "../component/AdminPanelHeader";
import styles from './admin.module.css';
import AdminSidebar from "../component/adminSidebar/AdminSidebar";

const Layout = ({ children }) => {
    const [sidebarToggled, setSidebarToggled] = useState(false);

    return (
        <ProtectedRoute requiredRole="admin">
            <div className={styles.adminLayout}>
                <aside className={styles.sidebarColumn}>
                    <AdminSidebar
                        toggled={sidebarToggled}
                        onToggledChange={setSidebarToggled}
                    />
                </aside>
                <div className={styles.content}>
                    <AdminPanelHeader
                        sidebarToggled={sidebarToggled}
                        onSidebarToggle={() => setSidebarToggled((toggled) => !toggled)}
                    />
                    <main>
                        {children}
                    </main>
                </div>
            </div>
        </ProtectedRoute>
    );
};

export default Layout;