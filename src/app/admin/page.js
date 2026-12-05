"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { Alert, Card, Col, Row, Table, Tag, Typography } from "antd";
import styles from "./dashboard.module.css";

const sections = [
    { title: "Banners", description: "Manage homepage banners.", href: "/admin/banner" },
    { title: "Notices", description: "Publish site notices.", href: "/admin/notices" },
    { title: "Admit cards", description: "Search and update student records.", href: "/admin/admit-cards" },
    { title: "Members", description: "Update the club member directory.", href: "/admin/members" },
    { title: "Blogs & magazines", description: "Manage articles and issues.", href: "/admin/blogs" },
    { title: "Scholarship results", description: "Manage scholarship results.", href: "/admin/scholarship-results" },
    { title: "Gallery", description: "Manage albums and photos.", href: "/admin/gallery" },
    { title: "Join Club", description: "Review membership requests.", href: "/admin/join-club" },
    { title: "Sponsors", description: "Manage sponsor information.", href: "/admin/sponsors" },
    { title: "About Us", description: "Update club information.", href: "/admin/about-us" },
];

function formatDateTime(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}

export default function AdminDashboard() {
    const { data: session } = useSession();
    const [analytics, setAnalytics] = useState(null);
    const [recentEvents, setRecentEvents] = useState([]);
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const isSuperAdmin = session?.user?.role === "superadmin";

    useEffect(() => {
        if (!isSuperAdmin) return undefined;
        const controller = new AbortController();
        setLoading(true);
        Promise.all([
            fetch("/api/admin/analytics", { cache: "no-store", signal: controller.signal }),
            fetch("/api/admin/audit-log?page=1&pageSize=6", { cache: "no-store", signal: controller.signal }),
        ])
            .then(async ([analyticsResponse, auditResponse]) => {
                const [analyticsData, auditData] = await Promise.all([
                    analyticsResponse.json(),
                    auditResponse.json(),
                ]);
                if (!analyticsResponse.ok) throw new Error(analyticsData.error || "Unable to load visitor metrics.");
                if (!auditResponse.ok) throw new Error(auditData.error || "Unable to load recent audit events.");
                if (!controller.signal.aborted) {
                    setAnalytics(analyticsData);
                    setRecentEvents(auditData.events || []);
                }
            })
            .catch((requestError) => {
                if (!controller.signal.aborted) setError(requestError.message);
            })
            .finally(() => {
                if (!controller.signal.aborted) setLoading(false);
            });
        return () => controller.abort();
    }, [isSuperAdmin]);

    const eventColumns = [
        {
            title: "Action",
            key: "action",
            render: (_, event) => (
                <span>{event.action.replaceAll("_", " ")} · {event.resource.replaceAll("_", " ")}</span>
            ),
        },
        {
            title: "User",
            key: "actor",
            render: (_, event) => (
                <div>
                    <strong>{event.actor_name || `Account #${event.actor_user_id}`}</strong>
                    {event.actor_email && (
                        <div><Typography.Text type="secondary">{event.actor_email}</Typography.Text></div>
                    )}
                </div>
            ),
        },
        { title: "Role", dataIndex: "actor_role", key: "actor_role", render: (role) => <Tag>{role}</Tag> },
        { title: "Time", dataIndex: "created_at", key: "created_at", render: formatDateTime },
    ];

    return (
        <main className={styles.page}>
            <header className={styles.header}>
                <Typography.Text className={styles.eyebrow}>ADMINISTRATION</Typography.Text>
                <Typography.Title level={1}>Dashboard</Typography.Title>
                <Typography.Paragraph>
                    Welcome, {session?.user?.name || "admin"}. Choose a section to manage the club website.
                </Typography.Paragraph>
            </header>

            {isSuperAdmin && error && <Alert type="error" showIcon message={error} className={styles.alert} />}

            {isSuperAdmin && (
                <>
                    <section className={styles.section}>
                        <div className={styles.sectionHeading}>
                            <Typography.Title level={2}>Site visits</Typography.Title>
                            <Link href="/admin/analytics">View analytics</Link>
                        </div>
                        <Typography.Paragraph type="secondary">
                            Page views, not unique visitors. No IP addresses or visitor identities are stored.
                        </Typography.Paragraph>
                        <Row gutter={[16, 16]}>
                            {[
                                ["All-time page views", analytics?.totalPageViews],
                                ["Today", analytics?.todayPageViews],
                                ["Last 30 days", analytics?.last30DaysPageViews],
                            ].map(([label, count]) => (
                                <Col xs={24} sm={8} key={label}>
                                    <Card loading={loading} className={styles.metricCard}>
                                        <span>{label}</span>
                                        <strong>{Number(count || 0).toLocaleString()}</strong>
                                    </Card>
                                </Col>
                            ))}
                        </Row>
                    </section>

                    <section className={styles.section}>
                        <div className={styles.sectionHeading}>
                            <Typography.Title level={2}>Recent audit activity</Typography.Title>
                            <Link href="/admin/audit-log">Open audit log</Link>
                        </div>
                        <Table
                            rowKey="id"
                            columns={eventColumns}
                            dataSource={recentEvents}
                            loading={loading}
                            pagination={false}
                            scroll={{ x: 600 }}
                            locale={{ emptyText: "No admin actions have been recorded yet." }}
                        />
                    </section>
                </>
            )}

            <section className={styles.section}>
                <Typography.Title level={2}>Manage website</Typography.Title>
                <Row gutter={[16, 16]}>
                    {sections.map((section) => (
                        <Col xs={24} sm={12} xl={8} key={section.href}>
                            <Link href={section.href} className={styles.sectionLink}>
                                <Card hoverable className={styles.sectionCard}>
                                    <strong>{section.title}</strong>
                                    <span>{section.description}</span>
                                </Card>
                            </Link>
                        </Col>
                    ))}
                    {isSuperAdmin && (
                        <Col xs={24} sm={12} xl={8}>
                            <Link href="/admin/users" className={styles.sectionLink}>
                                <Card hoverable className={styles.sectionCard}>
                                    <strong>User accounts</strong>
                                    <span>Create accounts and manage roles.</span>
                                </Card>
                            </Link>
                        </Col>
                    )}
                </Row>
            </section>
        </main>
    );
}
