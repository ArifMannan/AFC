"use client";

import { useEffect, useRef, useState } from "react";
import { Button, Form, Input, Modal, Table } from "antd";
import styles from "./page.module.css";

export default function AdminAdmitCardsPage() {
    const [document, setDocument] = useState(null);
    const [cards, setCards] = useState([]);
    const [filteredCount, setFilteredCount] = useState(0);
    const [currentCount, setCurrentCount] = useState(null);
    const [importedCount, setImportedCount] = useState(null);
    const [skippedCount, setSkippedCount] = useState(0);
    const [searchValue, setSearchValue] = useState("");
    const [query, setQuery] = useState("");
    const [page, setPage] = useState(1);
    const [pageSize, setPageSize] = useState(10);
    const [reloadKey, setReloadKey] = useState(0);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [savingEdit, setSavingEdit] = useState(false);
    const [editingCard, setEditingCard] = useState(null);
    const [editOpen, setEditOpen] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const inputRef = useRef(null);
    const [editForm] = Form.useForm();

    useEffect(() => {
        let cancelled = false;
        const params = new URLSearchParams({
            page: String(page),
            pageSize: String(pageSize),
            q: query,
        });
        setLoading(true);
        fetch(`/api/admin/admit-cards?${params}`, { cache: "no-store" })
            .then(async (response) => {
                const data = await response.json();
                if (!response.ok) throw new Error(data.error || "Unable to load admit cards.");
                if (!cancelled) {
                    setCards(Array.isArray(data.cards) ? data.cards : []);
                    setFilteredCount(Number(data.count) || 0);
                    if (!query) setCurrentCount(Number(data.count) || 0);
                }
            })
            .catch((requestError) => {
                if (!cancelled) setError(requestError.message);
            })
            .finally(() => {
                if (!cancelled) setLoading(false);
            });
        return () => {
            cancelled = true;
        };
    }, [page, pageSize, query, reloadKey]);

    async function importDocument(event) {
        event.preventDefault();
        if (!document) {
            setError("Choose the Word document first.");
            return;
        }
        if (!window.confirm("This will replace the current admit-card roster with the selected file. Continue?")) {
            return;
        }

        setSaving(true);
        setError("");
        setSuccess("");
        setImportedCount(null);
        setSkippedCount(0);
        try {
            const formData = new FormData();
            formData.append("document", document);
            const response = await fetch("/api/admin/admit-cards", { method: "POST", body: formData });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to import admit cards.");

            setImportedCount(data.imported);
            setSkippedCount(data.skipped);
            setCurrentCount(data.imported);
            setReloadKey((current) => current + 1);
            setSuccess(
                data.skipped
                    ? `${data.imported} admit cards imported; ${data.skipped} cards were skipped because required details are missing.`
                    : `${data.imported} admit cards imported successfully.`
            );
            setDocument(null);
            if (inputRef.current) inputRef.current.value = "";
        } catch (requestError) {
            setError(requestError.message || "The import could not be completed.");
        } finally {
            setSaving(false);
        }
    }

    function openEdit(card) {
        setEditingCard(card);
        editForm.setFieldsValue({
            roll_no: card.roll_no || "",
            class_roll: card.class_roll || "",
            student_name: card.student_name || "",
            father_name: card.father_name || "",
            mother_name: card.mother_name || "",
            institute_name: card.institute_name || "",
            institute_eiin: card.institute_eiin || "",
            exam_date_time: card.exam_date_time || "",
            exam_center: card.exam_center || "",
        });
        setError("");
        setEditOpen(true);
    }

    async function saveCard(values) {
        if (!editingCard) return;
        setSavingEdit(true);
        setError("");
        setSuccess("");
        try {
            const response = await fetch("/api/admin/admit-cards", {
                method: "PATCH",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ ...values, id: editingCard.id }),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to update admit card.");

            setEditOpen(false);
            setEditingCard(null);
            setSuccess("Admit card updated successfully.");
            setReloadKey((current) => current + 1);
        } catch (requestError) {
            setError(requestError.message || "Unable to update admit card.");
        } finally {
            setSavingEdit(false);
        }
    }

    const columns = [
        { title: "Roll no.", dataIndex: "roll_no", key: "roll_no" },
        { title: "Class roll", dataIndex: "class_roll", key: "class_roll", render: (value) => value || "—" },
        { title: "Student", dataIndex: "student_name", key: "student_name" },
        { title: "Institute", dataIndex: "institute_name", key: "institute_name" },
        { title: "EIIN", dataIndex: "institute_eiin", key: "institute_eiin", render: (value) => value || "—" },
        { title: "Exam center", dataIndex: "exam_center", key: "exam_center", render: (value) => value || "—" },
        {
            title: "Action",
            key: "action",
            render: (_, card) => <Button onClick={() => openEdit(card)}>Edit</Button>,
        },
    ];

    return (
        <main className={styles.page}>
            <header className={styles.header}>
                <span className={styles.eyebrow}>EXAM MANAGEMENT</span>
                <h1>Admit card data</h1>
                <p>Import, search, update, and browse student admit-card records.</p>
            </header>

            <section className={styles.panel}>
                <div className={styles.status}>
                    <span className={styles.statusIcon} aria-hidden="true">✓</span>
                    <div>
                        <strong>Current roster</strong>
                        <span>
                            {loading ? "Loading roster..." : `${currentCount ?? 0} student admit cards`}
                        </span>
                    </div>
                </div>

                {error && <p className={styles.error} role="alert">{error}</p>}
                {success && <p className={styles.success} role="status">{success}</p>}

                <form onSubmit={importDocument}>
                    <label className={styles.fileLabel} htmlFor="admit-card-document">
                        AFCS 2026 Word document (.docx, up to 10 MB)
                    </label>
                    <input
                        ref={inputRef}
                        id="admit-card-document"
                        type="file"
                        accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
                        onChange={(event) => {
                            setDocument(event.target.files?.[0] || null);
                            setError("");
                            setSuccess("");
                        }}
                    />
                    <p className={styles.note}>
                        Importing replaces the current roster. Only admins can upload this file, and student records are stored server-side—not as public files.
                    </p>
                    <button type="submit" disabled={saving || loading}>
                        {saving ? "Importing..." : "Import Admit Cards"}
                    </button>
                </form>

                {importedCount !== null && (
                    <p className={styles.result}>
                        Success: {importedCount} cards imported.
                        {skippedCount > 0 && ` ${skippedCount} cards were skipped because required details are missing.`}
                    </p>
                )}
            </section>

            <section className={styles.panel} aria-label="Admit-card student records">
                <div className={styles.status}>
                    <div>
                        <strong>Student records</strong>
                        <span>{filteredCount} matching admit cards</span>
                    </div>
                </div>
                <Input.Search
                    allowClear
                    enterButton="Search"
                    placeholder="Search roll, student, institute, or exam center"
                    value={searchValue}
                    onChange={(event) => setSearchValue(event.target.value)}
                    onSearch={(value) => {
                        setPage(1);
                        setQuery(value.trim());
                    }}
                    style={{ maxWidth: 460, marginBottom: 16 }}
                />
                <Table
                    rowKey="id"
                    columns={columns}
                    dataSource={cards}
                    loading={loading}
                    scroll={{ x: 900 }}
                    locale={{ emptyText: "No admit cards found." }}
                    pagination={{
                        current: page,
                        pageSize,
                        total: filteredCount,
                        showSizeChanger: true,
                        pageSizeOptions: ["10", "20", "50"],
                        showTotal: (count) => `${count} students`,
                    }}
                    onChange={(pagination) => {
                        setPage(pagination.current || 1);
                        setPageSize(pagination.pageSize || 10);
                    }}
                />
            </section>

            <Modal
                title="Edit admit card"
                open={editOpen}
                onCancel={() => {
                    if (savingEdit) return;
                    setEditOpen(false);
                    setEditingCard(null);
                }}
                onOk={() => editForm.submit()}
                confirmLoading={savingEdit}
                okText="Save changes"
                width={720}
                destroyOnClose
            >
                <Form form={editForm} layout="vertical" onFinish={saveCard}>
                    <div className={styles.editGrid}>
                        <Form.Item name="roll_no" label="Roll number" rules={[{ required: true, whitespace: true }]}>
                            <Input maxLength={80} />
                        </Form.Item>
                        <Form.Item name="class_roll" label="Class roll"><Input maxLength={80} /></Form.Item>
                        <Form.Item name="student_name" label="Student name" rules={[{ required: true, whitespace: true }]}>
                            <Input maxLength={180} />
                        </Form.Item>
                        <Form.Item name="father_name" label="Father's name"><Input maxLength={180} /></Form.Item>
                        <Form.Item name="mother_name" label="Mother's name"><Input maxLength={180} /></Form.Item>
                        <Form.Item name="institute_name" label="Institute" rules={[{ required: true, whitespace: true }]}>
                            <Input maxLength={255} />
                        </Form.Item>
                        <Form.Item name="institute_eiin" label="Institute EIIN"><Input maxLength={32} /></Form.Item>
                        <Form.Item name="exam_date_time" label="Exam date and time"><Input maxLength={255} /></Form.Item>
                        <Form.Item name="exam_center" label="Exam center"><Input maxLength={255} /></Form.Item>
                    </div>
                </Form>
            </Modal>
        </main>
    );
}
