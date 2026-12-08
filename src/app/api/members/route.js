import fs from "fs/promises";
import path from "path";
import { getToken } from "next-auth/jwt";
import { recordAdminAction } from "@/lib/adminTelemetry";
import { hasAdminAccess } from "@/lib/authRoles";
import { NextResponse } from "next/server";
import pool, { executeQuery } from "@/lib/db";
import { deleteCloudinaryAsset, saveMediaBuffer } from "@/lib/imageStorage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_IMAGE_SIZE = 8 * 1024 * 1024;
const DEFAULT_CATEGORIES = [
    { sourceKey: "default-advisors", name: "Advisor", sortOrder: 1 },
    { sourceKey: "default-board", name: "Board of Directors", sortOrder: 2 },
    { sourceKey: "default-executive", name: "Executive Members", sortOrder: 3 },
];
const DEFAULT_MEMBERS = [
    { category: "default-advisors", name: "Nurul Islam Hannan", role: "Chief Advisor", profession: "General Manager", organization: "Orix Packaging Ltd", image: "Nurul_Islam_Hannan_Chif_Advisor.jpg" },
    { category: "default-advisors", name: "AHM Nazrul Islam", role: "Advisor", image: "AHM_Nazrul_Islam_Advisor.jpg" },
    { category: "default-advisors", name: "ASM Rayhan", role: "Advisor", image: "ASM_Rayhan_Advisor.jpg" },
    { category: "default-advisors", name: "Ali Murtaza", role: "Advisor", image: "Ali_Murtaza_Advisor_.jpg" },
    { category: "default-advisors", name: "Md Fakhrul Islam", role: "Advisor", image: "Md_Fakhrul_Islam_Advisor.jpg" },
    { category: "default-advisors", name: "Ikbal Hossain", role: "Advisor", image: "Ikbal_Hossain_Advisor.jpg" },
    { category: "default-board", name: "Abdus Samad Raju", role: "Board Of Director", image: "raju.jpg" },
    { category: "default-board", name: "Md. Mijanur Rahman Ripon", role: "Board Of Director", image: "ripon.jpg" },
    { category: "default-board", name: "Md. Kamrul Islam", role: "Board Of Director", image: "kamrul.jpg" },
    { category: "default-board", name: "Abdus Salam koli", role: "Board Of Director", image: "koli.jpg" },
    { category: "default-board", name: "Motaleb Hossain Rajib", role: "Board Of Director", image: "rajib.jpg" },
    { category: "default-board", name: "Shohidul Islam Kowshik", role: "Board Of Director", image: "kowshik.jpg" },
    { category: "default-board", name: "Tahrim Riham", role: "Board Of Director", image: "tahrim.jpg" },
    { category: "default-board", name: "Imtiaz Shah Shourob", role: "Board Of Director", image: "showrov.jpg" },
    { category: "default-board", name: "Shamim Hossain", role: "Board Of Director", image: "shamim.jpg" },
    { category: "default-executive", name: "Mahbub Alom Tarek", role: "Executive Member", image: "tarek.jpg" },
    { category: "default-executive", name: "Abul Hossain Rony", role: "Executive Member", image: "rony.jpg" },
    { category: "default-executive", name: "Tamim Bin Saif", role: "Executive Member", image: "tamim.jpg" },
    { category: "default-executive", name: "Himrul Kayes Rana", role: "Executive Member", image: "rana.jpg" },
    { category: "default-executive", name: "Golam Sabbir", role: "Executive Member", image: null },
    { category: "default-executive", name: "Aminul Islam Siman", role: "Executive Member", image: null },
    { category: "default-executive", name: "Afser Hossain Bijoy", role: "Executive Member", image: "afsar.jpg" },
    { category: "default-executive", name: "Niloy Jonaed", role: "Executive Member", image: null },
    { category: "default-executive", name: "Fazlur Rahman", role: "Executive Member", image: null },
];

const imageTypes = new Map([
    ["image/jpeg", {
        extension: "jpg",
        isValid: (bytes) => bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff,
    }],
    ["image/png", {
        extension: "png",
        isValid: (bytes) => bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])),
    }],
    ["image/webp", {
        extension: "webp",
        isValid: (bytes) => bytes.subarray(0, 4).toString() === "RIFF" && bytes.subarray(8, 12).toString() === "WEBP",
    }],
]);

let schemaPromise;

