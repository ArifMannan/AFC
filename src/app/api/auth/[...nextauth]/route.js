import NextAuth from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import bcrypt from "bcrypt";
import { executeQuery } from "@/lib/db";
import { ensureAuthUsersTable } from "@/lib/authUsers";

const { handlers: { GET, POST } } = NextAuth({
    providers: [
        CredentialsProvider({
            name: "Credentials",
            credentials: {
                email: { label: "Email", type: "email" },
                password: { label: "Password", type: "password" },
            },
            authorize: async (credentials) => {
                const email = String(credentials?.email || "").trim().toLowerCase();
                const password = typeof credentials?.password === "string" ? credentials.password : "";
                if (!email || !password) return null;

                await ensureAuthUsersTable();
                const [user] = await executeQuery(
                    `SELECT id, name, email, password_hash, role
                     FROM site_auth_users WHERE email = ? LIMIT 1`,
                    [email]
                );
                if (!user || !(await bcrypt.compare(password, user.password_hash))) return null;

                return {
                    id: String(user.id),
                    name: user.name,
                    email: user.email,
                    role: user.role,
                };
            },
        }),
    ],
    session: {
        strategy: "jwt",
        maxAge: 60 * 60 * 8,
    },
    callbacks: {
        async jwt({ token, user, trigger, session }) {
            if (user) {
                token.id = user.id;
                token.email = user.email;
                token.role = user.role;
            }
            if (trigger === "update" && session?.user) {
                if (typeof session.user.name === "string") token.name = session.user.name;
                if (typeof session.user.email === "string") token.email = session.user.email;
            }
            return token;
        },
        async session({ session, token }) {
            if (session.user) {
                session.user.id = token.id;
                session.user.email = token.email;
                session.user.role = token.role;
            }
            return session;
        },
    },
    secret: process.env.NEXTAUTH_SECRET,
});

export { GET, POST };
