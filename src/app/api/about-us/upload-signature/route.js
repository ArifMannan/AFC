import { createHash, randomUUID } from "crypto";
import { getToken } from "next-auth/jwt";
import { hasAdminAccess } from "@/lib/authRoles";
import { NextResponse } from "next/server";
import { deleteCloudinaryAsset } from "@/lib/imageStorage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_IMAGE_SIZE = 8 * 1024 * 1024;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

export async function POST(request) {
    const token = await getToken({
        req: request,
        secret: process.env.NEXTAUTH_SECRET,
    });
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
            return NextResponse.json({ error: "Choose a JPG, PNG, or WebP image smaller than 8 MB" }, { status: 400 });
        }

        const { CLOUDINARY_CLOUD_NAME: cloudName, CLOUDINARY_API_KEY: apiKey, CLOUDINARY_API_SECRET: apiSecret } = process.env;
        if (!cloudName || !apiKey || !apiSecret) {
            return NextResponse.json({ error: "Cloudinary direct uploads are not configured" }, { status: 503 });
        }

        const folder = process.env.CLOUDINARY_ABOUT_FOLDER || "afc-about-us";
        const publicId = randomUUID();
        const timestamp = Math.floor(Date.now() / 1000);
        const signature = createHash("sha1")
            .update(`folder=${folder}&public_id=${publicId}&timestamp=${timestamp}${apiSecret}`)
            .digest("hex");

        return NextResponse.json({ apiKey, cloudName, folder, publicId, timestamp, signature });
    } catch (error) {
        console.error("Unable to create About Us upload signature:", error);
        return NextResponse.json({ error: "Unable to prepare About Us image upload" }, { status: 500 });
    }
}

export async function DELETE(request) {
    const token = await getToken({
        req: request,
        secret: process.env.NEXTAUTH_SECRET,
    });
    if (!hasAdminAccess(token?.role)) {
        return NextResponse.json({ error: "Admin access required" }, { status: 401 });
    }

    try {
        const { public_ids: publicIds } = await request.json();
        const folder = process.env.CLOUDINARY_ABOUT_FOLDER || "afc-about-us";
        if (
            !Array.isArray(publicIds)
            || publicIds.length > 3
            || publicIds.some((publicId) => {
                if (typeof publicId !== "string") return true;
                const relativeId = publicId.startsWith(`${folder}/`) ? publicId.slice(folder.length + 1) : publicId;
                return !/^[\da-f-]{36}$/i.test(relativeId);
            })
        ) {
            return NextResponse.json({ error: "The image cleanup request is invalid" }, { status: 400 });
        }

        await Promise.all(publicIds.map((publicId) => deleteCloudinaryAsset(publicId)));
        return NextResponse.json({ success: true });
    } catch (error) {
        console.error("Unable to clean up temporary About Us images:", error);
        return NextResponse.json({ error: "Unable to clean up temporary About Us images" }, { status: 500 });
    }
}