async function ensureMemberTables() {
    if (!schemaPromise) {
        schemaPromise = (async () => {
            await executeQuery(`
                CREATE TABLE IF NOT EXISTS site_member_categories (
                    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
                    name VARCHAR(120) NOT NULL,
                    sort_order INT UNSIGNED NOT NULL DEFAULT 0,
                    is_active TINYINT(1) NOT NULL DEFAULT 1,
                    source_key VARCHAR(64) NULL,
                    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    UNIQUE KEY uq_site_member_categories_source_key (source_key),
                    KEY idx_site_member_categories_order (is_active, sort_order, id)
                )
            `);
            const categoryColumns = await executeQuery("SHOW COLUMNS FROM site_member_categories");
            if (!categoryColumns.some((column) => column.Field === "id")) {
                await executeQuery(
                    "ALTER TABLE site_member_categories ADD COLUMN id INT UNSIGNED NOT NULL PRIMARY KEY FIRST"
                );
            }
            const updatedCategoryColumns = await executeQuery("SHOW COLUMNS FROM site_member_categories");
            const categoryIdColumn = updatedCategoryColumns.find((column) => column.Field === "id");
            if (categoryIdColumn && !String(categoryIdColumn.Extra || "").includes("auto_increment")) {
                const categoryIndexes = await executeQuery("SHOW INDEX FROM site_member_categories");
                if (!categoryIndexes.some((index) => index.Key_name === "PRIMARY")) {
                    await executeQuery(
                        "ALTER TABLE site_member_categories ADD PRIMARY KEY (id)"
                    );
                }
            }
            if (!updatedCategoryColumns.some((column) => column.Field === "source_key")) {
                await executeQuery(
                    "ALTER TABLE site_member_categories ADD COLUMN source_key VARCHAR(64) NULL AFTER is_active"
                );
                await executeQuery(
                    "ALTER TABLE site_member_categories ADD UNIQUE KEY uq_site_member_categories_source_key (source_key)"
                );
            }
            await executeQuery(`
                CREATE TABLE IF NOT EXISTS site_members (
                    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
                    category_id INT UNSIGNED NOT NULL,
                    name VARCHAR(150) NOT NULL,
                    designation VARCHAR(120) NOT NULL DEFAULT '',
                    image_path VARCHAR(500) NULL,
                    cloudinary_public_id VARCHAR(255) NULL,
                    sort_order INT UNSIGNED NOT NULL DEFAULT 0,
                    is_active TINYINT(1) NOT NULL DEFAULT 1,
                    source_key VARCHAR(64) NULL,
                    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    UNIQUE KEY uq_site_members_source_key (source_key),
                    KEY idx_site_members_category_order (category_id, is_active, sort_order, id),
                    CONSTRAINT fk_site_members_category
                        FOREIGN KEY (category_id) REFERENCES site_member_categories(id)
                )
            `);
            const siteMemberColumns = await executeQuery("SHOW COLUMNS FROM site_members");
            const memberIdColumn = siteMemberColumns.find((column) => column.Field === "id");
            if (!memberIdColumn) {
                await executeQuery(
                    "ALTER TABLE site_members ADD COLUMN id INT UNSIGNED NOT NULL PRIMARY KEY FIRST"
                );
            } else if (!String(memberIdColumn.Extra || "").includes("auto_increment")) {
                const memberIndexes = await executeQuery("SHOW INDEX FROM site_members");
                if (!memberIndexes.some((index) => index.Key_name === "PRIMARY")) {
                    await executeQuery("ALTER TABLE site_members ADD PRIMARY KEY (id)");
                }
            }
            const memberColumns = await executeQuery("SHOW COLUMNS FROM site_members");
            const hasDesignation = memberColumns.some((column) => column.Field === "designation");
            const hasRole = memberColumns.some((column) => column.Field === "role");
            if (!hasDesignation) {
                try {
                    await executeQuery(
                        hasRole
                            ? "ALTER TABLE site_members CHANGE COLUMN role designation VARCHAR(120) NOT NULL DEFAULT ''"
                            : "ALTER TABLE site_members ADD COLUMN designation VARCHAR(120) NOT NULL DEFAULT '' AFTER name"
                    );
                } catch (error) {
                    const updatedColumns = await executeQuery("SHOW COLUMNS FROM site_members");
                    if (!updatedColumns.some((column) => column.Field === "designation")) throw error;
                }
            }
            if (!memberColumns.some((column) => column.Field === "cloudinary_public_id")) {
                try {
                    await executeQuery(
                        "ALTER TABLE site_members ADD COLUMN cloudinary_public_id VARCHAR(255) NULL AFTER image_path"
                    );
                } catch (error) {
                    const updatedColumns = await executeQuery("SHOW COLUMNS FROM site_members");
                    if (!updatedColumns.some((column) => column.Field === "cloudinary_public_id")) throw error;
                }
            }
            const profileColumns = [
                ["profile_status", "VARCHAR(80) NOT NULL DEFAULT 'Active Member'"],
                ["leadership_team", "VARCHAR(150) NULL"],
                ["member_since", "VARCHAR(80) NULL"],
                ["profession", "VARCHAR(150) NULL"],
                ["organization", "VARCHAR(150) NULL"],
                ["education", "VARCHAR(150) NULL"],
                ["location", "VARCHAR(150) NULL"],
                ["about_me", "TEXT NULL"],
                ["career", "TEXT NULL"],
                ["journey", "TEXT NULL"],
                ["club_contributions", "TEXT NULL"],
                ["member_message", "TEXT NULL"],
            ];
            const updatedMemberColumns = await executeQuery("SHOW COLUMNS FROM site_members");
            for (const [field, definition] of profileColumns) {
                if (!updatedMemberColumns.some((column) => column.Field === field)) {
                    await executeQuery(`ALTER TABLE site_members ADD COLUMN ${field} ${definition}`);
                }
            }
            await executeQuery(`
                CREATE TABLE IF NOT EXISTS site_member_settings (
                    setting_key VARCHAR(64) NOT NULL,
                    setting_value VARCHAR(255) NOT NULL,
                    PRIMARY KEY (setting_key)
                )
            `);

            const [seedState] = await executeQuery(
                "SELECT setting_value FROM site_member_settings WHERE setting_key = 'defaults_seeded'"
            );
            if (!seedState) {
                for (const category of DEFAULT_CATEGORIES) {
                    const categoryId = await nextTableId("site_member_categories");
                    await executeQuery(
                        `INSERT IGNORE INTO site_member_categories (id, name, sort_order, source_key)
                         VALUES (?, ?, ?, ?)`,
                        [categoryId, category.name, category.sortOrder, category.sourceKey]
                    );
                }

                for (const [index, member] of DEFAULT_MEMBERS.entries()) {
                    const [category] = await executeQuery(
                        "SELECT id FROM site_member_categories WHERE source_key = ?",
                        [member.category]
                    );
                    if (!category) {
                        throw new Error(`Unable to find seeded member category: ${member.category}`);
                    }

                    const memberId = await nextTableId("site_members");
                    await executeQuery(
                        `INSERT IGNORE INTO site_members
                            (id, category_id, name, designation, image_path, sort_order, source_key)
                         VALUES (?, ?, ?, ?, ?, ?, ?)`,
                        [
                            memberId,
                            category.id,
                            member.name,
                            member.role,
                            member.image ? `/static/images/profile/${member.image}` : null,
                            index + 1,
                            `default-member-${index + 1}`,
                        ]
                    );
                }

                await executeQuery(
                    "INSERT IGNORE INTO site_member_settings (setting_key, setting_value) VALUES ('defaults_seeded', '1')"
                );
            }

            await executeQuery(
                `UPDATE site_members
                 SET designation = 'Chief Advisor',
                     profession = 'General Manager',
                     organization = 'Orix Packaging Ltd',
                     about_me = CASE WHEN NULLIF(TRIM(COALESCE(about_me, '')), '') IS NULL
                         THEN 'A glorious career with managerial history. Legendary Footballer'
                         ELSE about_me
                     END
                 WHERE source_key = 'default-member-1' OR name = 'Nurul Islam Hannan'`
            );
        })().catch((error) => {
            schemaPromise = null;
            throw error;
        });
    }

    await schemaPromise;
}

