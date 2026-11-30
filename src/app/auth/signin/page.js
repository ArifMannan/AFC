
'use client';

import Image from "next/image";
import Link from "next/link";
import { getSession, signIn } from "next-auth/react";
import { useState } from "react";
import { useRouter } from 'next/navigation';
const SigninPage = () => {
    const [email, setEmail] = useState("");
    const [password, setPassword] = useState("");
    const [error, setError] = useState("");
    const [submitting, setSubmitting] = useState(false);
    const router = useRouter();
    const handleSubmit = async (e) => {
        e.preventDefault();
        setSubmitting(true);
        setError("");
        try {
            const result = await signIn("credentials", {
                redirect: false,
                email,
                password,
            });
            if (!result?.ok || result.error) {
                setError("Invalid email or password");
                return;
            }

            const session = await getSession();
            router.replace(["admin", "superadmin"].includes(session?.user?.role) ? "/admin" : "/");
        } catch (signInError) {
            console.error("Unable to sign in:", signInError);
            setError("Unable to sign in right now. Please try again.");
        } finally {
            setSubmitting(false);
        }
    };

    return (
        <div className="login-bg">
            <section
                className="section section--space-bottom authentication authentication--alt wow fadeInUp "
                data-wow-duration="0.4s"
            >
                <div className="container">
                    <div className="row justify-content-center">
                        <div className="col-lg-8 col-xxl-6">
                            <div className="authentication__wrapper">
                                <div className="d-flex justify-content-center align-items-center">
                                    <Image
                                        alt="Logo"
                                        width={80}
                                        height={112}
                                        className='project-logo'
                                        src="/static/images/logo.jpeg"
                                    />
                                    <h4 className="project-color text-center ps-lg-4">Adarsha Futanta Club
                                    </h4>
                                </div>

                                <h6 className="text-center">Welcome back

                                </h6>
                                <form onSubmit={handleSubmit}>
                                    <div className="input-single">
                                        <label htmlFor="authEmailIn">Enter Your Email ID</label>
                                        <input
                                            type="email"
                                            name="auth-email-in"
                                            id="authEmailIn"
                                            placeholder="Your email ID here"
                                            value={email}
                                            onChange={(e) => setEmail(e.target.value)}
                                            autoComplete="email"
                                            required
                                        />
                                    </div>
                                    <div className="input-single">
                                        <label htmlFor="authPassword">Enter Password</label>
                                        <input
                                            type="password"
                                            name="auth-password"
                                            id="authPassword"
                                            placeholder="Enter Your Password"
                                            value={password}
                                            onChange={(e) => setPassword(e.target.value)}
                                            autoComplete="current-password"
                                            required
                                        />
                                    </div>
                                    <div className="section__cta text-start">
                                        <button type="submit" className="cmn-button" disabled={submitting}>
                                            {submitting ? "Signing in..." : "Sign In"}
                                        </button>
                                    </div>
                                    {error && <p role="alert">{error}</p>}
                                    <p className="mt-3 text-center">
                                        Don&apos;t have an account? <Link href="/auth/signup">Create one</Link>
                                    </p>
                                </form>
                            </div>
                        </div>
                    </div>
                </div>
            </section>


        </div>
    );
};

export default SigninPage;