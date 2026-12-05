import { createHash, randomUUID } from "crypto";
import fs from "fs/promises";
import path from "path";

export async function saveMediaBuffer(imageBuffer, {
    extension,
    mimeType,
    localDirectory,
    cloudinaryFolder,
    resourceType = "image",
}) {
    const filename = `${randomUUID()}.${extension}`;
    const { CLOUDINARY_CLOUD_NAME: cloudName, CLOUDINARY_API_KEY: apiKey, CLOUDINARY_API_SECRET: apiSecret } = process.env;
    const hasCloudinaryCredentials = Boolean(cloudName && apiKey && apiSecret);
    if (!hasCloudinaryCredentials && !process.env.VERCEL) {
        const uploadDirectory = path.join(process.cwd(), "public", "uploads", localDirectory || "");
        await fs.mkdir(uploadDirectory, { recursive: true });
        const filePath = path.join(uploadDirectory, filename);
        await fs.writeFile(filePath, imageBuffer);
        const folderPath = localDirectory ? `${localDirectory}/` : "";
        return { assetPath: `/uploads/${folderPath}${filename}`, filePath, resourceType };
    }

    if (!hasCloudinaryCredentials) {
        const error = new Error("File uploads on Vercel require CLOUDINARY_CLOUD_NAME, CLOUDINARY_API_KEY, and CLOUDINARY_API_SECRET");
        error.status = 503;
        throw error;
    }

    const fileId = filename.replace(/\.[^.]+$/, "");
    const publicId = ["raw", "auto"].includes(resourceType) ? `${fileId}.${extension}` : fileId;
    const timestamp = Math.floor(Date.now() / 1000);
    const signature = createHash("sha1")
        .update(`folder=${cloudinaryFolder}&public_id=${publicId}&timestamp=${timestamp}${apiSecret}`)
        .digest("hex");
    const uploadData = new FormData();
    uploadData.append("file", new Blob([imageBuffer], { type: mimeType }), filename);
    uploadData.append("api_key", apiKey);
    uploadData.append("folder", cloudinaryFolder);
    uploadData.append("public_id", publicId);
    uploadData.append("timestamp", String(timestamp));
    uploadData.append("signature", signature);

    const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/upload`, {
        method: "POST",
        body: uploadData,
    });
    const result = await response.json();
    if (!response.ok || !result.secure_url || !result.public_id) {
        const error = new Error(`Cloudinary file upload failed (${response.status})`);
        error.status = 502;
        throw error;
    }

    return {
        assetPath: result.secure_url,
        publicId: result.public_id,
        resourceType: result.resource_type || resourceType,
    };
}

export async function deleteCloudinaryAsset(publicId, resourceType = "image") {
    const { CLOUDINARY_CLOUD_NAME: cloudName, CLOUDINARY_API_KEY: apiKey, CLOUDINARY_API_SECRET: apiSecret } = process.env;
    if (!cloudName || !apiKey || !apiSecret) {
        throw new Error("Cloudinary credentials are required to delete this file");
    }

    const timestamp = Math.floor(Date.now() / 1000);
    const signature = createHash("sha1")
        .update(`public_id=${publicId}&timestamp=${timestamp}${apiSecret}`)
        .digest("hex");
    const deleteData = new FormData();
    deleteData.append("public_id", publicId);
    deleteData.append("api_key", apiKey);
    deleteData.append("timestamp", String(timestamp));
    deleteData.append("signature", signature);

    const response = await fetch(`https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/destroy`, {
        method: "POST",
        body: deleteData,
    });
    const result = await response.json();
    if (!response.ok || (result.result !== "ok" && result.result !== "not found")) {
        throw new Error(`Cloudinary file deletion failed (${response.status})`);
    }
}
