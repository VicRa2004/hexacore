import { describe, expect, it } from "bun:test";
import { OpenAPIHono } from "@hono/zod-openapi";
import { container } from "@/core/shared/infrastructure/di/container";
import { TOKENS } from "@/core/shared/infrastructure/di/tokens";
import { PERMISOS, ROLES } from "../prisma/catalogo";
import { modules } from "./modules";

/** Monta los módulos con un guard espía y devuelve los permisos que exigen sus rutas. */
function permisosDeLasRutas(): string[] {
	const exigidos = new Set<string>();
	const guard = container.get(TOKENS.PermisoGuard);
	container.set(TOKENS.PermisoGuard, () => ({
		handle(recurso, accion) {
			exigidos.add(`${recurso}:${accion}`);
			return (_c, next) => next();
		},
	}));
	try {
		for (const m of modules) m.mount?.(new OpenAPIHono(), container);
	} finally {
		container.set(TOKENS.PermisoGuard, () => guard);
	}
	return [...exigidos].sort();
}

const catalogo = Object.entries(PERMISOS).flatMap(([recurso, acciones]) =>
	acciones.map((accion) => `${recurso}:${accion}`),
);

describe("Catálogo de permisos (prisma/catalogo.ts)", () => {
	it("contiene exactamente los permisos que exigen las rutas", () => {
		expect(catalogo.toSorted()).toEqual(permisosDeLasRutas());
	});

	it("los roles solo usan permisos del catálogo", () => {
		const deRoles = ROLES.flatMap((r) =>
			r.permisos === "todos" ? [] : r.permisos,
		);
		expect(deRoles.filter((clave) => !catalogo.includes(clave))).toEqual([]);
	});
});