async function requireAdmin(request) {
    const token = await getToken({
        req: request,
        secret: process.env.NEXTAUTH_SECRET,
    });

    return hasAdminAccess(token?.role);
}

function failure(message, status) {
    return NextResponse.json({ error: message }, { status });
}

function validSortOrder(value) {
    return Number.isSafeInteger(value) && value >= 0 && value <= 9999;
}

async function getCategories(adminView) {
    const categories = await executeQuery(
        adminView
            ? "SELECT id, name, sort_order, is_active, created_at FROM site_member_categories ORDER BY sort_order, id"
            : "SELECT id, name, sort_order FROM site_member_categories WHERE is_active = 1 ORDER BY sort_order, id"
    );
    if (categories.length === 0) return [];

    const members = await executeQuery(
        adminView
            ? `SELECT id, category_id, name, designation AS role, image_path, sort_order, is_active, created_at,
                      profile_status, leadership_team, member_since, profession, organization, education,
                      location, about_me, career, journey, club_contributions, member_message
               FROM site_members ORDER BY category_id, sort_order, id`
            : `SELECT id, category_id, name, designation AS role, image_path, sort_order,
                      profile_status, leadership_team, member_since, profession, organization, education,
                      location, about_me, career, journey, club_contributions, member_message
               FROM site_members WHERE is_active = 1 ORDER BY category_id, sort_order, id`
    );
    const membersByCategory = new Map();
    for (const member of members) {
        if (!membersByCategory.has(member.category_id)) membersByCategory.set(member.category_id, []);
        membersByCategory.get(member.category_id).push({
            ...member,
            is_active: Boolean(member.is_active),
        });
    }

    return categories
        .map((category) => ({
            ...category,
            is_active: Boolean(category.is_active ?? 1),
            members: membersByCategory.get(category.id) || [],
        }))
        .filter((category) => adminView || category.members.length > 0);
}

