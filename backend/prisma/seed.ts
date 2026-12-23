/**
 * Sincroniza el catálogo de permisos y roles (`catalogo.ts`) con la BD. Corre en cada
 * despliegue (servicio `migrate`), tras las migraciones. Idempotente y seguro en cualquier
 * entorno: no borra filas ni pisa lo que un administrador haya cambiado en los roles.
 * Los usuarios de prueba están en `seed-demo.ts`.
 */
import { enTransaccion, prisma } from "../src/core/config/prisma";
import { PERMISOS, ROLES } from "./catalogo";

const claveDe = (p: { recurso: string; accion: string }) =>
	`${p.recurso}:${p.accion}`;

/**
 * - Permiso nuevo en el catálogo: se crea y se concede a los roles que lo llevan.
 * - Permiso que ya no está: se desactiva (deja de conceder acceso) y conserva sus
 *   asignaciones, así que vuelve tal cual si regresa al catálogo (p. ej. un rollback).
 * - Rol existente: solo recibe permisos recién creados; los que un administrador le
 *   quitó no vuelven. Los roles con `"todos"` (ADMIN) sí se completan siempre.
 */
export async function sincronizarCatalogo() {
	const resumen = await enTransaccion(async () => {
		const catalogo = Object.entries(PERMISOS).flatMap(([recurso, acciones]) =>
			acciones.map((accion) => ({ recurso, accion })),
		);
		const claves = new Set(catalogo.map(claveDe));

		const previos = await prisma.permiso.findMany();
		const clavesPrevias = new Set(previos.map(claveDe));
		const nuevos = catalogo.filter((p) => !clavesPrevias.has(claveDe(p)));
		const reactivados = previos.filter(
			(p) => !p.isActivo && claves.has(claveDe(p)),
		);
		const obsoletos = previos.filter(
			(p) => p.isActivo && !claves.has(claveDe(p)),
		);

		await prisma.permiso.createMany({ data: nuevos });
		await prisma.permiso.updateMany({
			where: { id: { in: reactivados.map((p) => p.id) } },
			data: { isActivo: true },
		});
		await prisma.permiso.updateMany({
			where: { id: { in: obsoletos.map((p) => p.id) } },
			data: { isActivo: false },
		});

		const idPorClave = new Map(
			(await prisma.permiso.findMany({ where: { isActivo: true } })).map(
				(p) => [claveDe(p), p.id],
			),
		);
		const clavesNuevas = new Set(nuevos.map(claveDe));

		for (const { nombre, descripcion, permisos } of ROLES) {
			const existente = await prisma.rol.findUnique({ where: { nombre } });
			const rol =
				existente ??
				(await prisma.rol.create({ data: { nombre, descripcion } }));

			const suyos = permisos === "todos" ? [...claves] : permisos;
			const aConceder =
				existente && permisos !== "todos"
					? suyos.filter((clave) => clavesNuevas.has(clave))
					: suyos;

			await prisma.rolPermiso.createMany({
				data: aConceder.map((clave) => {
					const permisoId = idPorClave.get(clave);
					if (!permisoId)
						throw new Error(
							`El rol ${nombre} pide ${clave}, que no está en PERMISOS`,
						);
					return { rolId: rol.id, permisoId };
				}),
				skipDuplicates: true,
			});
		}

		return {
			nuevos: nuevos.map(claveDe),
			reactivados: reactivados.map(claveDe),
			obsoletos: obsoletos.map(claveDe),
		};
	});

	const lista = (c: string[]) => (c.length ? c.join(", ") : "ninguno");
	console.log("✅ Catálogo de permisos y roles sincronizado");
	console.log(`   - nuevos:       ${lista(resumen.nuevos)}`);
	console.log(`   - reactivados:  ${lista(resumen.reactivados)}`);
	console.log(`   - desactivados: ${lista(resumen.obsoletos)}`);
	return resumen;
}

if (import.meta.main) {
	sincronizarCatalogo()
		.then(() => prisma.$disconnect())
		.catch(async (e) => {
			console.error("❌ Error sincronizando el catálogo:", e);
			await prisma.$disconnect();
			process.exit(1);
		});
}
