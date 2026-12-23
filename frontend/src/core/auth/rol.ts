import type { BadgeProps } from "@/core/components/ui/Badge";

/** Rol con acceso total; el backend lo protege (ver `backend/AGENTS.md`). */
export const ROL_ADMIN = "ADMIN";

interface ConRoles {
	roles: string[];
}

/** La cuenta de un administrador solo la modifica otro administrador (lo exige el backend). */
export function puedeGestionarCuenta(
	yo: ConRoles | null | undefined,
	objetivo: ConRoles,
): boolean {
	return (
		!objetivo.roles.includes(ROL_ADMIN) ||
		(yo?.roles.includes(ROL_ADMIN) ?? false)
	);
}

/** Color de la insignia de roles: acento para ADMIN, aviso para MOD. */
export function varianteRol(roles: string[]): BadgeProps["variant"] {
	if (roles.includes(ROL_ADMIN)) return "accent";
	if (roles.includes("MOD")) return "warning";
	return "default";
}
