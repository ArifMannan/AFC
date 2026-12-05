import bcrypt from "bcrypt";
import { randomInt } from "node:crypto";
import { executeQuery } from "@/lib/db";

let schemaPromise;

function normalizeEmail(value) {
    return typeof value === "string" ? value.trim().toLowerCase() : "";
}

async function insertAuthUser(columns, values, email, { ignoreExistingEmail = false } = {}) {
    for (let attempt = 0; attempt < 5; attempt += 1) {
        const id = randomInt(1, 2 ** 31);
        try {
            await executeQuery(
                `INSERT INTO site_auth_users (id, ${columns})
                 VALUES (?, ${values.map(() => "?").join(", ")})`,
                [id, ...values]
            );
            return id;
        } catch (error) {
            if (error.code !== "ER_DUP_ENTRY") throw error;

            const [existingId] = await executeQuery(
                "SELECT id FROM site_auth_users WHERE id = ?",
                [id]
            );
            if (existingId) continue;

            const [existingEmail] = await executeQuery(
                "SELECT id FROM site_auth_users WHERE email = ?",
                [email]
            );
            if (existingEmail && ignoreExistingEmail) return existingEmail.id;
            throw error;
        }
    }

    throw new Error("Unable to allocate a unique account ID");
}

async function importLegacyUsers() {
    const tables = await executeQuery(
        "SELECT TABLE_NAME FROM information_schema.tables WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users'"
    );
    if (tables.length === 0) return;

    const columns = await executeQuery("SHOW COLUMNS FROM users");
    const availableColumns = new Set(columns.map((column) => column.Field));
    if (!availableColumns.has("email") || !availableColumns.has("password")) return;

    const legacyValue = (column, fallback = "NULL") => (
        availableColumns.has(column) ? `u.\`${column}\`` : fallback
    );
    const name = availableColumns.has("name") ? "LEFT(COALESCE(u.`name`, ''), 150)" : "'Existing member'";
    const profileColumns = [
        ["category", "''", 80],
        ["designation", "NULL", 120],
        ["occupation", "NULL", 150],
        ["phone", "NULL", 32],
        ["blood_group", "NULL", 12],
        ["birthdate", "NULL", null],
        ["present_address", "NULL", 500],
        ["photo_path", "NULL", 500],
    ];
    const targetColumns = profileColumns.map(([column]) => `\`${column}\``);
    const selectValues = profileColumns.map(([column, fallback, maxLength]) => {
        const value = `COALESCE(${legacyValue(column, fallback)}, ${fallback})`;
        return maxLength ? `LEFT(${value}, ${maxLength})` : value;
    });
    const legacyId = availableColumns.has("id") ? "u.`id`" : "NULL";

    await executeQuery(
        `INSERT IGNORE INTO site_auth_users
            (legacy_user_id, name, email, password_hash, role, ${targetColumns.join(", ")})
         SELECT ${legacyId}, ${name}, LOWER(TRIM(u.\`email\`)), u.\`password\`, 'user', ${selectValues.join(", ")}
         FROM users u
         WHERE u.\`email\` IS NOT NULL
           AND TRIM(u.\`email\`) <> ''
           AND CHAR_LENGTH(TRIM(u.\`email\`)) <= 254
           AND u.\`password\` LIKE ?`,
        ["$2%"]
    );
}

