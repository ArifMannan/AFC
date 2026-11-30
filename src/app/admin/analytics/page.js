"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { Alert, Card, Col, Row, Table, Typography } from "antd";
import styles from "../dashboard.module.css";

export default function VisitorAnalyticsPage() {
    const { data: session, status } = useSession();
    const [analytics, setAnalytics] = useState(null);
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState("");
    const isSuperAdmin = session?.user?.role === "superadmin";

    useEffect(() => {
        if (status === "loading") return undefined;
        if (!isSuperAdmin) {
            setLoading(false);
            return undefined;
        }
        const controller = new AbortController();
        fetch("/api/admin/analytics", { cache: "no-store", signal: controller.signal })
            .then(async (response) => {
                const data = await response.json();
                if (!response.ok) throw new Error(data.error || "Unable to load visitor analytics.");
                if (!controller.signal.aborted) setAnalytics(data);
            })
            .catch((requestError) => {
                if (!controller.signal.aborted) setError(requestError.message);
            })
            .finally(() => {
                if (!controller.signal.aborted) setLoading(false);
            });
        return () => controller.abort();
    }, [isSuperAdmin, status]);

    const columns = [
        { title: "Page", dataIndex: "path", key: "path" },
        { title: "Views (last 30 days)", dataIndex: "views", key: "views" },
    ];

    if (status === "loading" || loading) {
        return <main className={styles.page}><Typography.Text>Loading visitor analytics...</Typography.Text></main>;
    }
    if (!isSuperAdmin) {
        return <main className={styles.page}><Alert type="error" message="Superadmin access required." /></main>;
    }

    return (
        <main className={styles.page}>
            <header className={styles.header}>
                <Typography.Text className={styles.eyebrow}>SUPERADMIN</Typography.Text>
                <Typography.Title level={1}>Visitor analytics</Typography.Title>
                <Typography.Paragraph>
                    Counts are public page views, not unique visitors. The site stores page paths and timestamps only—not IP addresses or visitor identities.
                </Typography.Paragraph>
            </header>
            {error && <Alert className={styles.alert} type="error" showIcon message={error} />}
            <Row gutter={[16, 16]} className={styles.section}>
                {[
                    ["All-time page views", analytics?.totalPageViews],
                    ["Today", analytics?.todayPageViews],
                    ["Last 30 days", analytics?.last30DaysPageViews],
                ].map(([label, count]) => (
                    <Col xs={24} sm={8} key={label}>
                        <Card className={styles.metricCard}>
                            <span>{label}</span>
                            <strong>{Number(count || 0).toLocaleString()}</strong>
                        </Card>
                    </Col>
                ))}
            </Row>
            <Typography.Title level={2}>Most viewed pages</Typography.Title>
            <Table
                rowKey="path"
                columns={columns}
                dataSource={analytics?.popularPages || []}
                pagination={false}
                locale={{ emptyText: "No page views recorded yet." }}
            />
        </main>
    );
}
