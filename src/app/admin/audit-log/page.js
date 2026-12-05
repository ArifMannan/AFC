"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { Alert, Input, Table, Tag, Typography } from "antd";
import styles from "../dashboard.module.css";

function formatDateTime(value) {
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "—" : date.toLocaleString();
}

export default function AuditLogPage() {
    const { data: session, status } = useSession();
    const [events, setEvents] = useState([]);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(20);
    const [queryInput, setQueryInput] = useState("");
    const [query, setQuery] = useState("");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState("");
    const isSuperAdmin = session?.user?.role === "superadmin";

    useEffect(() => {
        if (status !== "authenticated" || !isSuperAdmin) return undefined;
        const controller = new AbortController();
        const params = new URLSearchParams({
            page: String(page),
            pageSize: String(pageSize),
            q: query,
        });
        setLoading(true);
        setError("");
        fetch(`/api/admin/audit-log?${params}`, { cache: "no-store", signal: controller.signal })
            .then(async (response) => {
                const data = await response.json();
                if (!response.ok) throw new Error(data.error || "Unable to load the audit log.");
                if (!controller.signal.aborted) {
                    setEvents(data.events || []);
                    setTotal(Number(data.count) || 0);
                }
            })
            .catch((requestError) => {
                if (!controller.signal.aborted) setError(requestError.message);
            })
            .finally(() => {
                if (!controller.signal.aborted) setLoading(false);
            });
        return () => controller.abort();
    }, [isSuperAdmin, page, pageSize, query, status]);

    const columns = [
        { title: "Time", dataIndex: "created_at", key: "created_at", render: formatDateTime },
        {
            title: "Actor",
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
        { title: "Role", dataIndex: "actor_role", key: "actor_role", render: (role) => <Tag color="purple">{role}</Tag> },
        { title: "Action", dataIndex: "action", key: "action", render: (action) => action.replaceAll("_", " ") },
        { title: "Resource", dataIndex: "resource", key: "resource", render: (resource) => resource.replaceAll("_", " ") },
        { title: "Record", dataIndex: "resource_id", key: "resource_id", render: (id) => id || "—" },
        {
            title: "Details",
            dataIndex: "details",
            key: "details",
            render: (details) => details ? JSON.stringify(details) : "—",
        },
    ];

    if (status === "loading") {
        return <main className={styles.page}><Typography.Text>Checking access...</Typography.Text></main>;
    }
    if (!isSuperAdmin) {
        return <main className={styles.page}><Alert type="error" message="Superadmin access required." /></main>;
    }

    return (
        <main className={styles.page}>
            <header className={styles.header}>
                <Typography.Text className={styles.eyebrow}>SUPERADMIN</Typography.Text>
                <Typography.Title level={1}>Audit log</Typography.Title>
                <Typography.Paragraph>
                    Successful admin changes are recorded with the actor, action, resource, and time. Passwords and submitted field values are not stored here.
                </Typography.Paragraph>
            </header>
            {error && <Alert className={styles.alert} type="error" showIcon message={error} />}
            <Input.Search
                allowClear
                enterButton="Search"
                placeholder="Search action, resource, record ID, name, or email"
                value={queryInput}
                onChange={(event) => setQueryInput(event.target.value)}
                onSearch={(value) => {
                    setPage(1);
                    setQuery(value.trim());
                }}
                style={{ maxWidth: 420, marginBottom: 16 }}
            />
            <Table
                rowKey="id"
                columns={columns}
                dataSource={events}
                loading={loading}
                scroll={{ x: 1000 }}
                locale={{ emptyText: "No audit events recorded yet." }}
                pagination={{
                    current: page,
                    pageSize,
                    total,
                    showSizeChanger: true,
                    pageSizeOptions: ["10", "20", "50"],
                    showTotal: (count) => `${count} events`,
                }}
                onChange={(pagination) => {
                    setPage(pagination.current || 1);
                    setPageSize(pagination.pageSize || 20);
                }}
            />
        </main>
    );
}
