import type { PermisoDto } from "../api/rolesApi";
import { agruparPorRecurso, compararAcciones } from "./agruparPorRecurso";

export interface FilaMatriz {
	recurso: string;
	/** Permiso por acción; `undefined` si el recurso no tiene esa acción. */
	celdas: (PermisoDto | undefined)[];
}

/** Permisos como tabla recurso × acción (columnas: leer, crear, actualizar, eliminar y el resto). */
export function matrizPermisos(permisos: PermisoDto[]): {
	acciones: string[];
	filas: FilaMatriz[];
} {
	const acciones = [...new Set(permisos.map((p) => p.accion))].sort(
		compararAcciones,
	);
	const filas = agruparPorRecurso(permisos).map(([recurso, delRecurso]) => ({
		recurso,
		celdas: acciones.map((a) => delRecurso.find((p) => p.accion === a)),
	}));
	return { acciones, filas };
}
