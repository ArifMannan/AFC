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

        const [summaryRows, pages] = await Promise.all([
            executeQuery(`
                SELECT COUNT(*) AS total,
                       SUM(CASE WHEN visited_at >= CURRENT_DATE() THEN 1 ELSE 0 END) AS today,
                       SUM(CASE WHEN visited_at >= DATE_SUB(NOW(), INTERVAL 30 DAY) THEN 1 ELSE 0 END) AS last30Days
                FROM site_page_visits
            `),
            executeQuery(`
                SELECT path, COUNT(*) AS views
                FROM site_page_visits
                WHERE visited_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)
                GROUP BY path
                ORDER BY views DESC, path ASC
                LIMIT 10
            `),
        ]);
        const summary = summaryRows[0];
        return response({
            totalPageViews: Number(summary.total) || 0,
            todayPageViews: Number(summary.today) || 0,
            last30DaysPageViews: Number(summary.last30Days) || 0,
            popularPages: pages.map((page) => ({ ...page, views: Number(page.views) || 0 })),
        });
    } catch (error) {
        console.error("Unable to load visitor analytics:", error);
        return response({ error: "Unable to load visitor analytics." }, 500);
    }
}
