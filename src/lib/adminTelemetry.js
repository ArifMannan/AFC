import { getToken } from "next-auth/jwt";
import { executeQuery } from "@/lib/db";
import { hasAdminAccess } from "@/lib/authRoles";

let schemaPromise;

export async function ensureAdminTelemetryTables() {
    if (!schemaPromise) {
        schemaPromise = Promise.all([
            executeQuery(`
                CREATE TABLE IF NOT EXISTS site_page_visits (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    path VARCHAR(255) NOT NULL,
                    visited_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    KEY idx_site_page_visits_time (visited_at),
                    KEY idx_site_page_visits_path_time (path, visited_at)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            `),
            executeQuery(`
                CREATE TABLE IF NOT EXISTS site_admin_audit_log (
                    id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                    actor_user_id INT UNSIGNED NOT NULL,
                    actor_role VARCHAR(16) NOT NULL,
                    action VARCHAR(40) NOT NULL,
                    resource VARCHAR(80) NOT NULL,
                    resource_id VARCHAR(120) NULL,
                    details TEXT NULL,
                    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    KEY idx_site_admin_audit_time (created_at),
                    KEY idx_site_admin_audit_actor_time (actor_user_id, created_at)
                ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
            `),
        ]).catch((error) => {
            schemaPromise = null;
            throw error;
        });
    }
    await schemaPromise;
}

export async function recordPageVisit(path) {
    await ensureAdminTelemetryTables();
    await executeQuery("INSERT INTO site_page_visits (path) VALUES (?)", [path]);
}

export async function recordAdminAction(request, { action, resource, resourceId = null, details = null }) {
    try {
        const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
        const actorId = Number(token?.id);
        if (
            !hasAdminAccess(token?.role)
            || !Number.isSafeInteger(actorId)
            || actorId < 1
            || !action
            || !resource
        ) {
            throw new Error("Unable to identify the authorized admin actor for audit logging");
        }

        await ensureAdminTelemetryTables();
        const serializedDetails = details ? JSON.stringify(details).slice(0, 2000) : null;
        await executeQuery(
            `INSERT INTO site_admin_audit_log
                (actor_user_id, actor_role, action, resource, resource_id, details)
             VALUES (?, ?, ?, ?, ?, ?)`,
            [
                actorId,
                token.role,
                String(action).slice(0, 40),
                String(resource).slice(0, 80),
                resourceId === null ? null : String(resourceId).slice(0, 120),
                serializedDetails,
            ]
        );
        return true;
    } catch (error) {
        console.error("Unable to record admin audit action:", error);
        return false;
    }
}
