"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Image from "next/image";
import styles from "./members.module.css";

const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_IMAGE_SIZE = 8 * 1024 * 1024;

export default function AdminMembers() {
    const [categories, setCategories] = useState([]);
    const [categoryName, setCategoryName] = useState("");
    const [categoryOrder, setCategoryOrder] = useState(4);
    const [memberName, setMemberName] = useState("");
    const [memberRole, setMemberRole] = useState("");
    const [profileStatus, setProfileStatus] = useState("Active Member");
    const [leadershipTeam, setLeadershipTeam] = useState("");
    const [memberSince, setMemberSince] = useState("");
    const [profession, setProfession] = useState("");
    const [organization, setOrganization] = useState("");
    const [education, setEducation] = useState("");
    const [location, setLocation] = useState("");
    const [aboutMe, setAboutMe] = useState("");
    const [career, setCareer] = useState("");
    const [journey, setJourney] = useState("");
    const [clubContributions, setClubContributions] = useState("");
    const [memberMessage, setMemberMessage] = useState("");
    const [memberCategory, setMemberCategory] = useState("");
    const [memberOrder, setMemberOrder] = useState(1);
    const [editingMember, setEditingMember] = useState(null);
    const [image, setImage] = useState(null);
    const [directUpload, setDirectUpload] = useState(false);
    const [loading, setLoading] = useState(true);
    const [saving, setSaving] = useState(false);
    const [busyId, setBusyId] = useState(null);
    const [editingOrder, setEditingOrder] = useState(null);
    const [error, setError] = useState("");
    const [success, setSuccess] = useState("");
    const imageInputRef = useRef(null);

    const loadCategories = useCallback(async () => {
        setError("");
        try {
            const response = await fetch("/api/members?admin=1", { cache: "no-store" });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to load members");
            const nextCategories = Array.isArray(data.categories) ? data.categories : [];
            setCategories(nextCategories);
            setDirectUpload(data.directUpload === true);
            setMemberCategory((current) => {
                const currentCategory = nextCategories.find(
                    (category) => category.is_active && String(category.id) === current
                );
                return currentCategory
                    ? current
                    : String(nextCategories.find((category) => category.is_active)?.id || "");
            });
        } catch (loadError) {
            setError(loadError.message);
        } finally {
            setLoading(false);
        }
    }, []);

    useEffect(() => {
        loadCategories();
    }, [loadCategories]);

    async function addCategory(event) {
        event.preventDefault();
        setSaving(true);
        setError("");
        setSuccess("");
        try {
            const response = await fetch("/api/members", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                    type: "category",
                    name: categoryName,
                    sort_order: Number(categoryOrder),
                }),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to add category");

            setCategoryName("");
            setCategoryOrder(categories.length + 1);
            setSuccess("Member category added.");
            await loadCategories();
        } catch (saveError) {
            setError(saveError.message);
        } finally {
            setSaving(false);
        }
    }

    async function uploadMemberPhoto(file) {
        const signatureResponse = await fetch("/api/members/upload-signature", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ file_type: file.type, file_size: file.size }),
        });
        const signatureData = await signatureResponse.json();
        if (!signatureResponse.ok) {
            throw new Error(signatureData.error || "Unable to prepare member photo upload");
        }

        const cloudinaryForm = new FormData();
        cloudinaryForm.append("file", file);
        cloudinaryForm.append("api_key", signatureData.apiKey);
        cloudinaryForm.append("folder", signatureData.folder);
        cloudinaryForm.append("public_id", signatureData.publicId);
        cloudinaryForm.append("timestamp", String(signatureData.timestamp));
        cloudinaryForm.append("signature", signatureData.signature);

        const uploadResponse = await fetch(
            `https://api.cloudinary.com/v1_1/${signatureData.cloudName}/image/upload`,
            { method: "POST", body: cloudinaryForm }
        );
        const uploadedImage = await uploadResponse.json();
        if (!uploadResponse.ok || !uploadedImage.secure_url || !uploadedImage.public_id) {
            throw new Error(uploadedImage.error?.message || "Member photo upload failed");
        }
        return { image_path: uploadedImage.secure_url, public_id: uploadedImage.public_id };
    }

    async function addMember(event) {
        event.preventDefault();
        if (!image) {
            setError("Choose a member photo to upload.");
            return;
        }

        setSaving(true);
        setError("");
        setSuccess("");
        try {
            let response;
            let data;
            if (directUpload) {
                const uploadedImage = await uploadMemberPhoto(image);

                response = await fetch("/api/members", {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        type: "member",
                        category_id: Number(memberCategory),
                        name: memberName,
                        role: memberRole,
                        sort_order: Number(memberOrder),
                        image_path: uploadedImage.secure_url,
                        public_id: uploadedImage.public_id,
                        profile_status: profileStatus,
                        leadership_team: leadershipTeam,
                        member_since: memberSince,
                        profession,
                        organization,
                        education,
                        location,
                        about_me: aboutMe,
                        career,
                        journey,
                        club_contributions: clubContributions,
                        member_message: memberMessage,
                    }),
                });
                data = await response.json();
            } else {
                const formData = new FormData();
                formData.append("category_id", memberCategory);
                formData.append("name", memberName);
                formData.append("role", memberRole);
                formData.append("sort_order", String(memberOrder));
                formData.append("profile_status", profileStatus);
                formData.append("leadership_team", leadershipTeam);
                formData.append("member_since", memberSince);
                formData.append("profession", profession);
                formData.append("organization", organization);
                formData.append("education", education);
                formData.append("location", location);
                formData.append("about_me", aboutMe);
                formData.append("career", career);
                formData.append("journey", journey);
                formData.append("club_contributions", clubContributions);
                formData.append("member_message", memberMessage);
                formData.append("image", image);

                response = await fetch("/api/members", { method: "POST", body: formData });
                data = await response.json();
            }
            if (!response.ok) throw new Error(data.error || "Unable to add member");

            setMemberName("");
            setMemberRole("");
            setMemberOrder(1);
            setProfileStatus("Active Member");
            setLeadershipTeam("");
            setMemberSince("");
            setProfession("");
            setOrganization("");
            setEducation("");
            setLocation("");
            setAboutMe("");
            setCareer("");
            setJourney("");
            setClubContributions("");
            setMemberMessage("");
            setImage(null);
            if (imageInputRef.current) imageInputRef.current.value = "";
            setSuccess("Member added and activated.");
            await loadCategories();
        } catch (saveError) {
            setError(saveError.message);
        } finally {
            setSaving(false);
        }
    }

    function handleImageChange(event) {
        const selectedImage = event.target.files?.[0] || null;
        if (!selectedImage) return;
        if (!IMAGE_TYPES.includes(selectedImage.type)) {
            setImage(null);
            setError("Choose a JPG, PNG, or WebP photo.");
            event.target.value = "";
            return;
        }
        if (selectedImage.size > MAX_IMAGE_SIZE) {
            setImage(null);
            setError("Member photos must be 8 MB or smaller.");
            event.target.value = "";
            return;
        }
        setImage(selectedImage);
        setError("");
    }

    function startMemberEdit(member) {
        setEditingMember({
            id: member.id,
            category_id: String(member.category_id),
            name: member.name,
            role: member.role || "",
            photo: null,
            profile_status: member.profile_status || "Active Member",
            leadership_team: member.leadership_team || "",
            member_since: member.member_since || "",
            profession: member.profession || "",
            organization: member.organization || "",
            education: member.education || "",
            location: member.location || "",
            about_me: member.about_me || "",
            career: member.career || "",
            journey: member.journey || "",
            club_contributions: member.club_contributions || "",
            member_message: member.member_message || "",
        });
        setEditingOrder(null);
        setError("");
        setSuccess("");
    }

    function handleEditedPhotoChange(event) {
        const selectedImage = event.target.files?.[0] || null;
        event.target.value = "";
        if (!selectedImage) return;
        if (!IMAGE_TYPES.includes(selectedImage.type)) {
            setEditingMember((current) => ({ ...current, photo: null }));
            setError("Choose a JPG, PNG, or WebP photo.");
            return;
        }
        if (selectedImage.size > MAX_IMAGE_SIZE) {
            setEditingMember((current) => ({ ...current, photo: null }));
            setError("Member photos must be 8 MB or smaller.");
            return;
        }
        setEditingMember((current) => ({ ...current, photo: selectedImage }));
        setError("");
    }

    async function saveMemberProfile(event) {
        event.preventDefault();
        if (!editingMember) return;

        setBusyId(`member-${editingMember.id}`);
        setError("");
        setSuccess("");
        try {
            let response;
            let data;
            if (directUpload) {
                const uploadedImage = editingMember.photo
                    ? await uploadMemberPhoto(editingMember.photo)
                    : {};
                response = await fetch("/api/members", {
                    method: "PUT",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                        action: "edit",
                        type: "member",
                        id: editingMember.id,
                        category_id: Number(editingMember.category_id),
                        name: editingMember.name,
                        role: editingMember.role,
                        profile_status: editingMember.profile_status,
                        leadership_team: editingMember.leadership_team,
                        member_since: editingMember.member_since,
                        profession: editingMember.profession,
                        organization: editingMember.organization,
                        education: editingMember.education,
                        location: editingMember.location,
                        about_me: editingMember.about_me,
                        career: editingMember.career,
                        journey: editingMember.journey,
                        club_contributions: editingMember.club_contributions,
                        member_message: editingMember.member_message,
                        ...uploadedImage,
                    }),
                });
            } else {
                const formData = new FormData();
                formData.append("action", "edit");
                formData.append("id", String(editingMember.id));
                formData.append("category_id", editingMember.category_id);
                formData.append("name", editingMember.name);
                formData.append("role", editingMember.role);
                formData.append("profile_status", editingMember.profile_status);
                formData.append("leadership_team", editingMember.leadership_team);
                formData.append("member_since", editingMember.member_since);
                formData.append("profession", editingMember.profession);
                formData.append("organization", editingMember.organization);
                formData.append("education", editingMember.education);
                formData.append("location", editingMember.location);
                formData.append("about_me", editingMember.about_me);
                formData.append("career", editingMember.career);
                formData.append("journey", editingMember.journey);
                formData.append("club_contributions", editingMember.club_contributions);
                formData.append("member_message", editingMember.member_message);
                if (editingMember.photo) formData.append("image", editingMember.photo);
                response = await fetch("/api/members", { method: "PUT", body: formData });
            }
            data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to update member profile");

            setEditingMember(null);
            setSuccess(data.cleanupWarning
                ? "Member profile updated, but the previous photo could not be removed."
                : "Member profile updated.");
            await loadCategories();
        } catch (updateError) {
            setError(updateError.message);
        } finally {
            setBusyId(null);
        }
    }

    async function updateStatus(type, record) {
        setBusyId(`${type}-${record.id}`);
        setError("");
        setSuccess("");
        try {
            const response = await fetch("/api/members", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ type, id: record.id, is_active: !record.is_active }),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to update status");
            setSuccess(`${type === "category" ? "Category" : "Member"} ${record.is_active ? "deactivated" : "activated"}.`);
            await loadCategories();
        } catch (updateError) {
            setError(updateError.message);
        } finally {
            setBusyId(null);
        }
    }

    function startOrderEdit(type, record) {
        setEditingOrder({ type, id: record.id, value: String(record.sort_order) });
        setError("");
        setSuccess("");
    }

    async function saveOrder(type, record) {
        const orderInput = editingOrder?.value;
        const order = Number(orderInput);
        if (
            !String(orderInput || "").trim()
            || !Number.isSafeInteger(order)
            || order < 0
            || order > 9999
        ) {
            setError("Display order must be a whole number between 0 and 9999.");
            return;
        }

        setBusyId(`${type}-${record.id}`);
        setError("");
        setSuccess("");
        try {
            const response = await fetch("/api/members", {
                method: "PUT",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ type, id: record.id, sort_order: order }),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || "Unable to update display order");
            setEditingOrder(null);
            setSuccess(`${type === "category" ? "Category" : "Member"} order updated.`);
            await loadCategories();
        } catch (updateError) {
            setError(updateError.message);
        } finally {
            setBusyId(null);
        }
    }

    async function deleteRecord(type, record) {
        const label = type === "category" ? `category "${record.name}"` : `member "${record.name}"`;
        if (!window.confirm(`Delete ${label}? This cannot be undone.`)) return;

        setBusyId(`${type}-${record.id}`);
        setError("");
        setSuccess("");
        try {
            const response = await fetch("/api/members", {
                method: "DELETE",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ type, id: record.id }),
            });
            const data = await response.json();
            if (!response.ok) throw new Error(data.error || `Unable to delete ${type}`);
            setSuccess(`${type === "category" ? "Category" : "Member"} deleted.`);
            await loadCategories();
        } catch (deleteError) {
            setError(deleteError.message);
        } finally {
            setBusyId(null);
        }
    }

    const activeCategories = categories.filter((category) => category.is_active);

    return (
        <main className={styles.page}>
            <header className={styles.header}>
                <p className={styles.eyebrow}>Website content</p>
                <h1>Member directory</h1>
                <p>Add categories and member profiles. Active profiles appear on the public members page; the first three active categories are featured on the homepage.</p>
            </header>

            {error && <p className={styles.error} role="alert">{error}</p>}
            {success && <p className={styles.success} role="status">{success}</p>}

            <div className={styles.forms}>
                <form className={styles.form} onSubmit={addCategory}>
                    <div>
                        <h2>Add a category</h2>
                        <p>Create a new group such as “Volunteers” or “Youth Members”.</p>
                    </div>
                    <label>
                        Category name
                        <input
                            type="text"
                            value={categoryName}
                            onChange={(event) => setCategoryName(event.target.value)}
                            maxLength={120}
                            required
                        />
                    </label>
                    <label>
                        Display order
                        <input
                            type="number"
                            min="0"
                            max="9999"
                            value={categoryOrder}
                            onChange={(event) => setCategoryOrder(event.target.value)}
                            required
                        />
                    </label>
                    <button className={styles.primaryButton} type="submit" disabled={saving}>
                        Add category
                    </button>
                </form>

                <form className={styles.form} onSubmit={addMember}>
                    <div>
                        <h2>Add a member</h2>
                        <p>Upload a clear profile photo (JPG, PNG, or WebP; up to 8 MB).</p>
                    </div>
                    <label>
                        Category
                        <select
                            value={memberCategory}
                            onChange={(event) => setMemberCategory(event.target.value)}
                            required
                            disabled={activeCategories.length === 0}
                        >
                            {activeCategories.length === 0 ? (
                                <option value="">Add or activate a category first</option>
                            ) : activeCategories.map((category) => (
                                <option value={category.id} key={category.id}>{category.name}</option>
                            ))}
                        </select>
                    </label>
                    <div className={styles.fields}>
                        <label>
                            Member name
                            <input
                                type="text"
                                value={memberName}
                                onChange={(event) => setMemberName(event.target.value)}
                                maxLength={150}
                                required
                            />
                        </label>
                        <label>
                            Role / designation
                            <input
                                type="text"
                                value={memberRole}
                                onChange={(event) => setMemberRole(event.target.value)}
                                maxLength={120}
                                placeholder="Optional"
                            />
                        </label>
                    </div>
                    <div className={styles.fields}>
                        <label>
                            Profile status
                            <input value={profileStatus} onChange={(event) => setProfileStatus(event.target.value)} maxLength={80} />
                        </label>
                        <label>
                            Leadership team / title
                            <input value={leadershipTeam} onChange={(event) => setLeadershipTeam(event.target.value)} maxLength={150} />
                        </label>
                    </div>
                    <div className={styles.fields}>
                        <label>
                            Member since
                            <input value={memberSince} onChange={(event) => setMemberSince(event.target.value)} maxLength={80} placeholder="2018" />
                        </label>
                        <label>
                            Work designation
                            <input value={profession} onChange={(event) => setProfession(event.target.value)} maxLength={150} />
                        </label>
                    </div>
                    <div className={styles.fields}>
                        <label>
                            Company
                            <input value={organization} onChange={(event) => setOrganization(event.target.value)} maxLength={150} />
                        </label>
                        <label>
                            Education
                            <input value={education} onChange={(event) => setEducation(event.target.value)} maxLength={150} />
                        </label>
                    </div>
                    <label>
                        Location
                        <input value={location} onChange={(event) => setLocation(event.target.value)} maxLength={150} />
                    </label>
                    <label>
                        About me
                        <textarea value={aboutMe} onChange={(event) => setAboutMe(event.target.value)} rows={4} />
                    </label>
                    <label>
                        Career &amp; business (one item per line)
                        <textarea value={career} onChange={(event) => setCareer(event.target.value)} rows={4} />
                    </label>
                    <label>
                        My journey
                        <textarea value={journey} onChange={(event) => setJourney(event.target.value)} rows={4} />
                    </label>
                    <label>
                        Club contributions (one item per line)
                        <textarea value={clubContributions} onChange={(event) => setClubContributions(event.target.value)} rows={4} />
                    </label>
                    <label>
                        Message to members
                        <textarea value={memberMessage} onChange={(event) => setMemberMessage(event.target.value)} rows={3} />
                    </label>
                    <div className={styles.fields}>
                        <label>
                            Display order
                            <input
                                type="number"
                                min="0"
                                max="9999"
                                value={memberOrder}
                                onChange={(event) => setMemberOrder(event.target.value)}
                                required
                            />
                        </label>
                        <label>
                            Profile photo
                            <input
                                ref={imageInputRef}
                                type="file"
                                accept="image/jpeg,image/png,image/webp"
                                onChange={handleImageChange}
                                required
                            />
                        </label>
                    </div>
                    {image && <p className={styles.fileName}>Selected: {image.name}</p>}
                    <button className={styles.primaryButton} type="submit" disabled={saving || activeCategories.length === 0}>
                        {saving ? "Saving..." : "Add and activate member"}
                    </button>
                </form>
            </div>

            <section className={styles.directory}>
                <div className={styles.sectionHeading}>
                    <div>
                        <h2>Categories and members</h2>
                        <p>Edit order numbers to change the display sequence, and use activation to control visibility.</p>
                    </div>
                    <span>{activeCategories.length} active categories</span>
                </div>

                {loading ? (
                    <p className={styles.message}>Loading member directory...</p>
                ) : categories.length === 0 ? (
                    <p className={styles.message}>No categories found. Add one above to get started.</p>
                ) : (
                    <div className={styles.categoryList}>
                        {categories.map((category) => (
                            <article className={styles.category} key={category.id}>
                                <header className={styles.categoryHeader}>
                                    <div>
                                        <div className={styles.categoryTitle}>
                                            <h3>{category.name}</h3>
                                            <span className={category.is_active ? styles.active : styles.inactive}>
                                                {category.is_active ? "Active" : "Inactive"}
                                            </span>
                                        </div>
                                        <p>Order {category.sort_order} · {category.members.length} members</p>
                                    </div>
                                    <div className={styles.actions}>
                                        {editingOrder?.type === "category" && editingOrder.id === category.id ? (
                                            <div className={styles.orderEditor}>
                                                <label className={styles.visuallyHidden} htmlFor={`category-order-${category.id}`}>
                                                    Category display order
                                                </label>
                                                <input
                                                    id={`category-order-${category.id}`}
                                                    type="number"
                                                    min="0"
                                                    max="9999"
                                                    value={editingOrder.value}
                                                    onChange={(event) => setEditingOrder({ ...editingOrder, value: event.target.value })}
                                                />
                                                <button
                                                    type="button"
                                                    onClick={() => saveOrder("category", category)}
                                                    disabled={busyId === `category-${category.id}`}
                                                >
                                                    Save
                                                </button>
                                                <button type="button" onClick={() => setEditingOrder(null)}>Cancel</button>
                                            </div>
                                        ) : (
                                            <button type="button" onClick={() => startOrderEdit("category", category)}>
                                                Edit order
                                            </button>
                                        )}
                                        <button
                                            type="button"
                                            onClick={() => updateStatus("category", category)}
                                            disabled={busyId === `category-${category.id}`}
                                        >
                                            {category.is_active ? "Deactivate" : "Activate"}
                                        </button>
                                        <button
                                            type="button"
                                            className={styles.deleteButton}
                                            onClick={() => deleteRecord("category", category)}
                                            disabled={busyId === `category-${category.id}`}
                                        >
                                            Delete category
                                        </button>
                                    </div>
                                </header>
                                {category.members.length > 0 ? (
                                    <div className={styles.memberList}>
                                        {category.members.map((member) => (
                                            <div className={styles.memberEntry} key={member.id}>
                                                <div className={styles.member}>
                                                    <div className={styles.memberPhoto}>
                                                        {member.image_path ? (
                                                            <Image src={member.image_path} alt="" width={84} height={84} />
                                                        ) : (
                                                            <span>{member.name.slice(0, 1).toUpperCase()}</span>
                                                        )}
                                                    </div>
                                                    <div className={styles.memberDetails}>
                                                        <strong>{member.name}</strong>
                                                        <span>{member.role || "Member"} · Order {member.sort_order}</span>
                                                    </div>
                                                    <span className={member.is_active ? styles.active : styles.inactive}>
                                                        {member.is_active ? "Active" : "Inactive"}
                                                    </span>
                                                    <div className={styles.actions}>
                                                        <button type="button" onClick={() => startMemberEdit(member)}>
                                                            Edit profile
                                                        </button>
                                                        {editingOrder?.type === "member" && editingOrder.id === member.id ? (
                                                            <div className={styles.orderEditor}>
                                                                <label className={styles.visuallyHidden} htmlFor={`member-order-${member.id}`}>
                                                                    Member display order
                                                                </label>
                                                                <input
                                                                    id={`member-order-${member.id}`}
                                                                    type="number"
                                                                    min="0"
                                                                    max="9999"
                                                                    value={editingOrder.value}
                                                                    onChange={(event) => setEditingOrder({ ...editingOrder, value: event.target.value })}
                                                                />
                                                                <button
                                                                    type="button"
                                                                    onClick={() => saveOrder("member", member)}
                                                                    disabled={busyId === `member-${member.id}`}
                                                                >
                                                                    Save
                                                                </button>
                                                                <button type="button" onClick={() => setEditingOrder(null)}>Cancel</button>
                                                            </div>
                                                        ) : (
                                                            <button type="button" onClick={() => startOrderEdit("member", member)}>
                                                                Edit order
                                                            </button>
                                                        )}
                                                        <button
                                                            type="button"
                                                            onClick={() => updateStatus("member", member)}
                                                            disabled={busyId === `member-${member.id}`}
                                                        >
                                                            {member.is_active ? "Deactivate" : "Activate"}
                                                        </button>
                                                        <button
                                                            type="button"
                                                            className={styles.deleteButton}
                                                            onClick={() => deleteRecord("member", member)}
                                                            disabled={busyId === `member-${member.id}`}
                                                        >
                                                            Delete
                                                        </button>
                                                    </div>
                                                </div>
                                                {editingMember?.id === member.id && (
                                                    <form className={styles.memberEdit} onSubmit={saveMemberProfile}>
                                                        <div className={styles.fields}>
                                                            <label>
                                                                Category
                                                                <select
                                                                    value={editingMember.category_id}
                                                                    onChange={(event) => setEditingMember({ ...editingMember, category_id: event.target.value })}
                                                                    required
                                                                >
                                                                    {categories.map((category) => (
                                                                        <option key={category.id} value={String(category.id)}>
                                                                            {category.name}{category.is_active ? "" : " (Inactive)"}
                                                                        </option>
                                                                    ))}
                                                                </select>
                                                            </label>
                                                            <label>
                                                                Member name
                                                                <input
                                                                    value={editingMember.name}
                                                                    onChange={(event) => setEditingMember({ ...editingMember, name: event.target.value })}
                                                                    maxLength={150}
                                                                    required
                                                                />
                                                            </label>
                                                            <label>
                                                                Designation
                                                                <input
                                                                    value={editingMember.role}
                                                                    onChange={(event) => setEditingMember({ ...editingMember, role: event.target.value })}
                                                                    maxLength={120}
                                                                />
                                                            </label>
                                                        </div>
                                                        <div className={styles.fields}>
                                                            <label>Profile status<input value={editingMember.profile_status} onChange={(event) => setEditingMember({ ...editingMember, profile_status: event.target.value })} /></label>
                                                            <label>Leadership team<input value={editingMember.leadership_team} onChange={(event) => setEditingMember({ ...editingMember, leadership_team: event.target.value })} /></label>
                                                        </div>
                                                        <div className={styles.fields}>
                                                            <label>Member since<input value={editingMember.member_since} onChange={(event) => setEditingMember({ ...editingMember, member_since: event.target.value })} /></label>
                                                            <label>Work designation<input value={editingMember.profession} onChange={(event) => setEditingMember({ ...editingMember, profession: event.target.value })} /></label>
                                                        </div>
                                                        <div className={styles.fields}>
                                                            <label>Company<input value={editingMember.organization} onChange={(event) => setEditingMember({ ...editingMember, organization: event.target.value })} /></label>
                                                            <label>Education<input value={editingMember.education} onChange={(event) => setEditingMember({ ...editingMember, education: event.target.value })} /></label>
                                                        </div>
                                                        <label>Location<input value={editingMember.location} onChange={(event) => setEditingMember({ ...editingMember, location: event.target.value })} /></label>
                                                        <label>About me<textarea value={editingMember.about_me} onChange={(event) => setEditingMember({ ...editingMember, about_me: event.target.value })} rows={3} /></label>
                                                        <label>Career &amp; business<textarea value={editingMember.career} onChange={(event) => setEditingMember({ ...editingMember, career: event.target.value })} rows={3} /></label>
                                                        <label>My journey<textarea value={editingMember.journey} onChange={(event) => setEditingMember({ ...editingMember, journey: event.target.value })} rows={3} /></label>
                                                        <label>Club contributions<textarea value={editingMember.club_contributions} onChange={(event) => setEditingMember({ ...editingMember, club_contributions: event.target.value })} rows={3} /></label>
                                                        <label>Message to members<textarea value={editingMember.member_message} onChange={(event) => setEditingMember({ ...editingMember, member_message: event.target.value })} rows={2} /></label>
                                                        <label>
                                                            Replace profile photo
                                                            <input
                                                                type="file"
                                                                accept="image/jpeg,image/png,image/webp"
                                                                onChange={handleEditedPhotoChange}
                                                            />
                                                            <small>Optional. Leave empty to keep the current photo; JPG, PNG, or WebP up to 8 MB.</small>
                                                        </label>
                                                        {editingMember.photo && (
                                                            <p className={styles.fileName}>Selected: {editingMember.photo.name}</p>
                                                        )}
                                                        <div className={styles.actions}>
                                                            <button
                                                                className={styles.primaryButton}
                                                                type="submit"
                                                                disabled={busyId === `member-${member.id}`}
                                                            >
                                                                {busyId === `member-${member.id}` ? "Saving..." : "Save profile"}
                                                            </button>
                                                            <button type="button" onClick={() => setEditingMember(null)}>Cancel</button>
                                                        </div>
                                                    </form>
                                                )}
                                            </div>
                                        ))}
                                    </div>
                                ) : (
                                    <p className={styles.emptyCategory}>No members in this category yet.</p>
                                )}
                            </article>
                        ))}
                    </div>
                )}
            </section>
        </main>
    );
}