async function nextTableId(tableName) {
    const allowedTables = new Set(["site_member_categories", "site_members"]);
    if (!allowedTables.has(tableName)) throw new Error("Invalid table name");
    const [row] = await executeQuery(`SELECT COALESCE(MAX(id), 0) + 1 AS next_id FROM ${tableName}`);
    return Number(row.next_id);
}

function validateCategory(name, sortOrder) {
    if (!name || name.length > 120) {
        return "Category name must be between 1 and 120 characters";
    }
    if (!validSortOrder(sortOrder)) {
        return "Category order must be a whole number between 0 and 9999";
    }
    return null;
}

function validateMember(name, role, categoryId, sortOrder) {
    if (!name || name.length > 150 || role.length > 120) {
        return "Member name is required and must be 150 characters or fewer; role must be 120 characters or fewer";
    }
    if (!Number.isSafeInteger(categoryId) || categoryId < 1 || !validSortOrder(sortOrder)) {
        return "Choose a valid category and member order";
    }
    return null;
}

function validateCloudinaryMemberImage(imagePath, publicId) {
    const cloudName = process.env.CLOUDINARY_CLOUD_NAME;
    const folder = process.env.CLOUDINARY_MEMBERS_FOLDER || "afc-members";
    let parsedPath;
    try {
        parsedPath = new URL(imagePath);
    } catch {
        return "The uploaded member photo URL is invalid";
    }

    const relativePublicId = typeof publicId === "string"
        ? publicId.startsWith(`${folder}/`) ? publicId.slice(folder.length + 1) : publicId
        : "";
    if (
        !cloudName
        || parsedPath.protocol !== "https:"
        || parsedPath.hostname !== "res.cloudinary.com"
        || !parsedPath.pathname.startsWith(`/${cloudName}/image/upload/`)
        || !/^[\da-f-]{36}$/i.test(relativePublicId)
    ) {
        return "The uploaded member photo does not match the signed Cloudinary upload";
    }
    return null;
}

async function removeMemberImage(imagePath, publicId) {
    if (publicId) {
        await deleteCloudinaryAsset(publicId);
        return;
    }
    if (!imagePath) return;

    const uploadRoot = path.resolve(process.cwd(), "public", "uploads", "members");
    const localImagePath = path.resolve(process.cwd(), "public", imagePath.replace(/^\/+/, ""));
    if (localImagePath.startsWith(`${uploadRoot}${path.sep}`)) {
        await fs.unlink(localImagePath).catch((error) => {
            if (error.code !== "ENOENT") throw error;
        });
    }
}

