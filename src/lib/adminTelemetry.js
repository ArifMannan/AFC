import { randomInt } from "node:crypto";
import { getToken } from "next-auth/jwt";
import { executeQuery } from "@/lib/db";
import { hasAdminAccess } from "@/lib/authRoles";

let schemaPromise;
let telemetryIdMaxByTable = {};

export async function ensureAdminTelemetryTables() {
    if (!schemaPromise) {
        schemaPromise = (async () => {
            await Promise.all([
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
            ]);

            const idMaxByTable = {};
            for (const table of ["site_page_visits", "site_admin_audit_log"]) {
                const columns = await executeQuery(`SHOW COLUMNS FROM ${table}`);
                const idColumn = columns.find((column) => column.Field === "id");
                if (!idColumn) {
                    throw new Error(`The ${table} table is missing its id column`);
                }
                const idType = String(idColumn.Type).toLowerCase();
                const integerType = /^(tinyint|smallint|mediumint|int|bigint)\b/.exec(idType)?.[1];
                const typeBits = {
                    tinyint: 8,
                    smallint: 16,
                    mediumint: 24,
                    int: 32,
                    bigint: 48,
                }[integerType];
                if (!typeBits) {
                    throw new Error(`The ${table} id column must use an integer type`);
                }
                const unsigned = idType.includes("unsigned");
                const randomBits = Math.min(typeBits - (unsigned ? 0 : 1), 48);
                idMaxByTable[table] = (2 ** randomBits) - 1;
            }
            telemetryIdMaxByTable = idMaxByTable;
        })().catch((error) => {
            schemaPromise = null;
            telemetryIdMaxByTable = {};
            throw error;
        });
    }
    await schemaPromise;
}

async function insertTelemetryRow(table, columns, values) {
    const maxId = telemetryIdMaxByTable[table];
    if (!maxId) {
        throw new Error(`No ID range has been initialized for ${table}`);
    }

    for (let attempt = 0; attempt < 5; attempt += 1) {
        const id = randomInt(1, maxId + 1);
        try {
            await executeQuery(
                `INSERT INTO ${table} (id, ${columns}) VALUES (?, ${values.map(() => "?").join(", ")})`,
                [id, ...values]
            );
            return;
        } catch (error) {
            if (error.code !== "ER_DUP_ENTRY" || attempt === 4) {
                throw error;
            }
        }
    }
}

export async function recordPageVisit(path) {
    await ensureAdminTelemetryTables();
    await insertTelemetryRow("site_page_visits", "path", [path]);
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
        await insertTelemetryRow(
            "site_admin_audit_log",
            "actor_user_id, actor_role, action, resource, resource_id, details",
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
