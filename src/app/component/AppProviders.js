"use client";

import { SessionProvider } from "next-auth/react";
import VisitTracker from "./VisitTracker";

export default function AppProviders({ children }) {
    return (
        <SessionProvider>
            <VisitTracker />
            {children}
        </SessionProvider>
    );
}
