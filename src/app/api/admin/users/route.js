import { getToken } from "next-auth/jwt";
import { NextResponse } from "next/server";
import { isSuperAdmin } from "@/lib/authRoles";
import { recordAdminAction } from "@/lib/adminTelemetry";
import { createAuthUser, ensureAuthUsersTable } from "@/lib/authUsers";
import { executeQuery } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(body, status = 200) {
    return NextResponse.json(body, {
        status,
        headers: { "Cache-Control": "no-store, max-age=0" },
    });
}

function failure(message, status) {
    return json({ error: message }, status);
}

async function requireCurrentSuperAdmin(request) {
    const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
    if (!isSuperAdmin(token?.role) || !Number.isSafeInteger(Number(token.id))) return null;

    await ensureAuthUsersTable();
    const [user] = await executeQuery(
        "SELECT id, role FROM site_auth_users WHERE id = ? LIMIT 1",
        [Number(token.id)]
    );
    return user?.role === "superadmin" ? user : null;
}

export async function GET(request) {
    try {
        const superAdmin = await requireCurrentSuperAdmin(request);
        if (!superAdmin) return failure("Superadmin access required", 403);

        const searchParams = new URL(request.url).searchParams;
        const requestedPage = Number.parseInt(searchParams.get("page") || "1", 10);
        const requestedPageSize = Number.parseInt(searchParams.get("pageSize") || "10", 10);
        const page = Number.isSafeInteger(requestedPage) && requestedPage > 0
            ? Math.min(requestedPage, 1000000)
            : 1;
        const pageSize = Number.isSafeInteger(requestedPageSize)
            ? Math.min(Math.max(requestedPageSize, 1), 100)
            : 10;
        const query = (searchParams.get("q") || "").trim().slice(0, 254);
        const where = query
            ? "WHERE name LIKE ? OR email LIKE ? OR category LIKE ? OR phone LIKE ?"
            : "";
        const searchValues = query ? Array(4).fill(`%${query}%`) : [];
        const [countRows, users] = await Promise.all([
            executeQuery(`SELECT COUNT(*) AS count FROM site_auth_users ${where}`, searchValues),
            executeQuery(
                `SELECT id, name, email, role, category, designation, occupation, phone, blood_group,
                        birthdate, present_address, created_at
                 FROM site_auth_users ${where}
                 ORDER BY created_at DESC, id DESC
                 LIMIT ? OFFSET ?`,
                [...searchValues, pageSize, (page - 1) * pageSize]
            ),
        ]);
        return json({ users, count: Number(countRows[0].count), page, pageSize });
    } catch (error) {
        console.error("Unable to load account list:", error);
        return failure("Unable to load accounts", 500);
    }
}

export async function POST(request) {
    try {
        const superAdmin = await requireCurrentSuperAdmin(request);
        if (!superAdmin) return failure("Superadmin access required", 403);

        const body = await request.json();
        const name = typeof body.name === "string" ? body.name.trim() : "";
        const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
        const password = typeof body.password === "string" ? body.password : "";
        const role = body.role;

        if (!name || name.length > 150) {
            return failure("Name is required and must be 150 characters or fewer", 400);
        }
        if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return failure("Enter a valid email address", 400);
        }
        if (password.length < 8 || Buffer.byteLength(password, "utf8") > 72) {
            return failure("Password must be at least 8 characters and no more than 72 bytes", 400);
        }
        if (!["user", "admin", "superadmin"].includes(role)) {
            return failure("Choose a valid account role", 400);
        }

        const id = await createAuthUser({ name, email, password, role });
        await recordAdminAction(request, {
            action: "create",
            resource: "user_account",
            resourceId: id,
            details: { role },
        });
        return json({ id, name, email, role }, 201);
    } catch (error) {
        if (error.code === "ER_DUP_ENTRY") {
            return failure("An account with this email already exists", 409);
        }
        console.error("Unable to create account from admin:", error);
        return failure("Unable to create account", 500);
    }
}

export async function PATCH(request) {
    try {
        const superAdmin = await requireCurrentSuperAdmin(request);
        if (!superAdmin) return failure("Superadmin access required", 403);

        const body = await request.json();
        const id = Number(body?.id);
        const name = typeof body.name === "string" ? body.name.trim() : "";
        const email = typeof body.email === "string" ? body.email.trim().toLowerCase() : "";
        const role = body.role;
        const category = typeof body.category === "string" ? body.category.trim() : "";
        const designation = typeof body.designation === "string" ? body.designation.trim() : "";
        const occupation = typeof body.occupation === "string" ? body.occupation.trim() : "";
        const phone = typeof body.phone === "string" ? body.phone.trim() : "";
        const bloodGroup = typeof body.blood_group === "string" ? body.blood_group.trim() : "";
        const birthdateValue = typeof body.birthdate === "string" ? body.birthdate.trim() : "";
        const presentAddress = typeof body.present_address === "string" ? body.present_address.trim() : "";

        if (!Number.isSafeInteger(id) || id < 1) return failure("Choose a valid account to update", 400);
        if (!name || name.length > 150) return failure("Name is required and must be 150 characters or fewer", 400);
        if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            return failure("Enter a valid email address", 400);
        }
        if (!["user", "admin", "superadmin"].includes(role)) {
            return failure("Choose a valid account role", 400);
        }
        if (Number(superAdmin.id) === id && role !== "superadmin") {
            return failure("You cannot remove your own superadmin access", 400);
        }
        if (
            category.length > 80
            || designation.length > 120
            || occupation.length > 150
            || phone.length > 32
            || bloodGroup.length > 12
            || presentAddress.length > 500
        ) {
            return failure("One or more profile fields exceed the allowed length", 400);
        }
        if (phone && !/^\+?[0-9]{10,15}$/.test(phone)) return failure("Enter a valid phone number", 400);

        let birthdate = null;
        if (birthdateValue) {
            if (!/^\d{4}-\d{2}-\d{2}$/.test(birthdateValue)) return failure("Enter a valid birthdate", 400);
            const parsedDate = new Date(`${birthdateValue}T00:00:00.000Z`);
            if (Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== birthdateValue) {
                return failure("Enter a valid birthdate", 400);
            }
            birthdate = birthdateValue;
        }

        await executeQuery(
            `UPDATE site_auth_users
             SET name = ?, email = ?, role = ?, category = ?, designation = ?, occupation = ?,
                 phone = ?, blood_group = ?, birthdate = ?, present_address = ?
             WHERE id = ?`,
            [
                name,
                email,
                role,
                category,
                designation || null,
                occupation || null,
                phone || null,
                bloodGroup || null,
                birthdate,
                presentAddress || null,
                id,
            ]
        );
        const [user] = await executeQuery(
            `SELECT id, name, email, role, category, designation, occupation, phone, blood_group,
                    birthdate, present_address, created_at
             FROM site_auth_users WHERE id = ? LIMIT 1`,
            [id]
        );
        if (!user) return failure("Account not found", 404);
        await recordAdminAction(request, {
            action: "update",
            resource: "user_account",
            resourceId: id,
            details: { role, fields: ["name", "email", "role", "profile"] },
        });
        return json({ user });
    } catch (error) {
        if (error instanceof SyntaxError) return failure("Invalid account data", 400);
        if (error.code === "ER_DUP_ENTRY") return failure("An account with this email already exists", 409);
        console.error("Unable to update account:", error);
        return failure("Unable to update account", 500);
    }
}
