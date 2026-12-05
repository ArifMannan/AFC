This is a [Next.js](https://nextjs.org/) project bootstrapped with [`create-next-app`](https://github.com/vercel/next.js/tree/canary/packages/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.js`. The page auto-updates as you edit the file.

## Site notices

Admins can upload and manage image notices at `/admin/notices`. Multiple notices can be active at once; public-site visitors can view all active notices on `/notices`, while the newest active notice appears in a dismissible popup once per browser tab session. The `site_notices` MySQL table is created automatically on first use, and existing tables are upgraded to include the Cloudinary image ID column; the configured database user must be allowed to create and alter tables.

Without Cloudinary credentials, notice uploads in local development are stored under `public/uploads/notices`. Configure `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET` to send uploads to Cloudinary in local development and on Vercel. These credentials are required for all uploads on Vercel. `CLOUDINARY_API_FOLDER` is optional and defaults to `afc-notices`.

Homepage banners can be managed at `/admin/banner`. The current homepage slides are imported into the `site_banners` table on first use; the table is created automatically and the database user must be allowed to create tables. Banner uploads are cropped to 16:9 and saved at 1920 × 1080 pixels. On Vercel, banner images use the Cloudinary credentials above; `CLOUDINARY_BANNER_FOLDER` is optional and defaults to `afc-banners`.

Scholarship results can be managed at `/admin/scholarship-results`. The `scholarship_results` table is created on first use and the existing result images are imported; the database user must be allowed to create tables. Upload PDF files up to 20 MB or JPG/PNG/WebP images up to 8 MB; PDFs are displayed in an embedded viewer and can be opened separately. On Vercel, uploads go directly to Cloudinary using a server-signed request; `CLOUDINARY_RESULTS_FOLDER` is optional and defaults to `afc-scholarship-results`.

The photo gallery is organized into event albums at `/admin/gallery`. Albums have an editable event title and optional date; admins can publish or hide albums and add/remove photos. Existing gallery photos are imported into a "Club Moments" album on first use. The gallery tables are created automatically, so the database user must be allowed to create tables. Images accept JPG/PNG/WebP files up to 8 MB each; on Vercel, photos upload directly to Cloudinary, with the optional `CLOUDINARY_GALLERY_FOLDER` defaulting to `afc-gallery`.

Member categories and profiles can be managed at `/admin/members`. The database tables are created automatically and the current member directory is imported on first use; the database user must be allowed to create tables. Edit member names, designations, photos, and category/member order numbers. Active categories and profiles appear on `/our-members`; the homepage features up to three active categories with up to three members in each. Member photos accept JPG/PNG/WebP files up to 8 MB. On Vercel, photos upload directly to Cloudinary using a server-signed request; `CLOUDINARY_MEMBERS_FOLDER` is optional and defaults to `afc-members`.

The homepage About Us section can be edited at `/admin/about-us`, including its text, three images, experience badge, call-to-action, and feature list. Its `site_about_content` table is created and seeded automatically; the database user must be allowed to create tables. Images accept JPG/PNG/WebP files up to 8 MB; on Vercel they upload directly to Cloudinary, with the optional `CLOUDINARY_ABOUT_FOLDER` defaulting to `afc-about-us`.

The homepage Join Club section and membership requests can be managed at `/admin/join-club`. Its content and application tables are created automatically; the database user must be allowed to create tables. Requests are stored separately from the public Our Team directory and start as pending for admin review; accepted applicants can be added to the team directory later with their category and designation.

Sponsors can be managed at `/admin/sponsors`. Add each sponsor's logo, optional website, display order, and active status; only active sponsors appear on the home page. The `site_sponsors` table is created automatically, so the database user must be allowed to create tables. Logos accept JPG/PNG/WebP files up to 8 MB; on Vercel they upload directly to Cloudinary, with the optional `CLOUDINARY_SPONSORS_FOLDER` defaulting to `afc-sponsors`. The old theme demo logos are not imported as sponsors.

Blog articles and magazine PDF issues can be managed at `/admin/blogs`. Published articles appear on the home page and `/blogs`, with individual reading pages; magazine PDFs are available to read or download from the same publications page. The `site_blog_posts` and `site_magazine_issues` tables are created automatically, so the database user must be allowed to create tables. Article and magazine cover images accept JPG/PNG/WebP files up to 8 MB; magazine PDFs can be up to 20 MB. On Vercel, uploads go directly to Cloudinary using a server-signed request; `CLOUDINARY_BLOGS_FOLDER` is optional and defaults to `afc-blogs`.

Sign-in and sign-up use the `site_auth_users` MySQL table, created automatically on first use; the database user must have permission to create tables. Public sign-up always creates a regular user; only an authenticated admin can create an account with the admin role at `/admin/users`. Existing bcrypt-hashed accounts in the legacy `users` table are imported as regular users. To bootstrap the first admin, set `INITIAL_ADMIN_EMAIL` and a unique `INITIAL_ADMIN_PASSWORD` of at least 12 characters in the server environment, then sign in with those credentials. If that email already exists in the legacy accounts, it is promoted without changing its existing password. Remove the bootstrap variables after setup. Account passwords must be at least 8 characters and no more than 72 UTF-8 bytes. Profile photo uploads accept JPG/PNG/WebP up to 2 MB; on Vercel they require the Cloudinary credentials above, and `CLOUDINARY_AUTH_USERS_FOLDER` is optional and defaults to `afc-auth-users`.

Admit cards are available at `/admit-card`. An administrator can import the AFCS 2026 `.docx` at `/admin/admit-cards`; the import replaces the previous roster and stores records in the private MySQL `site_admit_cards` table, which is created automatically. Students must match their class roll and full name to retrieve a card, then pass a three-minute, one-use arithmetic check. The database user must be allowed to create and alter tables. Students can print the card or choose “Save as PDF” in the browser print dialog.

This project uses [`next/font`](https://nextjs.org/docs/basic-features/font-optimization) to automatically optimize and load Inter, a custom Google Font.

Displayed site images using `next/image` are resized and served in AVIF or WebP when supported by the browser. Existing homepage template images that already use an upstream Next.js image-optimization URL are left as-is to avoid optimizing them twice.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js/) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

### Configure Cloudinary uploads

In the Cloudinary dashboard, create or select a product environment and copy its cloud name, API key, and API secret. In Vercel, open **Project Settings → Environment Variables** and add these server-side variables:

- `CLOUDINARY_CLOUD_NAME`
- `CLOUDINARY_API_KEY`
- `CLOUDINARY_API_SECRET`

Set them for every environment where uploads should work (Production, and Preview if needed), then redeploy. Keep the API secret private: do not add a `NEXT_PUBLIC_` prefix, commit real credentials, or paste the secret into client-side code. Folder variables such as `CLOUDINARY_BANNER_FOLDER` are optional; the application uses defaults when they are omitted.

For local development, set the same three values in `.env.local`. When all three are present, server-side uploads are stored in Cloudinary instead of `public/uploads`.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/deployment) for more details.