async function updateMemberProfile({
    id,
    category_id: inputCategoryId,
    name: inputName,
    role: inputRole,
    image,
    cloudinaryImage,
    profile,
}) {
    const memberId = Number(id);
    const categoryId = inputCategoryId === undefined || inputCategoryId === null || inputCategoryId === ""
        ? null
        : Number(inputCategoryId);
    const name = String(inputName || "").trim();
    const role = String(inputRole || "").trim();
    const profileData = profile || {};
    const profileStatus = String(profileData.profile_status || "Active Member").trim().slice(0, 80);
    const leadershipTeam = String(profileData.leadership_team || "").trim().slice(0, 150);
    const memberSince = String(profileData.member_since || "").trim().slice(0, 80);
    const profession = String(profileData.profession || "").trim().slice(0, 150);
    const organization = String(profileData.organization || "").trim().slice(0, 150);
    const education = String(profileData.education || "").trim().slice(0, 150);
    const location = String(profileData.location || "").trim().slice(0, 150);
    const aboutMe = String(profileData.about_me || "").trim();
    const career = String(profileData.career || "").trim();
    const journey = String(profileData.journey || "").trim();
    const clubContributions = String(profileData.club_contributions || "").trim();
    const memberMessage = String(profileData.member_message || "").trim();
    const cloudinaryImageError = cloudinaryImage
        ? validateCloudinaryMemberImage(cloudinaryImage.image_path, cloudinaryImage.public_id)
        : null;
    if (!Number.isSafeInteger(memberId) || memberId < 1) {
        return failure("A valid member id is required", 400);
    }
    if (!name || name.length > 150 || role.length > 120) {
        if (cloudinaryImage && !cloudinaryImageError) {
            await deleteCloudinaryAsset(cloudinaryImage.public_id).catch((cleanupError) => {
                console.error("Unable to remove an unreferenced member photo:", cleanupError);
            });
        }
        return failure("Member name is required and must be 150 characters or fewer; designation must be 120 characters or fewer", 400);
    }

    let storedImage;
    if (image && typeof image.arrayBuffer === "function" && image.size > 0) {
        const imageType = imageTypes.get(image.type);
        if (!imageType || image.size > MAX_IMAGE_SIZE) {
            return failure("Use a JPG, PNG, or WebP member photo smaller than 8 MB", 400);
        }
        const imageBuffer = Buffer.from(await image.arrayBuffer());
        if (!imageType.isValid(imageBuffer)) {
            return failure("The uploaded file does not match its image type", 400);
        }
        storedImage = await saveMediaBuffer(imageBuffer, {
            extension: imageType.extension,
            mimeType: image.type,
            localDirectory: "members",
            cloudinaryFolder: process.env.CLOUDINARY_MEMBERS_FOLDER || "afc-members",
        });
    } else if (cloudinaryImage) {
        if (cloudinaryImageError) {
            return failure(cloudinaryImageError, 400);
        }
        storedImage = {
            assetPath: cloudinaryImage.image_path,
            publicId: cloudinaryImage.public_id,
        };
    }

    let currentMember;
    try {
        await ensureMemberTables();
        [currentMember] = await executeQuery(
            "SELECT category_id, image_path, cloudinary_public_id FROM site_members WHERE id = ?",
            [memberId]
        );
        if (!currentMember) {
            if (storedImage?.publicId) {
                await deleteCloudinaryAsset(storedImage.publicId).catch((cleanupError) => {
                    console.error("Unable to remove an unreferenced member photo:", cleanupError);
                });
            } else if (storedImage?.filePath) {
                await fs.unlink(storedImage.filePath).catch((cleanupError) => {
                    console.error("Unable to remove an unreferenced member photo:", cleanupError);
                });
            }
            return failure("Member not found", 404);
        }

        const targetCategoryId = categoryId ?? Number(currentMember.category_id);
        if (!Number.isSafeInteger(targetCategoryId) || targetCategoryId < 1) {
            if (storedImage?.publicId) {
                await deleteCloudinaryAsset(storedImage.publicId).catch((cleanupError) => {
                    console.error("Unable to remove an unreferenced member photo:", cleanupError);
                });
            } else if (storedImage?.filePath) {
                await fs.unlink(storedImage.filePath).catch((cleanupError) => {
                    console.error("Unable to remove an unreferenced member photo:", cleanupError);
                });
            }
            return failure("Choose a valid member category", 400);
        }
        const [category] = await executeQuery(
            "SELECT id FROM site_member_categories WHERE id = ?",
            [targetCategoryId]
        );
        if (!category) {
            if (storedImage?.publicId) {
                await deleteCloudinaryAsset(storedImage.publicId).catch((cleanupError) => {
                    console.error("Unable to remove an unreferenced member photo:", cleanupError);
                });
            } else if (storedImage?.filePath) {
                await fs.unlink(storedImage.filePath).catch((cleanupError) => {
                    console.error("Unable to remove an unreferenced member photo:", cleanupError);
                });
            }
            return failure("Member category not found", 404);
        }

        if (storedImage) {
            await pool.execute(
                `UPDATE site_members
                 SET category_id = ?, name = ?, designation = ?, image_path = ?, cloudinary_public_id = ?,
                     profile_status = ?, leadership_team = ?, member_since = ?, profession = ?,
                     organization = ?, education = ?, location = ?, about_me = ?, career = ?,
                     journey = ?, club_contributions = ?, member_message = ?
                 WHERE id = ?`,
                [
                    targetCategoryId, name, role, storedImage.assetPath, storedImage.publicId || null,
                    profileStatus, leadershipTeam, memberSince, profession, organization, education,
                    location, aboutMe, career, journey, clubContributions, memberMessage, memberId,
                ]
            );
        } else {
            await pool.execute(
                `UPDATE site_members
                 SET category_id = ?, name = ?, designation = ?, profile_status = ?, leadership_team = ?,
                     member_since = ?, profession = ?, organization = ?, education = ?, location = ?,
                     about_me = ?, career = ?, journey = ?, club_contributions = ?, member_message = ?
                 WHERE id = ?`,
                [
                    targetCategoryId, name, role, profileStatus, leadershipTeam, memberSince, profession, organization,
                    education, location, aboutMe, career, journey, clubContributions, memberMessage, memberId,
                ]
            );
        }
    } catch (error) {
        if (storedImage?.filePath) {
            await fs.unlink(storedImage.filePath).catch((cleanupError) => {
                console.error("Unable to remove an unreferenced member photo:", cleanupError);
            });
        } else if (storedImage?.publicId) {
            await deleteCloudinaryAsset(storedImage.publicId).catch((cleanupError) => {
                console.error("Unable to remove an unreferenced Cloudinary member photo:", cleanupError);
            });
        }
        throw error;
    }

    let cleanupWarning = false;
    if (
        storedImage
        && (currentMember.image_path !== storedImage.assetPath
            || currentMember.cloudinary_public_id !== (storedImage.publicId || null))
    ) {
        try {
            await removeMemberImage(currentMember.image_path, currentMember.cloudinary_public_id);
        } catch (cleanupError) {
            cleanupWarning = true;
            console.error("Unable to remove a replaced member photo:", cleanupError);
        }
    }
    return NextResponse.json({ success: true, cleanupWarning });
}

