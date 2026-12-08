"use client";

import { useCallback, useEffect, useState } from "react";
import Cropper from "react-easy-crop";
import Image from "next/image";
import { Button, Form, Input, InputNumber, Modal, Popconfirm, Select, Space, Table, Tag } from "antd";
import getBannerCropBlob from "@/app/component/CropedImage/getBannerCropBlob";
import styles from "./banner.module.css";

const MAX_SOURCE_SIZE = 15 * 1024 * 1024;
const ACCEPTED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

export default function AdminBanner() {
    const [form] = Form.useForm();
    const [bannerData, setBannerData] = useState([]);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [busyId, setBusyId] = useState(null);
    const [open, setOpen] = useState(false);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const [imageSource, setImageSource] = useState("");
    const [croppedImage, setCroppedImage] = useState(null);
    const [croppedPreview, setCroppedPreview] = useState("");
    const [crop, setCrop] = useState({ x: 0, y: 0 });
    const [zoom, setZoom] = useState(1);
    const [croppedAreaPixels, setCroppedAreaPixels] = useState(null);
    const [galleryEvents, setGalleryEvents] = useState([]);
    const [editingBanner, setEditingBanner] = useState(null);

    useEffect(() => {
        if (!croppedPreview) return undefined;
        return () => URL.revokeObjectURL(croppedPreview);
    }, [croppedPreview]);

    const loadBanners = useCallback(async () => {
        setError("");
        try {
            const response = await fetch("/api/banner?admin=1", { cache: "no-store" });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to load banners");
            setBannerData(Array.isArray(data.banners) ? data.banners : []);
        } catch (loadError) {
            setError(loadError.message);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadBanners();
    }, [loadBanners]);

    useEffect(() => {
        fetch("/api/gallery", { cache: "no-store" })
            .then((response) => response.ok ? response.json() : { events: [] })
            .then((data) => setGalleryEvents(Array.isArray(data.events) ? data.events : []))
            .catch(() => setGalleryEvents([]));
    }, []);

    function clearImageSelection() {
        setImageSource("");
        setCroppedImage(null);
        setCroppedPreview("");
        setCrop({ x: 0, y: 0 });
        setZoom(1);
        setCroppedAreaPixels(null);
    }

    function openAddModal() {
        form.resetFields();
        form.setFieldsValue({ seq_id: bannerData.length + 1 });
        setEditingBanner(null);
        clearImageSelection();
        setError("");
        setSuccess("");
        setOpen(true);
    }

    function openEditModal(banner) {
        form.resetFields();
        form.setFieldsValue({
            title: banner.title,
            sub_title: banner.sub_title || "",
            link: banner.link || "",
            excerpt: banner.excerpt || "",
            content: banner.content || "",
            event_date: banner.event_date ? String(banner.event_date).slice(0, 10) : "",
            location: banner.location || "",
            gallery_event_id: banner.gallery_event_id ? String(banner.gallery_event_id) : undefined,
            seq_id: banner.seq_id,
        });
        setEditingBanner(banner);
        clearImageSelection();
        setCroppedPreview(banner.image_path);
        setError("");
        setSuccess("");
        setOpen(true);
    }

    function handleImageSelection(event) {
        const file = event.target.files?.[0];
        event.target.value = "";
        if (!file) return;

        if (!ACCEPTED_IMAGE_TYPES.includes(file.type)) {
            setError("Choose a JPG, PNG, or WebP image.");
            return;
        }
        if (file.size > MAX_SOURCE_SIZE) {
            setError("The original image must be smaller than 15 MB.");
            return;
        }

        const reader = new FileReader();
        reader.onload = () => {
            if (typeof reader.result !== "string") {
                setError("Unable to read the selected image.");
                return;
            }
            setError("");
            setImageSource(reader.result);
            setCroppedImage(null);
            setCroppedPreview("");
        };
        reader.onerror = () => setError("Unable to read the selected image.");
        reader.readAsDataURL(file);
    }

    async function applyCrop() {
        if (!imageSource || !croppedAreaPixels) {
            setError("Select an image and adjust the crop before continuing.");
            return;
        }

        try {
            const blob = await getBannerCropBlob(imageSource, croppedAreaPixels);
            const file = new File([blob], "banner-1920x1080.jpg", { type: "image/jpeg" });
            setCroppedImage(file);
            setCroppedPreview(URL.createObjectURL(blob));
            setImageSource("");
            setSuccess("Image is ready at 1920 × 1080 (16:9).");
            setError("");
        } catch (cropError) {
            console.error("Unable to crop banner image:", cropError);
            setError("Unable to crop the selected image. Please try another image.");
        }
    }

    async function handleSave(values) {
        if (!editingBanner && !croppedImage) {
            setError("Choose and crop a banner image before saving.");
            return;
        }

        setSaving(true);
        setError("");
        setSuccess("");
        try {
            const formData = new FormData();
            formData.append("title", values.title.trim());
            formData.append("sub_title", (values.sub_title || "").trim());
            formData.append("link", (values.link || "").trim());
            formData.append("excerpt", (values.excerpt || "").trim());
            formData.append("content", (values.content || "").trim());
            formData.append("event_date", values.event_date || "");
            formData.append("location", (values.location || "").trim());
            formData.append("gallery_event_id", values.gallery_event_id ? String(values.gallery_event_id) : "");
            formData.append("seq_id", String(values.seq_id));
            if (croppedImage) formData.append("image", croppedImage);

            const response = await fetch("/api/banner", {
                method: editingBanner ? "PUT" : "POST",
                body: editingBanner
                    ? (() => {
                        formData.append("action", "edit");
                        formData.append("id", String(editingBanner.id));
                        return formData;
                    })()
                    : formData,
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to save banner");

            setSuccess(editingBanner
                ? (data.cleanupWarning
                    ? "Banner updated, but the previous image could not be removed."
                    : "Banner updated.")
                : "Banner uploaded and activated.");
            setOpen(false);
            setEditingBanner(null);
            form.resetFields();
            clearImageSelection();
            await loadBanners();
        } catch (saveError) {
            setError(saveError.message);
        } finally {
            setSaving(false);
        }
    }

    async function toggleActive(banner) {
        setBusyId(banner.id);
        setError("");
        setSuccess("");
        try {
            const response = await fetch("/api/banner", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id: banner.id, is_active: !banner.is_active }),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to update banner");

            setSuccess(banner.is_active ? "Banner deactivated." : "Banner activated.");
            await loadBanners();
        } catch (updateError) {
            setError(updateError.message);
        } finally {
            setBusyId(null);
        }
    }

    async function deleteBanner(banner) {
        setBusyId(banner.id);
        setError("");
        setSuccess("");
        try {
            const response = await fetch("/api/banner", {
                method: "DELETE",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ id: banner.id }),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to delete banner");

            setSuccess("Banner deleted.");
            await loadBanners();
        } catch (deleteError) {
            setError(deleteError.message);
        } finally {
            setBusyId(null);
        }
    }

    const columns = [
        {
            title: "Order",
            dataIndex: "seq_id",
            key: "seq_id",
            width: 76,
        },
        {
            title: "Preview",
            dataIndex: "image_path",
            key: "image_path",
            width: 150,
            render: (imagePath, banner) => (
                <Image className={styles.tablePreview} src={imagePath} alt={banner.title} width={160} height={90} />
            ),
        },
        {
            title: "Banner",
            dataIndex: "title",
            key: "title",
            render: (title, banner) => (
                <div className={styles.bannerInfo}>
                    <strong>{title}</strong>
                    {banner.sub_title && <span>{banner.sub_title}</span>}
                </div>
            ),
        },
        {
            title: "Status",
            dataIndex: "is_active",
            key: "is_active",
            width: 112,
            render: (isActive) => (
                <Tag color={isActive ? "green" : "default"}>{isActive ? "Active" : "Inactive"}</Tag>
            ),
        },
        {
            title: "Actions",
            key: "actions",
            width: 205,
            render: (_, banner) => (
                <Space wrap>
                    <Button
                        size="small"
                        disabled={busyId === banner.id}
                        onClick={() => openEditModal(banner)}
                    >
                        Edit
                    </Button>
                    <Button
                        size="small"
                        disabled={busyId === banner.id}
                        onClick={() => toggleActive(banner)}
                    >
                        {banner.is_active ? "Deactivate" : "Activate"}
                    </Button>
                    <Popconfirm
                        title="Delete this banner?"
                        description="This will also remove its uploaded image."
                        onConfirm={() => deleteBanner(banner)}
                        okText="Delete"
                        cancelText="Cancel"
                    >
                        <Button danger size="small" disabled={busyId === banner.id}>Delete</Button>
                    </Popconfirm>
                </Space>
            ),
        },
    ];

    return (
        <main className={styles.page}>
            <header className={styles.header}>
                <div>
                    <p className={styles.eyebrow}>Homepage content</p>
                    <h1>Banner management</h1>
                    <p>Upload, crop, and control which banners appear on the homepage.</p>
                </div>
                <Button type="primary" size="large" onClick={openAddModal}>Add banner</Button>
            </header>

            {!open && error && <p className={styles.error} role="alert">{error}</p>}
            {!open && success && <p className={styles.success} role="status">{success}</p>}

            <section className={styles.tableCard} aria-label="Homepage banners">
                <div className={styles.tableHeading}>
                    <h2>All banners</h2>
                    <span>{bannerData.filter((banner) => banner.is_active).length} active</span>
                </div>
                <Table
                    rowKey="id"
                    columns={columns}
                    dataSource={bannerData}
                    loading={loading}
                    pagination={{ pageSize: 6, hideOnSinglePage: true }}
                    scroll={{ x: 720 }}
                />
            </section>

            <Modal
                title={editingBanner ? "Edit homepage banner" : "Add homepage banner"}
                open={open}
                onCancel={() => {
                    if (saving) return;
                    setOpen(false);
                    clearImageSelection();
                }}
                footer={null}
                width={760}
                destroyOnClose
            >
                {error && <p className={styles.error} role="alert">{error}</p>}
                {success && <p className={styles.success} role="status">{success}</p>}
                <p className={styles.cropHint}>
                    Banner images use a 16:9 ratio and are saved at exactly 1920 × 1080 pixels.
                </p>
                <Form
                    form={form}
                    layout="vertical"
                    onFinish={handleSave}
                    initialValues={{ seq_id: bannerData.length + 1 }}
                >
                    <div className={styles.formGrid}>
                        <Form.Item
                            name="title"
                            label="Title"
                            rules={[{ required: true, whitespace: true, message: "Enter a banner title." }]}
                        >
                            <Input maxLength={180} placeholder="Banner headline" />
                        </Form.Item>
                        <Form.Item name="sub_title" label="Subtitle (optional)">
                            <Input maxLength={255} placeholder="Short supporting text" />
                        </Form.Item>
                    </div>
                    <div className={styles.formGrid}>
                        <Form.Item
                            name="seq_id"
                            label="Display order"
                            rules={[{ required: true, message: "Choose a display order." }]}
                        >
                            <InputNumber min={1} max={9999} precision={0} className={styles.orderInput} />
                        </Form.Item>
                        <Form.Item name="link" label="Button link (optional)">
                            <Input maxLength={500} placeholder="/our-members or https://example.com" />
                        </Form.Item>
                    </div>
                    <div className={styles.formGrid}>
                        <Form.Item name="excerpt" label="Short summary">
                            <Input.TextArea maxLength={500} rows={3} placeholder="A short introduction for the story page" />
                        </Form.Item>
                        <Form.Item name="location" label="Event location">
                            <Input maxLength={255} placeholder="Venue or location" />
                        </Form.Item>
                    </div>
                    <div className={styles.formGrid}>
                        <Form.Item name="event_date" label="Event date">
                            <Input type="date" />
                        </Form.Item>
                        <Form.Item name="gallery_event_id" label="Linked photo album">
                            <Select
                                allowClear
                                placeholder="No gallery album"
                                options={galleryEvents.map((event) => ({
                                    value: String(event.id),
                                    label: `${event.title}${event.event_date ? ` · ${event.event_date}` : ""}`,
                                }))}
                            />
                        </Form.Item>
                    </div>
                    <Form.Item name="content" label="Full story / event details">
                        <Input.TextArea rows={7} placeholder="Write the complete event or announcement here. Separate paragraphs with blank lines." />
                    </Form.Item>

                    <div className={styles.uploadField}>
                        <label htmlFor="banner-image">Banner image</label>
                        <input
                            id="banner-image"
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            onChange={handleImageSelection}
                        />
                        <small>JPG, PNG, or WebP · Original image up to 15 MB · Crop to 16:9</small>
                    </div>

                    {imageSource && (
                        <div className={styles.cropTools}>
                            <div className={styles.cropArea}>
                                <Cropper
                                    image={imageSource}
                                    crop={crop}
                                    zoom={zoom}
                                    aspect={16 / 9}
                                    onCropChange={setCrop}
                                    onZoomChange={setZoom}
                                    onCropComplete={(_, areaPixels) => setCroppedAreaPixels(areaPixels)}
                                />
                            </div>
                            <label className={styles.zoomControl}>
                                Zoom
                                <input
                                    type="range"
                                    min="1"
                                    max="3"
                                    step="0.05"
                                    value={zoom}
                                    onChange={(event) => setZoom(Number(event.target.value))}
                                />
                                <span>{zoom.toFixed(2)}×</span>
                            </label>
                            <Button onClick={applyCrop}>Apply 16:9 crop</Button>
                        </div>
                    )}

                    {croppedPreview && (
                        <div className={styles.previewWrap}>
                            <img src={croppedPreview} alt="Cropped 1920 by 1080 banner preview" />
                            <span>1920 × 1080 · Ready to upload</span>
                        </div>
                    )}

                    <div className={styles.formActions}>
                        <Button onClick={() => {
                            setOpen(false);
                            clearImageSelection();
                        }} disabled={saving}>
                            Cancel
                        </Button>
                        <Button type="primary" htmlType="submit" loading={saving}>
                            {editingBanner ? "Save changes" : "Upload and activate"}
                        </Button>
                    </div>
                </Form>
            </Modal>
        </main>
    );
}
