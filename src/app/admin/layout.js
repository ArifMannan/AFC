'use client';
import React from "react";
import ProtectedRoute from "../component/ProtectedRoute";
import AdminPanelHeader from "../component/AdminPanelHeader";
import styles from './admin.module.css';
import AdminSidebar from "../component/adminSidebar/AdminSidebar";

const Layout = ({ children }) => {
    return (
        <ProtectedRoute requiredRole="admin">
            <div className={styles.adminLayout}>
                <aside className={styles.sidebarColumn}>
                    <AdminSidebar />
                </aside>
                <div className={styles.content}>
                    <AdminPanelHeader />
                    <main>
                        {children}
                    </main>
                </div>
            </div>
        </ProtectedRoute>
    );
};

export default Layout;