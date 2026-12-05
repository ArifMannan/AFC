import { saveMediaBuffer } from "@/lib/imageStorage";

const isVercel = Boolean(process.env.VERCEL);
const hasCloudinary = Boolean(
    process.env.CLOUDINARY_CLOUD_NAME
    && process.env.CLOUDINARY_API_KEY
    && process.env.CLOUDINARY_API_SECRET
);

export function canPersistUploads() {
    return !isVercel || hasCloudinary;
}

export async function saveProfilePhoto(file) {
    if (!file || file.size === 0) {
        return null;
    }

    if (isVercel && !hasCloudinary) {
        const error = new Error("Profile photo uploads on Vercel require Cloudinary credentials");
        error.status = 503;
        throw error;
    }

    const types = {
        "image/jpeg": "jpg",
        "image/png": "png",
        "image/webp": "webp",
    };
    const extension = types[file.type];
    if (!extension) {
        const error = new Error("Profile photos must be JPG, PNG, or WebP");
        error.status = 400;
        throw error;
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const stored = await saveMediaBuffer(buffer, {
        extension,
        mimeType: file.type,
        localDirectory: "profile",
        cloudinaryFolder: process.env.CLOUDINARY_AUTH_USERS_FOLDER || "afc-auth-users",
    });
    return stored.assetPath;
}
