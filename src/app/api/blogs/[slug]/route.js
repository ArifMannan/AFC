import { NextResponse } from "next/server";
import { executeQuery } from "@/lib/db";
import { ensureBlogTables } from "@/lib/blogStorage";

export const dynamic = "force-dynamic";

export async function GET(_request, context) {
    try {
        const { slug } = await context.params;
        await ensureBlogTables();
        const [post] = await executeQuery(
            `SELECT id, slug, title, excerpt, content, cover_image_path, published_at
             FROM site_blog_posts WHERE slug = ? AND is_active = 1`,
            [slug]
        );
        if (!post) return NextResponse.json({ error: "Blog post not found" }, { status: 404 });
        return NextResponse.json({ post });
    } catch (error) {
        console.error("Unable to load blog post:", error);
        return NextResponse.json({ error: "Unable to load blog post" }, { status: 500 });
    }
}
