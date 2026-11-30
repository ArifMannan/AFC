"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { useSession } from "next-auth/react";
import { Alert, Button, Card, Form, Input, Space, Typography } from "antd";
import styles from "./page.module.css";

function formatDateInput(value) {
    if (!value) return "";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? "" : date.toISOString().slice(0, 10);
}

export default function ProfilePage() {
    const router = useRouter();
    const { data: session, status, update } = useSession();
    const [profileForm] = Form.useForm();
    const [passwordForm] = Form.useForm();
    const [loading, setLoading] = useState(true);
    const [savingProfile, setSavingProfile] = useState(false);
    const [savingPassword, setSavingPassword] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");

    useEffect(() => {
        if (status === "unauthenticated") {
            router.replace("/auth/signin");
            return undefined;
        }
        if (status !== "authenticated") return undefined;

        const controller = new AbortController();
        fetch("/api/account/profile", { cache: "no-store", signal: controller.signal })
            .then(async (response) => {
                const data = await response.json();
                if (!response.ok) throw new Error(data.error || "Unable to load your profile.");
                if (!controller.signal.aborted) {
                    profileForm.setFieldsValue({
                        ...data.profile,
                        birthdate: formatDateInput(data.profile.birthdate),
                    });
                }
            })
            .catch((requestError) => {
                if (!controller.signal.aborted) setError(requestError.message);
            })
            .finally(() => {
                if (!controller.signal.aborted) setLoading(false);
            });
        return () => controller.abort();
    }, [profileForm, router, status]);

    async function saveProfile(values) {
        setSavingProfile(true);
        setError("");
        setSuccess("");
        try {
            const response = await fetch("/api/account/profile", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify(values),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to save your profile.");

            profileForm.setFieldsValue({
                ...data.profile,
                birthdate: formatDateInput(data.profile.birthdate),
                currentPassword: "",
            });
            await update({ user: { name: data.profile.name, email: data.profile.email } });
            setSuccess("Profile updated.");
        } catch (saveError) {
            setError(saveError.message);
        } finally {
            setSavingProfile(false);
        }
    }

    async function changePassword(values) {
        setSavingPassword(true);
        setError("");
        setSuccess("");
        try {
            const response = await fetch("/api/account/profile", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    currentPassword: values.currentPassword,
                    newPassword: values.newPassword,
                }),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to change your password.");
            passwordForm.resetFields();
            setSuccess("Password changed successfully.");
        } catch (saveError) {
            setError(saveError.message);
        } finally {
            setSavingPassword(false);
        }
    }

    if (status === "loading" || loading) {
        return <main className={styles.page}><Typography.Text>Loading your account...</Typography.Text></main>;
    }
    if (!session) return null;

    return (
        <main className={styles.page}>
            <header className={styles.header}>
                <Typography.Text className={styles.eyebrow}>ACCOUNT SETTINGS</Typography.Text>
                <Typography.Title level={1}>My profile</Typography.Title>
                <Typography.Paragraph>
                    Update your account details and change your password. Your role is managed by a superadmin.
                </Typography.Paragraph>
            </header>

            {error && <Alert className={styles.notice} type="error" showIcon message={error} />}
            {success && <Alert className={styles.notice} type="success" showIcon message={success} />}

            <Card title="Profile details" className={styles.card}>
                <Form form={profileForm} layout="vertical" onFinish={saveProfile}>
                    <div className={styles.grid}>
                        <Form.Item name="name" label="Full name" rules={[{ required: true, whitespace: true }]}>
                            <Input maxLength={150} autoComplete="name" />
                        </Form.Item>
                        <Form.Item name="email" label="Email" rules={[{ required: true, type: "email" }]}>
                            <Input maxLength={254} autoComplete="email" />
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
                        <Form.Item name="present_address" label="Present address" className={styles.fullWidth}>
                            <Input.TextArea maxLength={500} rows={3} />
                        </Form.Item>
                        <Form.Item
                            name="currentPassword"
                            label="Current password (required only when changing email)"
                            className={styles.fullWidth}
                        >
                            <Input.Password autoComplete="current-password" />
                        </Form.Item>
                    </div>
                    <Space>
                        <Button type="primary" htmlType="submit" loading={savingProfile}>Save profile</Button>
                        <Typography.Text type="secondary">Role: {session.user?.role || "user"}</Typography.Text>
                    </Space>
                </Form>
            </Card>

            <Card title="Change password" className={styles.card}>
                <Form form={passwordForm} layout="vertical" onFinish={changePassword}>
                    <div className={styles.grid}>
                        <Form.Item
                            name="currentPassword"
                            label="Current password"
                            rules={[{ required: true, message: "Enter your current password." }]}
                        >
                            <Input.Password autoComplete="current-password" />
                        </Form.Item>
                        <Form.Item
                            name="newPassword"
                            label="New password"
                            rules={[
                                { required: true, min: 8, message: "Use at least 8 characters." },
                                { max: 72, message: "Password must be no more than 72 characters." },
                            ]}
                        >
                            <Input.Password autoComplete="new-password" />
                        </Form.Item>
                        <Form.Item
                            name="confirmPassword"
                            label="Confirm new password"
                            dependencies={["newPassword"]}
                            rules={[
                                { required: true, message: "Confirm your new password." },
                                ({ getFieldValue }) => ({
                                    validator(_, value) {
                                        return !value || getFieldValue("newPassword") === value
                                            ? Promise.resolve()
                                            : Promise.reject(new Error("The passwords do not match."));
                                    },
                                }),
                            ]}
                        >
                            <Input.Password autoComplete="new-password" />
                        </Form.Item>
                    </div>
                    <Button type="primary" htmlType="submit" loading={savingPassword}>Change password</Button>
                </Form>
            </Card>
        </main>
    );
}
