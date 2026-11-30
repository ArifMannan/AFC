import { executeQuery } from "@/lib/db";

let schemaPromise;

export async function ensureBlogTables() {
    if (!schemaPromise) {
        schemaPromise = (async () => {
            await executeQuery(`
                CREATE TABLE IF NOT EXISTS site_blog_posts (
                    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
                    slug VARCHAR(220) NOT NULL,
                    title VARCHAR(180) NOT NULL,
                    excerpt VARCHAR(500) NOT NULL DEFAULT '',
                    content MEDIUMTEXT NOT NULL,
                    cover_image_path VARCHAR(500) NOT NULL,
                    cover_cloudinary_public_id VARCHAR(255) NULL,
                    published_at DATETIME NULL,
                    is_active TINYINT(1) NOT NULL DEFAULT 1,
                    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    UNIQUE KEY uq_site_blog_posts_slug (slug),
                    KEY idx_site_blog_posts_active_date (is_active, published_at, id)
                )
            `);
            await executeQuery(`
                CREATE TABLE IF NOT EXISTS site_magazine_issues (
                    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
                    title VARCHAR(180) NOT NULL,
                    issue_number VARCHAR(80) NOT NULL DEFAULT '',
                    description VARCHAR(500) NOT NULL DEFAULT '',
                    pdf_path VARCHAR(500) NOT NULL,
                    pdf_cloudinary_public_id VARCHAR(255) NULL,
                    cover_image_path VARCHAR(500) NULL,
                    cover_cloudinary_public_id VARCHAR(255) NULL,
                    published_at DATETIME NULL,
                    is_active TINYINT(1) NOT NULL DEFAULT 1,
                    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    KEY idx_site_magazine_issues_active_date (is_active, published_at, id)
                )
            `);
        })().catch((error) => {
            schemaPromise = null;
            throw error;
        });
    }
    await schemaPromise;
}
