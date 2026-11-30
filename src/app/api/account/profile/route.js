import { getToken } from "next-auth/jwt";
import { NextResponse } from "next/server";
import bcrypt from "bcrypt";
import { hasAdminAccess } from "@/lib/authRoles";
import { recordAdminAction } from "@/lib/adminTelemetry";
import { ensureAuthUsersTable } from "@/lib/authUsers";
import { executeQuery } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function json(body, status = 200) {
    return NextResponse.json(body, {
        status,
        headers: { "Cache-Control": "no-store, max-age=0" },
    });
}

function text(value) {
    return typeof value === "string" ? value.trim() : "";
}

async function getAccount(request) {
    const token = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
    const id = Number(token?.id);
    if (!Number.isSafeInteger(id) || id < 1) return null;

    await ensureAuthUsersTable();
    const [account] = await executeQuery(
        `SELECT id, name, email, password_hash, role, category, designation, occupation, phone,
                blood_group, birthdate, present_address
         FROM site_auth_users WHERE id = ? LIMIT 1`,
        [id]
    );
    return account || null;
}

function validBirthdate(value) {
    if (!value) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
    const date = new Date(`${value}T00:00:00.000Z`);
    return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
        ? value
        : undefined;
}

export async function GET(request) {
    try {
        const account = await getAccount(request);
        if (!account) return json({ error: "Sign in to view your profile." }, 401);

        delete account.password_hash;
        return json({ profile: account });
    } catch (error) {
        console.error("Unable to load account profile:", error);
        return json({ error: "Unable to load your profile." }, 500);
    }
}

export async function PATCH(request) {
    try {
        const account = await getAccount(request);
        if (!account) return json({ error: "Sign in to update your profile." }, 401);

        const body = await request.json();
        if (!body || typeof body !== "object" || Array.isArray(body)) {
            return json({ error: "Invalid profile data." }, 400);
        }

        const profileFields = [
            "name", "email", "category", "designation", "occupation",
            "phone", "blood_group", "birthdate", "present_address",
        ];
        const hasProfileUpdate = profileFields.some((field) => Object.prototype.hasOwnProperty.call(body, field));
        const currentPassword = typeof body.currentPassword === "string" ? body.currentPassword : "";
        const newPassword = typeof body.newPassword === "string" ? body.newPassword : "";
        const wantsPasswordChange = newPassword.length > 0;
        if (!hasProfileUpdate && !wantsPasswordChange) {
            return json({ error: "There are no profile changes to save." }, 400);
        }

        let profile = null;
        if (hasProfileUpdate) {
            const name = text(body.name);
            const email = text(body.email).toLowerCase();
            const category = text(body.category);
            const designation = text(body.designation);
            const occupation = text(body.occupation);
            const phone = text(body.phone);
            const bloodGroup = text(body.blood_group);
            const presentAddress = text(body.present_address);
            const birthdate = validBirthdate(text(body.birthdate));

            if (!name || name.length > 150) {
                return json({ error: "Name is required and must be 150 characters or fewer." }, 400);
            }
            if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
                return json({ error: "Enter a valid email address." }, 400);
            }
            if (
                category.length > 80
                || designation.length > 120
                || occupation.length > 150
                || phone.length > 32
                || bloodGroup.length > 12
                || presentAddress.length > 500
            ) {
                return json({ error: "One or more profile fields exceed the allowed length." }, 400);
            }
            if (phone && !/^\+?[0-9]{10,15}$/.test(phone)) {
                return json({ error: "Enter a valid phone number." }, 400);
            }
            if (birthdate === undefined) return json({ error: "Enter a valid birthdate." }, 400);
            profile = {
                name,
                email,
                category,
                designation: designation || null,
                occupation: occupation || null,
                phone: phone || null,
                blood_group: bloodGroup || null,
                birthdate,
                present_address: presentAddress || null,
            };
        }

        if (wantsPasswordChange && (
            newPassword.length < 8 || Buffer.byteLength(newPassword, "utf8") > 72
        )) {
            return json({ error: "New password must be at least 8 characters and no more than 72 bytes." }, 400);
        }
        const emailChanged = profile && profile.email !== account.email;
        if (wantsPasswordChange || emailChanged) {
            if (!currentPassword || !(await bcrypt.compare(currentPassword, account.password_hash))) {
                return json({ error: "Enter your current password to confirm this change." }, 400);
            }
        }

        const assignments = [];
        const values = [];
        if (profile) {
            assignments.push(
                "name = ?", "email = ?", "category = ?", "designation = ?", "occupation = ?",
                "phone = ?", "blood_group = ?", "birthdate = ?", "present_address = ?"
            );
            values.push(
                profile.name,
                profile.email,
                profile.category,
                profile.designation,
                profile.occupation,
                profile.phone,
                profile.blood_group,
                profile.birthdate,
                profile.present_address
            );
        }
        if (wantsPasswordChange) {
            assignments.push("password_hash = ?");
            values.push(await bcrypt.hash(newPassword, 12));
        }

        await executeQuery(
            `UPDATE site_auth_users SET ${assignments.join(", ")} WHERE id = ?`,
            [...values, account.id]
        );
        const [updatedAccount] = await executeQuery(
            `SELECT id, name, email, role, category, designation, occupation, phone, blood_group,
                    birthdate, present_address
             FROM site_auth_users WHERE id = ? LIMIT 1`,
            [account.id]
        );
        if (hasAdminAccess(account.role)) {
            await recordAdminAction(request, {
                action: wantsPasswordChange ? "change_password" : "update_profile",
                resource: "admin_account",
                resourceId: account.id,
                details: { profileUpdated: Boolean(profile), passwordChanged: wantsPasswordChange },
            });
        }
        return json({ profile: updatedAccount });
    } catch (error) {
        if (error instanceof SyntaxError) return json({ error: "Invalid profile data." }, 400);
        if (error.code === "ER_DUP_ENTRY") return json({ error: "An account with this email already exists." }, 409);
        console.error("Unable to update account profile:", error);
        return json({ error: "Unable to update your profile." }, 500);
    }
}
