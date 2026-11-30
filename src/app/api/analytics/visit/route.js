import { NextResponse } from "next/server";
import { recordPageVisit } from "@/lib/adminTelemetry";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function POST(request) {
    try {
        const body = await request.json();
        const path = typeof body?.path === "string" ? body.path.trim() : "";
        if (
            !path.startsWith("/")
            || path.startsWith("//")
            || path.length > 255
            || path.includes("?")
            || path.includes("#")
            || /[\u0000-\u001f]/.test(path)
            || path === "/admin"
            || path.startsWith("/admin/")
            || path === "/api"
            || path.startsWith("/api/")
        ) {
            return NextResponse.json({ error: "Invalid public page path." }, { status: 400 });
        }

        await recordPageVisit(path);
        return new NextResponse(null, { status: 204 });
    } catch (error) {
        if (error instanceof SyntaxError) {
            return NextResponse.json({ error: "Invalid visit data." }, { status: 400 });
        }
        console.error("Unable to record public page visit:", error);
        return NextResponse.json({ error: "Unable to record this visit." }, { status: 500 });
    }
}
