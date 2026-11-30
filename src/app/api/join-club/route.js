import { getToken } from "next-auth/jwt";
import { recordAdminAction } from "@/lib/adminTelemetry";
import { hasAdminAccess } from "@/lib/authRoles";
import { NextResponse } from "next/server";
import pool, { executeQuery } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const DEFAULT_CONTENT = {
    eyebrow: "Join Club",
    title: "Become a Member",
    description: "Join Adarsha Futanta Club to take part in sports, education, and community activities that help our local youth thrive.",
    benefits: [
        "Take part in club sports and community activities",
        "Support scholarship and youth development programs",
        "Connect with local volunteers and members",
    ],
    button_text: "Send Membership Request",
    is_active: true,
};
const APPLICATION_STATUSES = new Set(["pending", "contacted", "approved", "declined"]);

let schemaPromise;

function failure(message, status) {
    return NextResponse.json({ error: message }, { status });
}

async function requireAdmin(request) {
    const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
    return hasAdminAccess(token?.role);
}

async function ensureJoinClubTables() {
    if (!schemaPromise) {
        schemaPromise = (async () => {
            await executeQuery(`
                CREATE TABLE IF NOT EXISTS site_join_club_content (
                    id TINYINT UNSIGNED NOT NULL,
                    eyebrow VARCHAR(80) NOT NULL,
                    title VARCHAR(180) NOT NULL,
                    description TEXT NOT NULL,
                    benefits_json TEXT NOT NULL,
                    button_text VARCHAR(80) NOT NULL,
                    is_active TINYINT(1) NOT NULL DEFAULT 1,
                    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    PRIMARY KEY (id)
                )
            `);
            await executeQuery(`
                CREATE TABLE IF NOT EXISTS site_membership_applications (
                    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
                    name VARCHAR(150) NOT NULL,
                    email VARCHAR(254) NOT NULL,
                    phone VARCHAR(32) NOT NULL,
                    occupation VARCHAR(120) NULL,
                    message TEXT NULL,
                    status VARCHAR(20) NOT NULL DEFAULT 'pending',
                    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    KEY idx_site_membership_applications_status_date (status, created_at)
                )
            `);

            const [existing] = await executeQuery("SELECT id FROM site_join_club_content WHERE id = 1");
            if (!existing) {
                await executeQuery(
                    `INSERT IGNORE INTO site_join_club_content
                        (id, eyebrow, title, description, benefits_json, button_text, is_active)
                     VALUES (1, ?, ?, ?, ?, ?, 1)`,
                    [
                        DEFAULT_CONTENT.eyebrow,
                        DEFAULT_CONTENT.title,
                        DEFAULT_CONTENT.description,
                        JSON.stringify(DEFAULT_CONTENT.benefits),
                        DEFAULT_CONTENT.button_text,
                    ]
                );
            }
        })().catch((error) => {
            schemaPromise = null;
            throw error;
        });
    }

    await schemaPromise;
}

function parseContent(row) {
    return {
        eyebrow: row.eyebrow,
        title: row.title,
        description: row.description,
        benefits: JSON.parse(row.benefits_json),
        button_text: row.button_text,
        is_active: Boolean(row.is_active),
        updated_at: row.updated_at,
    };
}

function validateContent(input) {
    if (!input || typeof input !== "object" || Array.isArray(input)) {
        return { error: "Join Club content must be a valid object" };
    }

    const content = {
        eyebrow: String(input.eyebrow || "").trim(),
        title: String(input.title || "").trim(),
        description: String(input.description || "").trim(),
        benefits: input.benefits,
        button_text: String(input.button_text || "").trim(),
        is_active: input.is_active,
    };

    if (!content.eyebrow || content.eyebrow.length > 80) {
        return { error: "Section label must be between 1 and 80 characters" };
    }
    if (!content.title || content.title.length > 180) {
        return { error: "Title must be between 1 and 180 characters" };
    }
    if (!content.description || content.description.length > 2000) {
        return { error: "Description must be between 1 and 2000 characters" };
    }
    if (
        !Array.isArray(content.benefits)
        || content.benefits.length > 6
        || content.benefits.some((benefit) => (
            typeof benefit !== "string" || !benefit.trim() || benefit.trim().length > 160
        ))
    ) {
        return { error: "Add up to six benefits, each between 1 and 160 characters" };
    }
    if (!content.button_text || content.button_text.length > 80) {
        return { error: "Button text must be between 1 and 80 characters" };
    }
    if (typeof content.is_active !== "boolean") {
        return { error: "Provide a valid section visibility setting" };
    }

    content.benefits = content.benefits.map((benefit) => benefit.trim());
    return { content };
}

