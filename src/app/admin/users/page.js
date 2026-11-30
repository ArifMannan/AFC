"use client";

import { useCallback, useEffect, useState } from "react";
import { useSession } from "next-auth/react";
import { Button, Form, Input, Modal, Select, Space, Table, Tag } from "antd";
import styles from "./users.module.css";

function formatDate(value) {
    if (!value) return "Unknown date";
    const date = new Date(value);
    return Number.isNaN(date.getTime())
        ? "Unknown date"
        : new Intl.DateTimeFormat("en-BD", { day: "numeric", month: "short", year: "numeric" }).format(date);
}

function formatDateInput(value) {
    if (!value) return "";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

export default function AdminUsersPage() {
    const { data: session, status: sessionStatus } = useSession();
    const [users, setUsers] = useState([]);
    const [total, setTotal] = useState(0);
    const [name, setName] = useState("");
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [role, setRole] = useState("user");
    const [query, setQuery] = useState("");
    const [searchValue, setSearchValue] = useState("");
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(10);
    const [refreshKey, setRefreshKey] = useState(0);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [savingEdit, setSavingEdit] = useState(false);
    const [editingUser, setEditingUser] = useState(null);
    const [editOpen, setEditOpen] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [editForm] = Form.useForm();
    const isSuperAdmin = session?.user?.role === "superadmin";

    const loadUsers = useCallback(async (signal) => {
        setError("");
        setLoading(true);
        try {
            const params = new URLSearchParams({
                page: String(page),
                pageSize: String(pageSize),
                q: query,
            });
            const response = await fetch(`/api/admin/users?${params}`, { cache: "no-store", signal });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to load accounts");
            setUsers(Array.isArray(data.users) ? data.users : []);
            setTotal(Number(data.count) || 0);
        } catch (loadError) {
            if (loadError.name !== "AbortError") setError(loadError.message);
        } finally {
            if (!signal?.aborted) setLoading(false);
        }
    }, [page, pageSize, query]);

    useEffect(() => {
        if (sessionStatus === "loading") return undefined;
        if (!isSuperAdmin) {
            setLoading(false);
            return undefined;
        }
        const controller = new AbortController();
        loadUsers(controller.signal);
        return () => controller.abort();
    }, [isSuperAdmin, loadUsers, refreshKey, sessionStatus]);

    async function createAccount(event) {
        event.preventDefault();
        setSaving(true);
        setError("");
        setSuccess("");
        try {
            const response = await fetch("/api/admin/users", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ name, email, password, role }),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to create account");

            setName("");
            setEmail("");
            setPassword("");
            setRole("user");
            setQuery("");
            setSearchValue("");
            setPage(1);
            setSuccess(`${data.role === "superadmin" ? "Superadmin" : data.role === "admin" ? "Admin" : "User"} account created.`);
            setRefreshKey((current) => current + 1);
        } catch (createError) {
            setError(createError.message);
        } finally {
            setSaving(false);
        }
    }

    function openEdit(user) {
        setEditingUser(user);
        editForm.setFieldsValue({
            name: user.name,
            email: user.email,
            role: user.role,
            category: user.category || "",
            designation: user.designation || "",
            occupation: user.occupation || "",
            phone: user.phone || "",
            blood_group: user.blood_group || "",
            birthdate: formatDateInput(user.birthdate),
            present_address: user.present_address || "",
        });
        setError("");
        setEditOpen(true);
    }

    async function saveUser(values) {
        if (!editingUser) return;
        setSavingEdit(true);
        setError("");
        setSuccess("");
        try {
            const response = await fetch("/api/admin/users", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ ...values, id: editingUser.id }),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to update account");

            setEditOpen(false);
            setEditingUser(null);
            setSuccess("Account updated successfully.");
            setRefreshKey((current) => current + 1);
        } catch (updateError) {
            setError(updateError.message);
        } finally {
            setSavingEdit(false);
        }
    }

    const columns = [
        {
            title: "Name",
            dataIndex: "name",
            key: "name",
            render: (value, user) => (
                <Space>
                    <strong>{value}</strong>
                    {String(user.id) === String(session?.user?.id) && <Tag>You</Tag>}
                </Space>
            ),
        },
        { title: "Email", dataIndex: "email", key: "email" },
        { title: "Category", dataIndex: "category", key: "category", render: (value) => value || "—" },
        { title: "Phone", dataIndex: "phone", key: "phone", render: (value) => value || "—" },
        {
            title: "Role",
            dataIndex: "role",
            key: "role",
            render: (value) => (
                <Tag color={value === "superadmin" ? "purple" : value === "admin" ? "green" : "default"}>
                    {value === "superadmin" ? "Superadmin" : value === "admin" ? "Admin" : "User"}
                </Tag>
            ),
        },
        { title: "Created", dataIndex: "created_at", key: "created_at", render: formatDate },
        {
            title: "Action",
            key: "action",
            render: (_, user) => (
                <Button onClick={() => openEdit(user)}>Edit</Button>
            ),
        },
    ];

    if (sessionStatus === "loading") {
        return <main className={styles.page}><p className={styles.empty}>Checking access...</p></main>;
    }
    if (!isSuperAdmin) {
        return (
            <main className={styles.page}>
                <p className={styles.error} role="alert">Only superadmins can manage user accounts.</p>
            </main>
        );
    }

    return (
        <main className={styles.page}>
            <header className={styles.header}>
                <p className={styles.eyebrow}>Admin settings</p>
                <h1>Account access</h1>
                <p>Create and update club accounts. Only superadmins can view users or assign admin roles.</p>
            </header>

            {error && <p className={styles.error} role="alert">{error}</p>}
            {success && <p className={styles.success} role="status">{success}</p>}

            <form className={styles.form} onSubmit={createAccount}>
                <div>
                    <h2>Create an account</h2>
                    <p>New accounts can sign in with their email and password.</p>
                </div>
                <div className={styles.fields}>
                    <label>
                        Full name
                        <input
                            type="text"
                            value={name}
                            onChange={(event) => setName(event.target.value)}
                            maxLength={150}
                            autoComplete="name"
                            required
                        />
                    </label>
                    <label>
                        Email
                        <input
                            type="email"
                            value={email}
                            onChange={(event) => setEmail(event.target.value)}
                            maxLength={254}
                            autoComplete="email"
                            required
                        />
                    </label>
                    <label>
                        Initial password
                        <input
                            type="password"
                            value={password}
                            onChange={(event) => setPassword(event.target.value)}
                            minLength={8}
                            maxLength={72}
                            autoComplete="new-password"
                            required
                        />
                        <small>At least 8 characters; maximum 72 bytes.</small>
                    </label>
                    <label>
                        Role
                        <select value={role} onChange={(event) => setRole(event.target.value)} required>
                            <option value="user">User</option>
                            <option value="admin">Admin</option>
                            <option value="superadmin">Superadmin</option>
                        </select>
                    </label>
                </div>
                <button className={styles.primaryButton} type="submit" disabled={saving}>
                    {saving ? "Creating..." : "Create account"}
                </button>
            </form>

            <section className={styles.listSection}>
                <div className={styles.listHeader}>
                    <h2>Students and registered accounts</h2>
                    <span>{total} total</span>
                </div>
                <Input.Search
                    allowClear
                    enterButton="Search"
                    placeholder="Search name, email, category, or phone"
                    value={searchValue}
                    onChange={(event) => setSearchValue(event.target.value)}
                    onSearch={(value) => {
                        setPage(1);
                        setQuery(value.trim());
                    }}
                    style={{ maxWidth: 420, marginBottom: 16 }}
                />
                <Table
                    rowKey="id"
                    columns={columns}
                    dataSource={users}
                    loading={loading}
                    scroll={{ x: 900 }}
                    locale={{ emptyText: "No accounts found." }}
                    pagination={{
                        current: page,
                        pageSize,
                        total,
                        showSizeChanger: true,
                        pageSizeOptions: ["10", "20", "50"],
                        showTotal: (count) => `${count} accounts`,
                    }}
                    onChange={(pagination) => {
                        setPage(pagination.current || 1);
                        setPageSize(pagination.pageSize || 10);
                    }}
                />
            </section>

            <Modal
                title="Edit account"
                open={editOpen}
                onCancel={() => {
                    if (savingEdit) return;
                    setEditOpen(false);
                    setEditingUser(null);
                }}
                onOk={() => editForm.submit()}
                confirmLoading={savingEdit}
                okText="Save changes"
                width={720}
                destroyOnClose
            >
                <Form form={editForm} layout="vertical" onFinish={saveUser}>
                    <div className={styles.fields}>
                        <Form.Item name="name" label="Full name" rules={[{ required: true, whitespace: true }]}>
                            <Input maxLength={150} />
                        </Form.Item>
                        <Form.Item name="email" label="Email" rules={[{ required: true, type: "email" }]}>
                            <Input maxLength={254} />
                        </Form.Item>
                        <Form.Item name="role" label="Role" rules={[{ required: true }]}>
                            <Select
                                options={[
                                    { value: "user", label: "User" },
                                    { value: "admin", label: "Admin" },
                                    { value: "superadmin", label: "Superadmin" },
                                ]}
                            />
                        </Form.Item>
                        <Form.Item name="category" label="Category"><Input maxLength={80} /></Form.Item>
                        <Form.Item name="designation" label="Designation"><Input maxLength={120} /></Form.Item>
                        <Form.Item name="occupation" label="Occupation"><Input maxLength={150} /></Form.Item>
                        <Form.Item
                            name="phone"
                            label="Phone"
                            rules={[{ pattern: /^\+?[0-9]{10,15}$/, message: "Enter a valid phone number." }]}
                        >
                            <Input maxLength={32} />
                        </Form.Item>
                        <Form.Item name="blood_group" label="Blood group"><Input maxLength={12} /></Form.Item>
                        <Form.Item name="birthdate" label="Birthdate"><Input type="date" /></Form.Item>
                        <Form.Item name="present_address" label="Present address">
                            <Input maxLength={500} />
                        </Form.Item>
                    </div>
                </Form>
            </Modal>
        </main>
    );
}
