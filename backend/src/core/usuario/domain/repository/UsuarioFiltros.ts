import type { DireccionOrden } from "@/core/shared/domain/Paginacion";

export const CAMPOS_ORDEN_USUARIO = [
	"id",
	"nombre",
	"email",
	"isActivo",
] as const;
export type CampoOrdenUsuario = (typeof CAMPOS_ORDEN_USUARIO)[number];

export interface UsuarioFiltros {
	pagina: number;
	limite: number;
	/** Fragmento del nombre o del email. */
	busqueda?: string;
	email?: string;
	orden?: CampoOrdenUsuario;
	direccion?: DireccionOrden;
}
