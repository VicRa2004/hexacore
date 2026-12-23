import type { PermisoDto } from "../api/rolesApi";

const ORDEN_ACCIONES = ["leer", "crear", "actualizar", "eliminar"];

/** Leer, crear, actualizar, eliminar; las acciones propias de un módulo, al final. */
export function compararAcciones(a: string, b: string): number {
	const posicion = (accion: string) => {
		const i = ORDEN_ACCIONES.indexOf(accion);
		return i === -1 ? ORDEN_ACCIONES.length : i;
	};
	return posicion(a) - posicion(b);
}

/** Agrupa los permisos por recurso (`usuarios` → [leer, crear, ...]) en orden de aparición. */
export function agruparPorRecurso(
	permisos: PermisoDto[],
): [string, PermisoDto[]][] {
	const grupos = new Map<string, PermisoDto[]>();
	for (const permiso of permisos) {
		grupos.set(permiso.recurso, [
			...(grupos.get(permiso.recurso) ?? []),
			permiso,
		]);
	}
	return [...grupos].map(([recurso, delRecurso]) => [
		recurso,
		delRecurso.sort((a, b) => compararAcciones(a.accion, b.accion)),
	]);
}
