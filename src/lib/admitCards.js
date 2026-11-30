import { JSDOM } from "jsdom";
import { unzipSync } from "fflate";
import { executeQuery, default as pool } from "@/lib/db";

const WORD_NAMESPACE = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const MAX_DOCUMENT_XML_SIZE = 30 * 1024 * 1024;
const FIELD_LABELS = [
    { key: "studentName", pattern: /Name\s+of\s+Student\s*:?/gi },
    { key: "fatherName", pattern: /Father[\u2019']s\s+Name\s*:?/gi },
    { key: "motherName", pattern: /Mother[\u2019']s\s+Name\s*:?/gi },
    { key: "instituteName", pattern: /Name\s+of\s+Institute\s*:?/gi },
    { key: "instituteEiin", pattern: /Institute\s+EIIN\s+No\.?\s*:?/gi },
    { key: "examDateTime", pattern: /Exam\s+Date\s*&\s*Time\s*:?/gi },
    { key: "examCenter", pattern: /Exam\s+Center\s*:?/gi },
    { key: "rollNo", pattern: /Roll\s+No\.?\s*:?/gi },
];

let schemaPromise;

function documentError(message) {
    const error = new Error(message);
    error.status = 400;
    return error;
}

function cleanValue(value) {
    return value
        .replace(/[\u00a0\u200b\u200c\u200d\ufeff]/g, " ")
        .replace(/\s+/g, " ")
        .replace(/^[\s:：|;,.-]+|[\s|;,.-]+$/g, "")
        .trim();
}

function readTable(table) {
    const text = Array.from(table.getElementsByTagNameNS(WORD_NAMESPACE, "t"))
        .map((node) => node.textContent || "")
        .join("");
    const matches = [];

    for (const field of FIELD_LABELS) {
        field.pattern.lastIndex = 0;
        let match;
        while ((match = field.pattern.exec(text)) !== null) {
            matches.push({
                key: field.key,
                start: match.index,
                end: match.index + match[0].length,
            });
        }
    }

    matches.sort((left, right) => left.start - right.start);
    if (!matches.some((match) => match.key === "rollNo")) return null;

    const values = {};
    for (const field of FIELD_LABELS) {
        values[field.key] = "";
        for (const label of matches.filter((match) => match.key === field.key)) {
            const nextLabel = matches.find((match) => match.start >= label.end);
            const value = cleanValue(text.slice(label.end, nextLabel ? nextLabel.start : text.length));
            if (value) {
                values[field.key] = value;
                break;
            }
        }
    }

    return values;
}

export function parseAdmitCardDocument(buffer) {
    let files;
    try {
        files = unzipSync(new Uint8Array(buffer), {
            filter: (file) => file.name === "word/document.xml",
        });
    } catch {
        throw documentError("The uploaded file is not a readable Word document.");
    }

    const documentXml = files["word/document.xml"];
    if (!documentXml || documentXml.byteLength > MAX_DOCUMENT_XML_SIZE) {
        throw documentError("The Word document is missing its content or is too large to import.");
    }

    let document;
    try {
        document = new JSDOM(new TextDecoder().decode(documentXml), { contentType: "text/xml" }).window.document;
    } catch {
        throw documentError("The Word document contains invalid XML.");
    }

    const cards = [];
    let skipped = 0;
    const tables = Array.from(document.getElementsByTagNameNS(WORD_NAMESPACE, "tbl"));
    for (const table of tables) {
        const card = readTable(table);
        if (!card) continue;

        if (
            card.rollNo.length > 80
            || card.studentName.length > 180
            || card.fatherName.length > 180
            || card.motherName.length > 180
            || card.instituteName.length > 255
            || card.instituteEiin.length > 32
            || card.examDateTime.length > 255
            || card.examCenter.length > 255
        ) {
            throw documentError("A card contains a field longer than the supported limit. No records were imported.");
        }
        if (!card.rollNo || !card.studentName) {
            skipped += 1;
            continue;
        }
        cards.push(card);
    }

    if (cards.length === 0) {
        throw documentError("No admit cards were found. Upload the original AFCS 2026 Word document.");
    }

    const rolls = new Set();
    for (const card of cards) {
        if (rolls.has(card.rollNo)) {
            throw documentError("The document contains duplicate roll numbers. No records were imported.");
        }
        rolls.add(card.rollNo);
    }

    return { cards, skipped };
}

export async function ensureAdmitCardsTable() {
    if (!schemaPromise) {
        schemaPromise = executeQuery(`
            CREATE TABLE IF NOT EXISTS site_admit_cards (
                id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
                roll_no VARCHAR(80) NOT NULL,
                class_roll VARCHAR(80) NULL,
                student_name VARCHAR(180) NOT NULL,
                father_name VARCHAR(180) NULL,
                mother_name VARCHAR(180) NULL,
                institute_name VARCHAR(255) NOT NULL,
                institute_eiin VARCHAR(32) NULL,
                exam_date_time VARCHAR(255) NULL,
                exam_center VARCHAR(255) NULL,
                created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
                PRIMARY KEY (id),
                UNIQUE KEY uq_site_admit_cards_roll (roll_no),
                KEY idx_site_admit_cards_lookup (institute_eiin, student_name),
                KEY idx_site_admit_cards_class_roll (class_roll, student_name)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4
        `).then(async () => {
            const columns = await executeQuery("SHOW COLUMNS FROM site_admit_cards");
            if (!columns.some((column) => column.Field === "class_roll")) {
                await executeQuery("ALTER TABLE site_admit_cards ADD COLUMN class_roll VARCHAR(80) NULL AFTER roll_no");
            }
            const eiinColumn = columns.find((column) => column.Field === "institute_eiin");
            if (eiinColumn?.Null === "NO") {
                await executeQuery("ALTER TABLE site_admit_cards MODIFY COLUMN institute_eiin VARCHAR(32) NULL");
            }

            const indexes = await executeQuery("SHOW INDEX FROM site_admit_cards");
            if (!indexes.some((index) => index.Key_name === "idx_site_admit_cards_class_roll")) {
                await executeQuery(
                    "ALTER TABLE site_admit_cards ADD KEY idx_site_admit_cards_class_roll (class_roll, student_name)"
                );
            }
        }).catch((error) => {
            schemaPromise = null;
            throw error;
        });
    }
    await schemaPromise;
}

export async function replaceAdmitCards(cards) {
    await ensureAdmitCardsTable();
    const connection = await pool.getConnection();
    try {
        await connection.beginTransaction();
        const [existingCards] = await connection.execute(
            "SELECT roll_no, class_roll FROM site_admit_cards WHERE class_roll IS NOT NULL"
        );
        const classRolls = new Map(existingCards.map((card) => [card.roll_no, card.class_roll]));
        await connection.execute("DELETE FROM site_admit_cards");
        for (const card of cards) {
            await connection.execute(
                `INSERT INTO site_admit_cards
                    (roll_no, class_roll, student_name, father_name, mother_name, institute_name,
                     institute_eiin, exam_date_time, exam_center)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
                [
                    card.rollNo,
                    classRolls.get(card.rollNo) || null,
                    card.studentName,
                    card.fatherName || null,
                    card.motherName || null,
                    card.instituteName,
                    card.instituteEiin,
                    card.examDateTime || null,
                    card.examCenter || null,
                ]
            );
        }
        await connection.commit();
    } catch (error) {
        await connection.rollback();
        throw error;
    } finally {
        connection.release();
    }
}
