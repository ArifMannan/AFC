import { getToken } from "next-auth/jwt";
import { NextResponse } from "next/server";
import { ensureAuthUsersTable } from "@/lib/authUsers";
import { ensureAdminTelemetryTables } from "@/lib/adminTelemetry";
import { executeQuery } from "@/lib/db";
import { isSuperAdmin } from "@/lib/authRoles";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function response(body, status = 200) {
    return NextResponse.json(body, {
        status,
        headers: { "Cache-Control": "no-store, max-age=0" },
    });
}

async function isCurrentSuperAdmin(request) {
    const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
    const id = Number(token?.id);
    if (!isSuperAdmin(token?.role) || !Number.isSafeInteger(id) || id < 1) return false;

    await ensureAuthUsersTable();
    const [user] = await executeQuery(
        "SELECT role FROM site_auth_users WHERE id = ? LIMIT 1",
        [id]
    );
    return user?.role === "superadmin";
}

export async function GET(request) {
    try {
        if (!(await isCurrentSuperAdmin(request))) {
            return response({ error: "Superadmin access required." }, 403);
        }
        await ensureAdminTelemetryTables();

        const searchParams = new URL(request.url).searchParams;
        const requestedPage = Number.parseInt(searchParams.get("page") || "1", 10);
        const requestedPageSize = Number.parseInt(searchParams.get("pageSize") || "20", 10);
        const page = Number.isSafeInteger(requestedPage) && requestedPage > 0
            ? Math.min(requestedPage, 1000000)
            : 1;
        const pageSize = Number.isSafeInteger(requestedPageSize)
            ? Math.min(Math.max(requestedPageSize, 1), 100)
            : 20;
        const query = (searchParams.get("q") || "").trim().slice(0, 120);
        const where = query
            ? `WHERE audit.action LIKE ? OR audit.resource LIKE ? OR audit.actor_role LIKE ?
               OR audit.resource_id LIKE ? OR actor.name LIKE ? OR actor.email LIKE ?`
            : "";
        const values = query ? Array(6).fill(`%${query}%`) : [];
        const from = `FROM site_admin_audit_log audit
                      LEFT JOIN site_auth_users actor ON actor.id = audit.actor_user_id`;
        const [countRows, rows] = await Promise.all([
            executeQuery(`SELECT COUNT(*) AS count ${from} ${where}`, values),
            executeQuery(
                `SELECT audit.id, audit.actor_user_id, actor.name AS actor_name, actor.email AS actor_email,
                        audit.actor_role, audit.action, audit.resource, audit.resource_id, audit.details,
                        audit.created_at
                 ${from} ${where}
                 ORDER BY audit.created_at DESC, audit.id DESC
                 LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}`,
                values
            ),
        ]);
        const events = rows.map((row) => ({
            ...row,
            details: row.details ? JSON.parse(row.details) : null,
        }));
        return response({ events, count: Number(countRows[0].count) || 0, page, pageSize });
    } catch (error) {
        console.error("Unable to load admin audit log:", error);
        return response({ error: "Unable to load the audit log." }, 500);
    }
}
