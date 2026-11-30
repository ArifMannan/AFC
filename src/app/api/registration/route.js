import fs from "fs/promises";
import { NextResponse } from "next/server";
import { executeQuery } from "@/lib/db";
import { createAuthUser, ensureAuthUsersTable } from "@/lib/authUsers";
import { deleteCloudinaryAsset, saveMediaBuffer } from "@/lib/imageStorage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_PHOTO_SIZE = 2 * 1024 * 1024;
const IMAGE_TYPES = new Map([
    ["image/jpeg", {
        extension: "jpg",
        isValid: (bytes) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
    }],
    ["image/png", {
        extension: "png",
        isValid: (bytes) => bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
    }],
    ["image/webp", {
        extension: "webp",
        isValid: (bytes) => bytes.subarray(0, 4).toString() === "RIFF" && bytes.subarray(8, 12).toString() === "WEBP",
    }],
]);

function failure(message, status) {
    return NextResponse.json({ error: message }, { status });
}

function textValue(value) {
    return typeof value === "string" ? value.trim() : "";
}

function validDate(value) {
    if (!value) return null;
    const date = new Date(value);
    if (Number.isNaN(date.getTime())) return undefined;
    return date.toISOString().slice(0, 10);
}

async function storePhoto(file) {
    if (!file || file.size === 0) return { stored: null };
    const fileType = IMAGE_TYPES.get(file.type);
    if (!fileType || file.size > MAX_PHOTO_SIZE) {
        return { error: "Profile photos must be JPG, PNG, or WebP and 2 MB or smaller" };
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    if (!fileType.isValid(buffer)) return { error: "The uploaded profile photo does not match its file type" };
    const stored = await saveMediaBuffer(buffer, {
        extension: fileType.extension,
        mimeType: file.type,
        localDirectory: "auth-users",
        cloudinaryFolder: process.env.CLOUDINARY_AUTH_USERS_FOLDER || "afc-auth-users",
    });
    return { stored };
}

async function removeUnattachedPhoto(stored) {
    if (stored?.publicId) {
        await deleteCloudinaryAsset(stored.publicId).catch((error) => {
            console.error("Unable to remove an unreferenced signup profile photo:", error);
        });
    } else if (stored?.filePath) {
        await fs.unlink(stored.filePath).catch((error) => {
            if (error.code !== "ENOENT") console.error("Unable to remove an unreferenced signup profile photo:", error);
        });
    }
}

export async function POST(request) {
    let storedPhoto;
    try {
        const formData = await request.formData();
        const name = textValue(formData.get("name"));
        const email = textValue(formData.get("email")).toLowerCase();
        const password = typeof formData.get("password") === "string" ? formData.get("password") : "";
        const category = textValue(formData.get("category"));
        const designation = textValue(formData.get("designation"));
        const occupation = textValue(formData.get("occupation"));
        const phone = textValue(formData.get("phone"));
        const bloodGroup = textValue(formData.get("blood_group"));
        const birthdate = validDate(formData.get("birthdate"));
        const presentAddress = textValue(formData.get("present_address"));
        const photo = formData.get("photo");

        if (!name || name.length > 150) return failure("Name is required and must be 150 characters or fewer", 400);
        if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return failure("Enter a valid email address", 400);
        }
        if (password.length < 8 || Buffer.byteLength(password, "utf8") > 72) {
            return failure("Password must be at least 8 characters and no more than 72 bytes", 400);
        }
        if (
            category.length > 80
            || designation.length > 120
            || occupation.length > 150
            || phone.length > 32
            || bloodGroup.length > 12
            || presentAddress.length > 500
        ) {
            return failure("One or more profile fields exceed the allowed length", 400);
        }
        if (phone && !/^\+?[0-9]{10,15}$/.test(phone)) {
            return failure("Enter a valid phone number", 400);
        }
        if (birthdate === undefined) return failure("Enter a valid birthdate", 400);
        if (photo && typeof photo.arrayBuffer === "function" && photo.size > MAX_PHOTO_SIZE) {
            return failure("Profile photos must be 2 MB or smaller", 400);
        }

        await ensureAuthUsersTable();
        const [existingUser] = await executeQuery(
            "SELECT id FROM site_auth_users WHERE email = ? LIMIT 1",
            [email]
        );
        if (existingUser) return failure("An account with this email already exists", 409);

        const photoResult = await storePhoto(photo);
        if (photoResult.error) return failure(photoResult.error, 400);
        storedPhoto = photoResult.stored;

        const id = await createAuthUser({
            name,
            email,
            password,
            role: "user",
            category,
            designation: designation || null,
            occupation: occupation || null,
            phone: phone || null,
            blood_group: bloodGroup || null,
            birthdate,
            present_address: presentAddress || null,
            photo_path: storedPhoto?.assetPath || null,
            cloudinary_public_id: storedPhoto?.publicId || null,
        });
        return NextResponse.json({ id, role: "user" }, { status: 201 });
    } catch (error) {
        await removeUnattachedPhoto(storedPhoto);
        if (error.code === "ER_DUP_ENTRY") {
            return failure("An account with this email already exists", 409);
        }
        console.error("Unable to register account:", error);
        return failure(error.status ? error.message : "Unable to complete registration", error.status || 500);
    }
}
