import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { executeQuery } from "@/lib/db";

const CHALLENGE_TTL_SECONDS = 180;
let tablePromise;

function getSecret() {
    const secret = process.env.NEXTAUTH_SECRET;
    if (!secret) throw new Error("NEXTAUTH_SECRET is required for admit-card verification.");
    return secret;
}

function sign(payload) {
    return createHmac("sha256", getSecret()).update(payload).digest("base64url");
}

function decodeChallenge(token) {
    if (typeof token !== "string" || token.length > 512) return null;

    const [payload, signature, extra] = token.split(".");
    if (!payload || !signature || extra !== undefined) return null;

    const expected = Buffer.from(sign(payload), "base64url");
    const provided = Buffer.from(signature, "base64url");
    if (expected.length !== provided.length || !timingSafeEqual(expected, provided)) return null;

    let data;
    try {
        data = JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
    } catch {
        return null;
    }

    const now = Math.floor(Date.now() / 1000);
    if (
        !Number.isInteger(data.a)
        || data.a < 2
        || data.a > 9
        || !Number.isInteger(data.b)
        || data.b < 2
        || data.b > 9
        || typeof data.n !== "string"
        || !/^[a-f0-9]{32}$/.test(data.n)
        || !Number.isInteger(data.iat)
        || !Number.isInteger(data.exp)
        || data.iat > now + 10
        || data.exp <= now
        || data.exp - data.iat !== CHALLENGE_TTL_SECONDS
    ) {
        return null;
    }

    return data;
}

async function ensureChallengeTable() {
    if (!tablePromise) {
        tablePromise = executeQuery(`
            CREATE TABLE IF NOT EXISTS site_admit_card_math_challenges (
                token_hash CHAR(64) CHARACTER SET ascii COLLATE ascii_bin NOT NULL,
                expires_at DATETIME NOT NULL,
                consumed_at DATETIME NULL,
                PRIMARY KEY (token_hash),
                KEY idx_site_admit_card_math_expiry (expires_at)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `).catch((error) => {
            tablePromise = null;
            throw error;
        });
    }
    await tablePromise;
}

function hashToken(token) {
    return createHash("sha256").update(token).digest("hex");
}

export async function createAdmitCardMathChallenge() {
    await ensureChallengeTable();
    await executeQuery("DELETE FROM site_admit_card_math_challenges WHERE expires_at < UTC_TIMESTAMP()");

    const a = randomInt(2, 10);
    const b = randomInt(2, 10);
    const issuedAt = Math.floor(Date.now() / 1000);
    const payload = Buffer.from(JSON.stringify({
        a,
        b,
        iat: issuedAt,
        exp: issuedAt + CHALLENGE_TTL_SECONDS,
        n: randomBytes(16).toString("hex"),
    })).toString("base64url");
    const token = `${payload}.${sign(payload)}`;

    await executeQuery(
        `INSERT INTO site_admit_card_math_challenges (token_hash, expires_at)
         VALUES (?, DATE_ADD(UTC_TIMESTAMP(), INTERVAL ? SECOND))`,
        [hashToken(token), CHALLENGE_TTL_SECONDS]
    );

    return { question: `${a} + ${b} = ?`, token };
}

export async function consumeAdmitCardMathChallenge(token) {
    const challenge = decodeChallenge(token);
    if (!challenge) return null;

    await ensureChallengeTable();
    const result = await executeQuery(
        `UPDATE site_admit_card_math_challenges
         SET consumed_at = UTC_TIMESTAMP()
         WHERE token_hash = ?
           AND consumed_at IS NULL
           AND expires_at > UTC_TIMESTAMP()`,
        [hashToken(token)]
    );

    return result.affectedRows === 1 ? challenge.a + challenge.b : null;
}
