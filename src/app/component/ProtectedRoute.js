// /app/components/ProtectedRoute.js

'use client';

import { useSession } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import ManualLoading from './ManualLoading';
import { hasAdminAccess } from '@/lib/authRoles';

const ProtectedRoute = ({ children, requiredRole }) => {
    const { data: session, status } = useSession();
    const router = useRouter();
    const role = session?.user?.role;
    const hasAccess = requiredRole === 'admin'
        ? hasAdminAccess(role)
        : !requiredRole || role === requiredRole;

    useEffect(() => {
        if (status === 'loading') return;
        if (!session) {
            router.replace('/auth/signin');
        } else if (!hasAccess) {
            router.replace('/');
        }
    }, [hasAccess, requiredRole, router, session, status]);

    // if (status === 'loading' || !session) {
    //     return <ManualLoading></ManualLoading>;
    // }

    if (status === 'loading') {
        return <ManualLoading />;
    }

    if (!hasAccess) {
        return <div>You do not have permission to view this page.</div>;
    }

    return <>{children}</>;
};

export default ProtectedRoute;