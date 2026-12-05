import { NextResponse } from 'next/server';
import { getToken } from 'next-auth/jwt';
import { hasAdminAccess } from '@/lib/authRoles';
import { saveMediaBuffer } from '@/lib/imageStorage';

export const dynamic = 'force-dynamic'; // Required for file uploads
export const runtime = 'nodejs';

const MAX_FILE_SIZE = 4 * 1024 * 1024;
const FILE_TYPES = new Map([
    ['image/jpeg', {
        extension: 'jpg',
        resourceType: 'image',
        isValid: (bytes) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
    }],
    ['image/png', {
        extension: 'png',
        resourceType: 'image',
        isValid: (bytes) => bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
    }],
    ['image/webp', {
        extension: 'webp',
        resourceType: 'image',
        isValid: (bytes) => bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP',
    }],
    ['application/pdf', {
        extension: 'pdf',
        resourceType: 'raw',
        isValid: (bytes) => bytes.subarray(0, 5).toString() === '%PDF-',
    }],
]);

export async function POST(request) {
    const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
    if (!hasAdminAccess(token?.role)) {
        return NextResponse.json({ error: 'Admin access required' }, { status: 401 });
    }

    try {
        const formData = await request.formData();
        const file = formData.get('file');
        if (!file || typeof file.arrayBuffer !== 'function' || file.size === 0) {
            return NextResponse.json({ error: 'Choose a file to upload' }, { status: 400 });
        }
        if (file.size > MAX_FILE_SIZE) {
            return NextResponse.json({ error: 'Files must be 4 MB or smaller' }, { status: 413 });
        }

        const fileType = FILE_TYPES.get(file.type);
        if (!fileType) {
            return NextResponse.json({ error: 'Upload a JPG, PNG, WebP image, or PDF file' }, { status: 400 });
        }
        const buffer = Buffer.from(await file.arrayBuffer());
        if (!fileType.isValid(buffer)) {
            return NextResponse.json({ error: 'The uploaded file does not match its file type' }, { status: 400 });
        }

        const stored = await saveMediaBuffer(buffer, {
            extension: fileType.extension,
            mimeType: file.type,
            localDirectory: '',
            cloudinaryFolder: process.env.CLOUDINARY_UPLOADS_FOLDER || 'afc-uploads',
            resourceType: fileType.resourceType,
        });

        return NextResponse.json({
            message: 'File uploaded successfully',
            filePath: stored.assetPath,
            publicId: stored.publicId || null,
            resourceType: stored.resourceType,
        });
    } catch (error) {
        console.error('Unable to upload file:', error);
        return NextResponse.json(
            { error: error.status === 503 ? error.message : 'File upload failed' },
            { status: error.status || 500 }
        );
    }
}