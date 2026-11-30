"use client";

import { usePathname } from "next/navigation";
import { useEffect, useRef } from "react";

export default function VisitTracker() {
    const pathname = usePathname();
    const lastPath = useRef("");

    useEffect(() => {
        if (!pathname || pathname === lastPath.current || pathname === "/admin" || pathname.startsWith("/admin/")) {
            return;
        }
        lastPath.current = pathname;

        fetch("/api/analytics/visit", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ path: pathname }),
            keepalive: true,
        }).then((response) => {
            if (!response.ok) console.error("Unable to record this site visit.");
        }).catch((error) => {
            console.error("Unable to record this site visit:", error);
        });
    }, [pathname]);

    return null;
}