export async function GET(request) {
    const adminView = new URL(request.url).searchParams.get("admin") === "1";
    if (adminView && !(await requireAdmin(request))) {
        return failure("Admin access required", 401);
    }

    try {
        await ensureJoinClubTables();
        const [row] = await executeQuery("SELECT * FROM site_join_club_content WHERE id = 1");
        if (!row) throw new Error("Join Club content row was not initialized");
        const response = { content: parseContent(row) };

        if (adminView) {
            response.applications = await executeQuery(
                `SELECT id, name, email, phone, occupation, message, status, created_at
                 FROM site_membership_applications ORDER BY created_at DESC, id DESC`
            );
        }
        return NextResponse.json(response);
    } catch (error) {
        console.error("Unable to load Join Club content:", error);
        return failure("Unable to load Join Club content", 500);
    }
}

export async function POST(request) {
    try {
        const input = await request.json();
        if (!input || typeof input !== "object" || Array.isArray(input)) {
            return failure("Membership request must be a valid object", 400);
        }
        const name = String(input.name || "").trim();
        const email = String(input.email || "").trim().toLowerCase();
        const phone = String(input.phone || "").trim();
        const occupation = String(input.occupation || "").trim();
        const message = String(input.message || "").trim();

        if (!name || name.length > 150) return failure("Name is required and must be 150 characters or fewer", 400);
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
            return failure("Enter a valid email address", 400);
        }
        if (!/^[+\d()\-\s]{7,32}$/.test(phone)) return failure("Enter a valid phone number", 400);
        if (occupation.length > 120 || message.length > 2000) {
            return failure("Occupation or message is too long", 400);
        }

        await ensureJoinClubTables();
        const [content] = await executeQuery("SELECT is_active FROM site_join_club_content WHERE id = 1");
        if (!content?.is_active) return failure("Membership requests are currently closed", 403);
        await pool.execute(
            `INSERT INTO site_membership_applications (name, email, phone, occupation, message)
             VALUES (?, ?, ?, ?, ?)`,
            [name, email, phone, occupation || null, message || null]
        );
        return NextResponse.json({ success: true }, { status: 201 });
    } catch (error) {
        console.error("Unable to submit a membership application:", error);
        return failure("Unable to submit your membership request", 500);
    }
}

export async function PUT(request) {
    if (!(await requireAdmin(request))) return failure("Admin access required", 401);

    try {
        const input = await request.json();
        if (!input || typeof input !== "object" || Array.isArray(input)) {
            return failure("Join Club update must be a valid object", 400);
        }
        await ensureJoinClubTables();
        if (input.type === "content") {
            const { content, error } = validateContent(input.content);
            if (error) return failure(error, 400);
            await pool.execute(
                `UPDATE site_join_club_content
                 SET eyebrow = ?, title = ?, description = ?, benefits_json = ?, button_text = ?, is_active = ?
                 WHERE id = 1`,
                [
                    content.eyebrow,
                    content.title,
                    content.description,
                    JSON.stringify(content.benefits),
                    content.button_text,
                    content.is_active ? 1 : 0,
                ]
            );
            await recordAdminAction(request, {
                action: "update",
                resource: "join_club_content",
            });
            return NextResponse.json({ success: true });
        }

        if (input.type === "application") {
            const applicationId = Number(input.id);
            if (!Number.isSafeInteger(applicationId) || applicationId < 1) {
                return failure("A valid application is required", 400);
            }
            if (!APPLICATION_STATUSES.has(input.status)) {
                return failure("Choose a valid application status", 400);
            }
            const [result] = await pool.execute(
                "UPDATE site_membership_applications SET status = ? WHERE id = ?",
                [input.status, applicationId]
            );
            if (result.affectedRows === 0) {
                const [application] = await executeQuery(
                    "SELECT id FROM site_membership_applications WHERE id = ?",
                    [applicationId]
                );
                if (!application) return failure("Membership application not found", 404);
            }
            await recordAdminAction(request, {
                action: "update",
                resource: "membership_application",
                resourceId: applicationId,
                details: { status: input.status },
            });
            return NextResponse.json({ success: true });
        }
        return failure("Choose a valid Join Club update type", 400);
    } catch (error) {
        console.error("Unable to update Join Club content:", error);
        return failure("Unable to update Join Club content", 500);
    }
}

export async function DELETE(request) {
    if (!(await requireAdmin(request))) return failure("Admin access required", 401);

    try {
        const input = await request.json();
        if (!input || typeof input !== "object" || Array.isArray(input)) {
            return failure("Membership request must be a valid object", 400);
        }
        const { id } = input;
        const applicationId = Number(id);
        if (!Number.isSafeInteger(applicationId) || applicationId < 1) {
            return failure("A valid application is required", 400);
        }
        await ensureJoinClubTables();
        const [result] = await pool.execute(
            "DELETE FROM site_membership_applications WHERE id = ?",
            [applicationId]
        );
        if (result.affectedRows === 0) return failure("Membership application not found", 404);
        await recordAdminAction(request, {
            action: "delete",
            resource: "membership_application",
            resourceId: applicationId,
        });
        return NextResponse.json({ success: true });
    } catch (error) {
        console.error("Unable to delete membership application:", error);
        return failure("Unable to delete membership application", 500);
    }
}
