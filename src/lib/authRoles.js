export function hasAdminAccess(role) {
    return role === "admin" || role === "superadmin";
}

export function isSuperAdmin(role) {
    return role === "superadmin";
}
