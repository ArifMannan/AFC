"use client";

import { usePathname } from "next/navigation";
import Header from "./Header/Header";

export default function RouteHeader() {
    const pathname = usePathname();

    if (pathname === "/admin" || pathname.startsWith("/admin/")) {
        return null;
    }

    return <Header />;
}
