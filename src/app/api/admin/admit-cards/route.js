import { randomInt } from "node:crypto";
import { getToken } from "next-auth/jwt";
import { NextResponse } from "next/server";
import { ensureAdmitCardsTable, parseAdmitCardDocument, replaceAdmitCards } from "@/lib/admitCards";
import { hasAdminAccess } from "@/lib/authRoles";
import { recordAdminAction } from "@/lib/adminTelemetry";
import { ensureAuthUsersTable } from "@/lib/authUsers";
import { executeQuery } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_DOCUMENT_SIZE = 10 * 1024 * 1024;
const CARD_FIELDS = [
    ["roll_no", 80, true],
    ["class_roll", 80, false],
    ["student_name", 180, true],
    ["father_name", 180, false],
    ["mother_name", 180, false],
    ["institute_name", 255, true],
    ["institute_eiin", 32, false],
    ["exam_date_time", 255, false],
    ["exam_center", 255, false],
];

function response(body, status = 200) {
    return NextResponse.json(body, {
        status,
        headers: { "Cache-Control": "no-store, max-age=0" },
    });
}

function validateCardValues(body) {
    const values = {};
    for (const [field, maxLength, required] of CARD_FIELDS) {
        const value = typeof body?.[field] === "string" ? body[field].trim() : "";
        if ((required && !value) || value.length > maxLength) {
            return { error: `Enter a valid ${field.replaceAll("_", " ")}.` };
        }
        values[field] = value || null;
    }
    return { values };
}

async function insertAdmitCard(values) {
    for (let attempt = 0; attempt < 5; attempt += 1) {
        const id = randomInt(1, 2 ** 48);
        try {
            await executeQuery(
                `INSERT INTO site_admit_cards
                    (id, roll_no, class_roll, student_name, father_name, mother_name, institute_name,
                     institute_eiin, exam_date_time, exam_center)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    id,
                    values.roll_no,
                    values.class_roll,
                    values.student_name,
                    values.father_name,
                    values.mother_name,
                    values.institute_name,
                    values.institute_eiin,
                    values.exam_date_time,
                    values.exam_center,
                ]
            );
            return id;
        } catch (error) {
            if (error.code !== "ER_DUP_ENTRY") throw error;

            const [existingId] = await executeQuery(
                "SELECT id FROM site_admit_cards WHERE id = ? LIMIT 1",
                [id]
            );
            if (existingId) continue;
            throw error;
        }
    }

    throw new Error("Unable to allocate a unique admit-card ID");
}

async function requireCurrentAdmin(request) {
    const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
    if (!hasAdminAccess(token?.role) || !Number.isSafeInteger(Number(token.id))) return null;

    await ensureAuthUsersTable();
    const [user] = await executeQuery(
        "SELECT id, role FROM site_auth_users WHERE id = ? LIMIT 1",
        [Number(token.id)]
    );
    return user && hasAdminAccess(user.role) ? user : null;
}

export async function POST(request) {
    try {
        const admin = await requireCurrentAdmin(request);
        if (!admin) return response({ error: "Admin access required" }, 401);

        if (request.headers.get("content-type")?.includes("application/json")) {
            const body = await request.json();
            const { values, error } = validateCardValues(body);
            if (error) return response({ error }, 400);

            await ensureAdmitCardsTable();
            const id = await insertAdmitCard(values);
            await recordAdminAction(request, {
                action: "create",
                resource: "admit_card",
                resourceId: id,
            });
            return response({ id }, 201);
        }

        const formData = await request.formData();
        const document = formData.get("document");
        if (!document || typeof document.arrayBuffer !== "function") {
            return response({ error: "Choose the AFCS admit-card Word document." }, 400);
        }
        if (!document.name?.toLowerCase().endsWith(".docx") || document.size > MAX_DOCUMENT_SIZE) {
            return response({ error: "Upload a .docx file up to 10 MB." }, 400);
        }

        const buffer = Buffer.from(await document.arrayBuffer());
        if (buffer.length < 4 || buffer[0] !== 0x50 || buffer[1] !== 0x4b) {
            return response({ error: "The uploaded file is not a valid .docx document." }, 400);
        }

        const { cards, skipped } = parseAdmitCardDocument(buffer);
        await replaceAdmitCards(cards);
        await recordAdminAction(request, {
            action: "replace",
            resource: "admit_cards",
            details: { imported: cards.length, skipped },
        });
        return response({ imported: cards.length, skipped });
    } catch (error) {
        if (error.status === 400) return response({ error: error.message }, 400);
        if (error instanceof SyntaxError) return response({ error: "Invalid request data." }, 400);
        if (error.code === "ER_DUP_ENTRY") {
            return response({ error: "That roll number is already assigned to another student." }, 409);
        }
        console.error("Unable to import admit-card document:", error);
        return response({ error: "Unable to import admit cards. Check the database connection and try again." }, 500);
    }
}

export async function GET(request) {
    try {
        const admin = await requireCurrentAdmin(request);
        if (!admin) return response({ error: "Admin access required" }, 401);

        await ensureAdmitCardsTable();
        const searchParams = new URL(request.url).searchParams;
        const requestedPage = Number.parseInt(searchParams.get("page") || "1", 10);
        const requestedPageSize = Number.parseInt(searchParams.get("pageSize") || "10", 10);
        const page = Number.isSafeInteger(requestedPage) && requestedPage > 0
            ? Math.min(requestedPage, 1000000)
            : 1;
        const pageSize = Number.isSafeInteger(requestedPageSize)
            ? Math.min(Math.max(requestedPageSize, 1), 100)
            : 10;
        const query = (searchParams.get("q") || "").trim().slice(0, 180);
        const where = query
            ? `WHERE roll_no LIKE ? OR class_roll LIKE ? OR student_name LIKE ?
               OR father_name LIKE ? OR mother_name LIKE ? OR institute_name LIKE ?
               OR institute_eiin LIKE ? OR exam_center LIKE ? OR exam_date_time LIKE ?`
            : "";
        const searchValues = query ? Array(9).fill(`%${query}%`) : [];
        const [countRows, cards] = await Promise.all([
            executeQuery(`SELECT COUNT(*) AS count FROM site_admit_cards ${where}`, searchValues),
            executeQuery(
                `SELECT id, roll_no, class_roll, student_name, father_name, mother_name, institute_name,
                        institute_eiin, exam_date_time, exam_center
                 FROM site_admit_cards ${where}
                 ORDER BY CAST(roll_no AS UNSIGNED) DESC, roll_no DESC, id DESC
                 LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
                searchValues
            ),
        ]);
        return response({ count: Number(countRows[0].count), cards, page, pageSize });
    } catch (error) {
        console.error("Unable to load admit-card import status:", error);
        return response({ error: "Unable to load admit-card import status." }, 500);
    }
}