async function bootstrapAdmin() {
    const bootstrapEmail = normalizeEmail(process.env.INITIAL_ADMIN_EMAIL);
    const bootstrapPassword = process.env.INITIAL_ADMIN_PASSWORD || "";
    if (!bootstrapEmail && !bootstrapPassword) return;
    if (!bootstrapEmail || !bootstrapPassword) {
        throw new Error("Set both INITIAL_ADMIN_EMAIL and INITIAL_ADMIN_PASSWORD to bootstrap the first admin");
    }
    if (
        !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(bootstrapEmail)
        || bootstrapPassword.length < 12
        || Buffer.byteLength(bootstrapPassword, "utf8") > 72
    ) {
        throw new Error("INITIAL_ADMIN_EMAIL must be valid and INITIAL_ADMIN_PASSWORD must be 12 to 72 bytes");
    }

    const [existingAdmin] = await executeQuery(
        "SELECT id, role FROM site_auth_users WHERE email = ?",
        [bootstrapEmail]
    );
    if (existingAdmin) {
        if (existingAdmin.role === "user") {
            await executeQuery("UPDATE site_auth_users SET role = 'admin' WHERE id = ?", [existingAdmin.id]);
        }
        return;
    }

    const passwordHash = await bcrypt.hash(bootstrapPassword, 12);
    await insertAuthUser(
        "name, email, password_hash, role",
        [
            typeof process.env.INITIAL_ADMIN_NAME === "string" && process.env.INITIAL_ADMIN_NAME.trim()
                ? process.env.INITIAL_ADMIN_NAME.trim().slice(0, 150)
                : "AFC Administrator",
            bootstrapEmail,
            passwordHash,
            "admin",
        ],
        bootstrapEmail,
        { ignoreExistingEmail: true }
    );
}

export async function ensureAuthUsersTable() {
    if (!schemaPromise) {
        schemaPromise = (async () => {
            await executeQuery(`
                CREATE TABLE IF NOT EXISTS site_auth_users (
                    id INT UNSIGNED NOT NULL AUTO_INCREMENT,
                    legacy_user_id INT UNSIGNED NULL,
                    name VARCHAR(150) NOT NULL,
                    email VARCHAR(254) NOT NULL,
                    password_hash VARCHAR(255) NOT NULL,
                    role ENUM('user', 'admin', 'superadmin') NOT NULL DEFAULT 'user',
                    category VARCHAR(80) NOT NULL DEFAULT '',
                    designation VARCHAR(120) NULL,
                    occupation VARCHAR(150) NULL,
                    phone VARCHAR(32) NULL,
                    blood_group VARCHAR(12) NULL,
                    birthdate DATE NULL,
                    present_address VARCHAR(500) NULL,
                    photo_path VARCHAR(500) NULL,
                    cloudinary_public_id VARCHAR(255) NULL,
                    created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                    PRIMARY KEY (id),
                    UNIQUE KEY uq_site_auth_users_email (email),
                    UNIQUE KEY uq_site_auth_users_legacy_id (legacy_user_id),
                    KEY idx_site_auth_users_role (role, id)
                )
            `);
            const columns = await executeQuery("SHOW COLUMNS FROM site_auth_users");
            const roleColumn = columns.find((column) => column.Field === "role");
            if (roleColumn && !String(roleColumn.Type).includes("superadmin")) {
                await executeQuery(
                    "ALTER TABLE site_auth_users MODIFY COLUMN role ENUM('user', 'admin', 'superadmin') NOT NULL DEFAULT 'user'"
                );
            }
            await importLegacyUsers();
            await bootstrapAdmin();
        })().catch((error) => {
            schemaPromise = null;
            throw error;
        });
    }
    await schemaPromise;
}

export async function createAuthUser({
    name,
    email,
    password,
    role = "user",
    category = "",
    designation = null,
    occupation = null,
    phone = null,
    blood_group: bloodGroup = null,
    birthdate = null,
    present_address: presentAddress = null,
    photo_path: photoPath = null,
    cloudinary_public_id: cloudinaryPublicId = null,
}) {
    await ensureAuthUsersTable();
    const passwordHash = await bcrypt.hash(password, 12);
    return insertAuthUser(
        `name, email, password_hash, role, category, designation, occupation, phone,
         blood_group, birthdate, present_address, photo_path, cloudinary_public_id`,
        [
            name,
            normalizeEmail(email),
            passwordHash,
            role,
            category,
            designation,
            occupation,
            phone,
            bloodGroup,
            birthdate,
            presentAddress,
            photoPath,
            cloudinaryPublicId,
        ],
        normalizeEmail(email)
    );
}