async function saveCloudinaryMember(body) {
    const categoryId = Number(body.category_id);
    const sortOrder = Number(body.sort_order);
    const name = String(body.name || "").trim();
    const role = String(body.role || "").trim();
    const detailsError = validateMember(name, role, categoryId, sortOrder);
    if (detailsError) return failure(detailsError, 400);

    const imageError = validateCloudinaryMemberImage(body.image_path, body.public_id);
    if (imageError) return failure(imageError, 400);

    await ensureMemberTables();
    const [category] = await executeQuery(
        "SELECT id FROM site_member_categories WHERE id = ?",
        [categoryId]
    );
    if (!category) {
        await deleteCloudinaryAsset(body.public_id).catch((cleanupError) => {
            console.error("Unable to remove a Cloudinary photo for a missing member category:", cleanupError);
        });
        return failure("Member category not found", 404);
    }

    let inserted = false;
    try {
        const memberId = await nextTableId("site_members");
        await pool.execute(
            `INSERT INTO site_members
                (id, category_id, name, designation, image_path, cloudinary_public_id, sort_order, is_active,
                 profile_status, leadership_team, member_since, profession, organization, education,
                 location, about_me, career, journey, club_contributions, member_message)
             VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                memberId, categoryId, name, role, body.image_path, body.public_id, sortOrder,
                String(body.profile_status || "Active Member").trim().slice(0, 80),
                String(body.leadership_team || "").trim().slice(0, 150),
                String(body.member_since || "").trim().slice(0, 80),
                String(body.profession || "").trim().slice(0, 150),
                String(body.organization || "").trim().slice(0, 150),
                String(body.education || "").trim().slice(0, 150),
                String(body.location || "").trim().slice(0, 150),
                String(body.about_me || "").trim(),
                String(body.career || "").trim(),
                String(body.journey || "").trim(),
                String(body.club_contributions || "").trim(),
                String(body.member_message || "").trim(),
            ]
        );
        inserted = true;
        return NextResponse.json({ id: memberId }, { status: 201 });
    } catch (error) {
        if (!inserted) {
            await deleteCloudinaryAsset(body.public_id).catch((cleanupError) => {
                console.error("Unable to remove an unreferenced Cloudinary member photo:", cleanupError);
            });
        }
        throw error;
    }
}

export async function GET(request) {
    const url = new URL(request.url);
    const adminView = url.searchParams.get("admin") === "1";
    const memberId = Number(url.searchParams.get("id"));
    if (adminView && !(await requireAdmin(request))) {
        return failure("Admin access required", 401);
    }

    try {
        await ensureMemberTables();
        if (Number.isSafeInteger(memberId) && memberId > 0) {
            const [member] = await executeQuery(
                `SELECT m.id, m.category_id, m.name, m.designation AS role, m.image_path,
                        m.sort_order, m.is_active, m.profile_status, m.leadership_team,
                        m.member_since, m.profession, m.organization, m.education, m.location,
                        m.about_me, m.career, m.journey, m.club_contributions, m.member_message,
                        c.name AS category_name
                 FROM site_members m
                 JOIN site_member_categories c ON c.id = m.category_id
                 WHERE m.id = ? AND m.is_active = 1 AND c.is_active = 1`,
                [memberId]
            );
            if (!member) return failure("Member not found", 404);
            return NextResponse.json({ member });
        }
        const categories = await getCategories(adminView);
        return NextResponse.json({ categories, directUpload: adminView && Boolean(process.env.VERCEL) });
    } catch (error) {
        console.error("Unable to load members:", error);
        return failure("Unable to load members", 500);
    }
}

export async function POST(request) {
    if (!(await requireAdmin(request))) {
        return failure("Admin access required", 401);
    }

    if (request.headers.get("content-type")?.includes("application/json")) {
        try {
            const body = await request.json();
            if (body.type === "category") {
                const name = String(body.name || "").trim();
                const sortOrder = Number(body.sort_order);
                const detailsError = validateCategory(name, sortOrder);
                if (detailsError) return failure(detailsError, 400);

                await ensureMemberTables();
                const categoryId = await nextTableId("site_member_categories");
                await pool.execute(
                    "INSERT INTO site_member_categories (id, name, sort_order, is_active) VALUES (?, ?, ?, 1)",
                    [categoryId, name, sortOrder]
                );
                await recordAdminAction(request, {
                    action: "create",
                    resource: "member_category",
                    resourceId: categoryId,
                });
                return NextResponse.json({ id: categoryId }, { status: 201 });
            }
            if (body.type === "member") {
                const response = await saveCloudinaryMember(body);
                if (response.status < 400) {
                    await recordAdminAction(request, {
                        action: "create",
                        resource: "member",
                    });
                }
                return response;
            }
            return failure("A valid member or category type is required", 400);
        } catch (error) {
            console.error("Unable to save member data:", error);
            return failure("Unable to save member data", 500);
        }
    }

    let storedImage;
    try {
        const formData = await request.formData();
        const name = String(formData.get("name") || "").trim();
        const role = String(formData.get("role") || "").trim();
        const categoryId = Number(formData.get("category_id"));
        const sortOrder = Number(formData.get("sort_order"));
        const image = formData.get("image");
        const profileStatus = String(formData.get("profile_status") || "Active Member").trim().slice(0, 80);
        const leadershipTeam = String(formData.get("leadership_team") || "").trim().slice(0, 150);
        const memberSince = String(formData.get("member_since") || "").trim().slice(0, 80);
        const profession = String(formData.get("profession") || "").trim().slice(0, 150);
        const organization = String(formData.get("organization") || "").trim().slice(0, 150);
        const education = String(formData.get("education") || "").trim().slice(0, 150);
        const location = String(formData.get("location") || "").trim().slice(0, 150);
        const aboutMe = String(formData.get("about_me") || "").trim();
        const career = String(formData.get("career") || "").trim();
        const journey = String(formData.get("journey") || "").trim();
        const clubContributions = String(formData.get("club_contributions") || "").trim();
        const memberMessage = String(formData.get("member_message") || "").trim();
        const detailsError = validateMember(name, role, categoryId, sortOrder);
        if (detailsError) return failure(detailsError, 400);
        if (!image || typeof image.arrayBuffer !== "function" || image.size === 0) {
            return failure("A member photo is required", 400);
        }
        const imageType = imageTypes.get(image.type);
        if (!imageType || image.size > MAX_IMAGE_SIZE) {
            return failure("Use a JPG, PNG, or WebP member photo smaller than 8 MB", 400);
        }

        const imageBuffer = Buffer.from(await image.arrayBuffer());
        if (!imageType.isValid(imageBuffer)) {
            return failure("The uploaded file does not match its image type", 400);
        }

        await ensureMemberTables();
        const [category] = await executeQuery(
            "SELECT id FROM site_member_categories WHERE id = ?",
            [categoryId]
        );
        if (!category) return failure("Member category not found", 404);

        storedImage = await saveMediaBuffer(imageBuffer, {
            extension: imageType.extension,
            mimeType: image.type,
            localDirectory: "members",
            cloudinaryFolder: process.env.CLOUDINARY_MEMBERS_FOLDER || "afc-members",
        });

        const memberId = await nextTableId("site_members");
        await pool.execute(
            `INSERT INTO site_members
                (id, category_id, name, designation, image_path, cloudinary_public_id, sort_order, is_active,
                 profile_status, leadership_team, member_since, profession, organization, education,
                 location, about_me, career, journey, club_contributions, member_message)
             VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [
                memberId, categoryId, name, role, storedImage.assetPath, storedImage.publicId || null, sortOrder,
                profileStatus, leadershipTeam, memberSince, profession, organization, education,
                location, aboutMe, career, journey, clubContributions, memberMessage,
            ]
        );
        await recordAdminAction(request, {
            action: "create",
            resource: "member",
            resourceId: memberId,
        });
        return NextResponse.json({ id: memberId }, { status: 201 });
    } catch (error) {
        if (storedImage?.filePath) {
            await fs.unlink(storedImage.filePath).catch((cleanupError) => {
                console.error("Unable to remove an unreferenced member photo:", cleanupError);
            });
        } else if (storedImage?.publicId) {
            await deleteCloudinaryAsset(storedImage.publicId).catch((cleanupError) => {
                console.error("Unable to remove an unreferenced Cloudinary member photo:", cleanupError);
            });
        }
        console.error("Unable to save member:", error);
        return failure(error.status ? error.message : "Unable to save member", error.status || 500);
    }
}

