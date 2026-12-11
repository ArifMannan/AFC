import { executeQuery } from "@/lib/db";
import BannerDetailClient from "./BannerDetailClient";

const SITE_URL = "https://futantaclub.com";
const DEFAULT_DESCRIPTION = "Stories and updates from Adarsha Futanta Club.";

export async function generateMetadata({ params }) {
    const { id } = await params;
    const bannerId = Number(id);

    if (!Number.isSafeInteger(bannerId) || bannerId <= 0) {
        return {
            title: "Banner | Adarsha Futanta Club",
            description: DEFAULT_DESCRIPTION,
        };
    }

    const [banner] = await executeQuery(
        "SELECT title, excerpt, sub_title, image_path FROM site_banners WHERE id = ? AND is_active = 1",
        [bannerId]
    );

    if (!banner) {
        return {
            title: "Banner | Adarsha Futanta Club",
            description: DEFAULT_DESCRIPTION,
        };
    }

    const title = banner.title || "Adarsha Futanta Club";
    const description = banner.excerpt || banner.sub_title || DEFAULT_DESCRIPTION;
    const pageUrl = `${SITE_URL}/banner/${bannerId}`;
    const images = banner.image_path
        ? [{ url: banner.image_path, alt: title }]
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
            images: banner.image_path ? [banner.image_path] : undefined,
        },
    };
}

export default async function BannerDetailPage({ params }) {
    const { id } = await params;
    return <BannerDetailClient id={id} />;
}
