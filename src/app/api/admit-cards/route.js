import { NextResponse } from "next/server";
import {
    consumeAdmitCardMathChallenge,
    createAdmitCardMathChallenge,
} from "@/lib/admitCardMathChallenge";
import { ensureAdmitCardsTable } from "@/lib/admitCards";
import { executeQuery } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function response(body, status = 200) {
    return NextResponse.json(body, {
        status,
        headers: {
            "Cache-Control": "no-store, max-age=0",
            Pragma: "no-cache",
        },
    });
}

export async function POST(request) {
    try {
        const body = await request.json();
        if (!body || typeof body !== "object" || Array.isArray(body)) {
            return response({ error: "Enter the student name, class roll, and sum answer." }, 400);
        }
        const classRoll = typeof body.classRoll === "string" ? body.classRoll.trim() : "";
        const studentName = typeof body.studentName === "string" ? body.studentName.trim() : "";

        if (
            !classRoll
            || classRoll.length > 80
            || !studentName
            || studentName.length > 180
            || typeof body.challengeToken !== "string"
        ) {
            return response({ error: "Enter the student name, class roll, and sum answer." }, 400);
        }

        const answer = await consumeAdmitCardMathChallenge(body.challengeToken);
        if (answer === null) {
            return response({
                error: "The security check expired. Please solve the new sum.",
                challenge: await createAdmitCardMathChallenge(),
            }, 400);
        }
        if (
            typeof body.mathAnswer !== "string"
            || !/^\d{1,2}$/.test(body.mathAnswer.trim())
            || Number(body.mathAnswer.trim()) !== answer
        ) {
            return response({
                error: "That answer is not correct. Please try the new sum.",
                challenge: await createAdmitCardMathChallenge(),
            }, 400);
        }

        await ensureAdmitCardsTable();
        const [card] = await executeQuery(
            `SELECT roll_no, class_roll, student_name, father_name, mother_name, institute_name,
                    institute_eiin, exam_date_time, exam_center
             FROM site_admit_cards
             WHERE class_roll = ?
               AND LOWER(TRIM(student_name)) = LOWER(?)
             LIMIT 1`,
            [classRoll, studentName]
        );

        if (!card) {
            return response({
                error: "No matching admit card found. Check the name and class roll.",
                challenge: await createAdmitCardMathChallenge(),
            }, 404);
        }

        return response({ card, challenge: await createAdmitCardMathChallenge() });
    } catch (error) {
        if (error instanceof SyntaxError) return response({ error: "Invalid request. Please try again." }, 400);
        console.error("Unable to find admit card:", error);
        return response({ error: "Unable to find the admit card right now. Please try again shortly." }, 500);
    }
}

export async function GET() {
    try {
        return response({ challenge: await createAdmitCardMathChallenge() });
    } catch (error) {
        console.error("Unable to create admit-card security check:", error);
        return response({ error: "Unable to load the security check. Please try again shortly." }, 500);
    }
}
