import { createHash, randomUUID } from "crypto";
import { getToken } from "next-auth/jwt";
import { hasAdminAccess } from "@/lib/authRoles";
import { NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_IMAGE_SIZE = 8 * 1024 * 1024;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

export async function POST(request) {
    const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
    if (!hasAdminAccess(token?.role)) {
        return NextResponse.json({ error: "Admin access required" }, { status: 401 });
    }

    try {
        const { file_type: fileType, file_size: fileSize } = await request.json();
        if (
            !IMAGE_TYPES.includes(fileType)
            || !Number.isSafeInteger(fileSize)
            || fileSize < 1
            || fileSize > MAX_IMAGE_SIZE
        ) {
            return NextResponse.json({ error: "Choose a JPG, PNG, or WebP photo up to 8 MB" }, { status: 400 });
        }

        const {
            CLOUDINARY_CLOUD_NAME: cloudName,
            CLOUDINARY_API_KEY: apiKey,
            CLOUDINARY_API_SECRET: apiSecret,
        } = process.env;
        if (!cloudName || !apiKey || !apiSecret) {
            return NextResponse.json({ error: "Cloudinary direct uploads are not configured" }, { status: 503 });
        }

        const folder = process.env.CLOUDINARY_GALLERY_FOLDER || "afc-gallery";
        const publicId = randomUUID();
        const timestamp = Math.floor(Date.now() / 1000);
        const signature = createHash("sha1")
            .update(`folder=${folder}&public_id=${publicId}&timestamp=${timestamp}${apiSecret}`)
            .digest("hex");

        return NextResponse.json({ apiKey, cloudName, folder, publicId, timestamp, signature });
    } catch (error) {
        console.error("Unable to create gallery photo upload signature:", error);
        return NextResponse.json({ error: "Unable to prepare the gallery photo upload" }, { status: 500 });
    }
}