export async function PUT(request) {
    if (!(await requireAdmin(request))) {
        return failure("Admin access required", 401);
    }

    try {
        let body;
        if (request.headers.get("content-type")?.includes("application/json")) {
            body = await request.json();
        } else {
            const formData = await request.formData();
            if (formData.get("action") !== "edit") {
                return failure("A valid member edit action is required", 400);
            }
            body = {
                action: "edit",
                type: "member",
                id: formData.get("id"),
                category_id: formData.get("category_id"),
                name: formData.get("name"),
                role: formData.get("role"),
                image: formData.get("image"),
                profile_status: formData.get("profile_status"),
                leadership_team: formData.get("leadership_team"),
                member_since: formData.get("member_since"),
                profession: formData.get("profession"),
                organization: formData.get("organization"),
                education: formData.get("education"),
                location: formData.get("location"),
                about_me: formData.get("about_me"),
                career: formData.get("career"),
                journey: formData.get("journey"),
                club_contributions: formData.get("club_contributions"),
                member_message: formData.get("member_message"),
            };
        }

        if (body.action === "edit") {
            if (body.type !== "member") return failure("Only member profiles can be edited here", 400);
            const response = await updateMemberProfile({
                id: body.id,
                category_id: body.category_id,
                name: body.name,
                role: body.role,
                image: body.image,
                cloudinaryImage: body.image_path
                    ? { image_path: body.image_path, public_id: body.public_id }
                    : null,
                profile: body,
            });
            if (response.status < 400) {
                await recordAdminAction(request, {
                    action: "update",
                    resource: "member",
                    resourceId: body.id,
                });
            }
            return response;
        }

        const { type, id, is_active: isActive, sort_order: sortOrder } = body;
        const recordId = Number(id);
        if (!Number.isSafeInteger(recordId) || recordId < 1) {
            return failure("A valid record id is required", 400);
        }
        if (type !== "category" && type !== "member") {
            return failure("A valid member or category type is required", 400);
        }
        if (typeof isActive !== "boolean" && !validSortOrder(sortOrder)) {
            return failure("Provide a valid active status or display order", 400);
        }

        await ensureMemberTables();
        const table = type === "category" ? "site_member_categories" : "site_members";
        const column = typeof isActive === "boolean" ? "is_active" : "sort_order";
        const value = typeof isActive === "boolean" ? (isActive ? 1 : 0) : sortOrder;
        const result = await executeQuery(
            `UPDATE ${table} SET ${column} = ? WHERE id = ?`,
            [value, recordId]
        );
        if (result.affectedRows === 0) {
            const [record] = await executeQuery(`SELECT id FROM ${table} WHERE id = ?`, [recordId]);
            if (!record) return failure(`${type === "category" ? "Category" : "Member"} not found`, 404);
        }
        await recordAdminAction(request, {
            action: "update",
            resource: type === "category" ? "member_category" : "member",
            resourceId: recordId,
            details: { isActive: typeof isActive === "boolean" ? isActive : undefined },
        });
        return NextResponse.json({ success: true });
    } catch (error) {
        console.error("Unable to update member directory:", error);
        return failure("Unable to update member directory", 500);
    }
}

