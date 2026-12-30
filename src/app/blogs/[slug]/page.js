import { executeQuery } from "@/lib/db";
import { ensureBlogTables } from "@/lib/blogStorage";
import BlogArticleClient from "./BlogArticleClient";

const SITE_URL = "https://futantaclub.com";
const DEFAULT_DESCRIPTION = "Stories and updates from Adarsha Futanta Club.";

export async function generateMetadata({ params }) {
    const { slug } = await params;
    try {
        await ensureBlogTables();
        const [post] = await executeQuery(
            `SELECT title, excerpt, cover_image_path
             FROM site_blog_posts WHERE slug = ? AND is_active = 1`,
            [slug]
        );

        if (!post) {
            return { title: "Article | Adarsha Futanta Club", description: DEFAULT_DESCRIPTION };
        }

        const title = post.title || "Adarsha Futanta Club";
        const description = post.excerpt || DEFAULT_DESCRIPTION;
        const pageUrl = `${SITE_URL}/blogs/${encodeURIComponent(slug)}`;
        const images = post.cover_image_path
            ? [{ url: post.cover_image_path, alt: title }]
            : undefined;

        return {
            title,
            description,
            alternates: { canonical: pageUrl },
            openGraph: {
                type: "article",
                url: pageUrl,
                title,
                description,
                siteName: "Adarsha Futanta Club",
                images,
            },
            twitter: {
                card: images ? "summary_large_image" : "summary",
                title,
                description,
                images: post.cover_image_path ? [post.cover_image_path] : undefined,
            },
        };
    } catch (error) {
        console.error("Unable to load blog article metadata:", error);
        return {
            title: "Article | Adarsha Futanta Club",
            description: DEFAULT_DESCRIPTION,
        };
    }
}

export default async function BlogArticlePage({ params }) {
    const { slug } = await params;
    return <BlogArticleClient slug={slug} />;
}