export async function PATCH(request) {
    try {
        const admin = await requireCurrentAdmin(request);
        if (!admin) return response({ error: "Admin access required" }, 401);

        const body = await request.json();
        const id = Number(body?.id);
        if (!Number.isSafeInteger(id) || id < 1) {
            return response({ error: "Choose a valid admit card to update." }, 400);
        }

        const { values, error } = validateCardValues(body);
        if (error) return response({ error }, 400);

        await ensureAdmitCardsTable();
        await executeQuery(
            `UPDATE site_admit_cards
             SET roll_no = ?, class_roll = ?, student_name = ?, father_name = ?, mother_name = ?,
                 institute_name = ?, institute_eiin = ?, exam_date_time = ?, exam_center = ?
             WHERE id = ?`,
            [
                values.roll_no,
                values.class_roll,
                values.student_name,
                values.father_name,
                values.mother_name,
                values.institute_name,
                values.institute_eiin,
                values.exam_date_time,
                values.exam_center,
                id,
            ]
        );
        const [updatedCard] = await executeQuery(
            `SELECT id, roll_no, class_roll, student_name, father_name, mother_name, institute_name,
                    institute_eiin, exam_date_time, exam_center
             FROM site_admit_cards WHERE id = ? LIMIT 1`,
            [id]
        );
        if (!updatedCard) return response({ error: "Admit card not found." }, 404);
        await recordAdminAction(request, {
            action: "update",
            resource: "admit_card",
            resourceId: id,
            details: { fields: Object.keys(values) },
        });
        return response({ card: updatedCard });
    } catch (error) {
        if (error instanceof SyntaxError) return response({ error: "Invalid request data." }, 400);
        if (error.code === "ER_DUP_ENTRY") {
            return response({ error: "That roll number is already assigned to another student." }, 409);
        }
        console.error("Unable to update admit card:", error);
        return response({ error: "Unable to update this admit card." }, 500);
    }
}

export async function DELETE(request) {
    try {
        const admin = await requireCurrentAdmin(request);
        if (!admin) return response({ error: "Admin access required" }, 401);

        const body = await request.json();
        const id = Number(body?.id);
        if (!Number.isSafeInteger(id) || id < 1) {
            return response({ error: "Choose a valid admit card to delete." }, 400);
        }

        await ensureAdmitCardsTable();
        const [card] = await executeQuery(
            "SELECT id FROM site_admit_cards WHERE id = ? LIMIT 1",
            [id]
        );
        if (!card) return response({ error: "Admit card not found." }, 404);

        await executeQuery("DELETE FROM site_admit_cards WHERE id = ?", [id]);
        await recordAdminAction(request, {
            action: "delete",
            resource: "admit_card",
            resourceId: id,
        });
        return response({ success: true });
    } catch (error) {
        if (error instanceof SyntaxError) return response({ error: "Invalid request data." }, 400);
        console.error("Unable to delete admit card:", error);
        return response({ error: "Unable to delete this admit card." }, 500);
    }
}