export async function DELETE(request) {
    if (!(await requireAdmin(request))) {
        return failure("Admin access required", 401);
    }

    try {
        const { type, id } = await request.json();
        const recordId = Number(id);
        if (!Number.isSafeInteger(recordId) || recordId < 1) {
            return failure("A valid record id is required", 400);
        }
        if (type !== "category" && type !== "member") {
            return failure("A valid member or category type is required", 400);
        }

        await ensureMemberTables();
        if (type === "category") {
            const [category] = await executeQuery(
                "SELECT id FROM site_member_categories WHERE id = ?",
                [recordId]
            );
            if (!category) return failure("Category not found", 404);
            const [count] = await executeQuery(
                "SELECT COUNT(*) AS member_count FROM site_members WHERE category_id = ?",
                [recordId]
            );
            if (count.member_count > 0) {
                return failure("Delete or move the members in this category before deleting it", 409);
            }
            await executeQuery("DELETE FROM site_member_categories WHERE id = ?", [recordId]);
            await recordAdminAction(request, {
                action: "delete",
                resource: "member_category",
                resourceId: recordId,
            });
            return NextResponse.json({ success: true });
        }

        const [member] = await executeQuery(
            "SELECT image_path, cloudinary_public_id FROM site_members WHERE id = ?",
            [recordId]
        );
        if (!member) return failure("Member not found", 404);
        await executeQuery("DELETE FROM site_members WHERE id = ?", [recordId]);
        await recordAdminAction(request, {
            action: "delete",
            resource: "member",
            resourceId: recordId,
        });

        if (member.cloudinary_public_id) {
            await deleteCloudinaryAsset(member.cloudinary_public_id);
        } else if (member.image_path) {
            const uploadRoot = path.resolve(process.cwd(), "public", "uploads", "members");
            const imagePath = path.resolve(process.cwd(), "public", member.image_path.replace(/^\/+/, ""));
            if (imagePath.startsWith(`${uploadRoot}${path.sep}`)) {
                await fs.unlink(imagePath).catch((error) => {
                    if (error.code !== "ENOENT") throw error;
                });
            }
        }
        return NextResponse.json({ success: true });
    } catch (error) {
        console.error("Unable to delete member data:", error);
        return failure("Unable to delete member data", 500);
    }
}
