import { afterEach, beforeEach, describe, expect, it } from "bun:test";
import { prisma } from "@/core/config/prisma";
import { api, crearUsuario, login, vaciarUsuarios } from "@/test/e2e";
import { PERMISOS } from "../prisma/catalogo";
import { sincronizarCatalogo } from "../prisma/seed";

const permiso = (recurso: string, accion: string) =>
	prisma.permiso.findUniqueOrThrow({
		where: { recurso_accion: { recurso, accion } },
		include: { roles: { include: { rol: true } } },
	});
const rolesDe = async (recurso: string, accion: string) =>
	(await permiso(recurso, accion)).roles.map((r) => r.rol.nombre).sort();

describe("Sincronización del catálogo en cada despliegue (e2e)", () => {
	const original = structuredClone(PERMISOS);

	beforeEach(vaciarUsuarios);
	afterEach(async () => {
		for (const k of Object.keys(PERMISOS)) delete PERMISOS[k];
		Object.assign(PERMISOS, structuredClone(original));
		await prisma.permiso.deleteMany({
			where: { recurso: { notIn: Object.keys(original) } },
		});
		await sincronizarCatalogo();
	});

	it("sin cambios no hace nada", async () => {
		expect(await sincronizarCatalogo()).toEqual({
			nuevos: [],
			reactivados: [],
			obsoletos: [],
		});
	});

	it("un permiso nuevo se crea y se concede solo a ADMIN", async () => {
		PERMISOS.facturas = ["leer"];

		expect((await sincronizarCatalogo()).nuevos).toEqual(["facturas:leer"]);
		expect(await rolesDe("facturas", "leer")).toEqual(["ADMIN"]);
	});

	it("un permiso retirado deja de conceder acceso y de listarse; al volver conserva sus roles", async () => {
		await crearUsuario("admin@e2e.dev", "ADMIN");
		const mod = await crearUsuario("mod@e2e.dev", "MOD");
		const token = await login("admin@e2e.dev");
		const rolesAntes = await rolesDe("usuarios", "crear");
		const { id } = await permiso("usuarios", "crear");
		await prisma.usuarioPermiso.create({
			data: { usuarioId: mod.id, permisoId: id, concedido: true },
		});
		PERMISOS.usuarios = ["leer", "actualizar", "eliminar"];

		expect((await sincronizarCatalogo()).obsoletos).toEqual(["usuarios:crear"]);

		const lista = await (await api("/api/permisos", { token })).json();
		const roles = await (await api("/api/roles", { token })).json();
		const mios = await (await api("/api/permisos/mios", { token })).json();
		const asignacion = await (
			await api(`/api/asignaciones/usuarios/${mod.id}`, { token })
		).json();
		expect(JSON.stringify([lista, roles, mios])).not.toContain(
			`"id":${id},"recurso"`,
		);
		expect(asignacion.permisosDirectos).toEqual([]);

		// Guardar el rol y la asignación con el permiso retirado no pierde lo que tenían.
		const rolMod = roles.find((r: { nombre: string }) => r.nombre === "MOD");
		const guardarRol = await api(`/api/roles/${rolMod.id}`, {
			method: "PUT",
			token,
			body: {
				nombre: "MOD",
				permisoIds: rolMod.permisos.map((p: { id: number }) => p.id),
			},
		});
		expect(guardarRol.status).toBe(200);
		const guardarAsignacion = await api(
			`/api/asignaciones/usuarios/${mod.id}`,
			{ method: "PUT", token, body: asignacion },
		);
		expect(guardarAsignacion.status).toBe(200);
		// Y no se puede conceder de nuevo mientras esté retirado.
		const conceder = await api("/api/roles", {
			method: "POST",
			token,
			body: { nombre: "OTRO", permisoIds: [id] },
		});
		expect(conceder.status).toBe(404);

		PERMISOS.usuarios = ["crear", "leer", "actualizar", "eliminar"];
		expect((await sincronizarCatalogo()).reactivados).toEqual([
			"usuarios:crear",
		]);
		expect(await rolesDe("usuarios", "crear")).toEqual(rolesAntes);
		expect(
			await prisma.usuarioPermiso.count({
				where: { usuarioId: mod.id, permisoId: id },
			}),
		).toBe(1);
	});

	it("respeta lo que un administrador quitó a un rol, pero ADMIN se completa siempre", async () => {
		const { id } = await permiso("usuarios", "leer");
		await prisma.rolPermiso.deleteMany({
			where: { permisoId: id, rol: { nombre: { in: ["ADMIN", "MOD"] } } },
		});

		await sincronizarCatalogo();

		const roles = await rolesDe("usuarios", "leer");
		expect(roles).toContain("ADMIN");
		expect(roles).not.toContain("MOD");
		const mod = await prisma.rol.findUniqueOrThrow({
			where: { nombre: "MOD" },
		});
		await prisma.rolPermiso.create({ data: { rolId: mod.id, permisoId: id } });
	});
});
