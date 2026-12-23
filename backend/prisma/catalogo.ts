/**
 * Catálogo de permisos y roles: la fuente de verdad. `prisma/seed.ts` lo sincroniza
 * con la BD en cada despliegue y `src/catalogoPermisos.spec.ts` comprueba que coincide
 * con los permisos que exigen las rutas. Añadir o quitar un permiso = tocar este archivo.
 */
export const PERMISOS: Record<string, string[]> = {
	usuarios: ["crear", "leer", "actualizar", "eliminar"],
	permisos: ["crear", "leer", "actualizar", "eliminar"],
	roles: ["crear", "leer", "actualizar", "eliminar"],
	asignaciones: ["leer", "actualizar"],
	auditoria: ["leer"],
	ajustes: ["leer", "actualizar"],
};

interface RolCatalogo {
	nombre: string;
	descripcion: string;
	/** `"todos"` o claves `recurso:accion`. */
	permisos: "todos" | string[];
}

export const ROLES: RolCatalogo[] = [
	{
		nombre: "USUARIO",
		descripcion: "Usuario estándar del sistema",
		permisos: ["usuarios:leer"],
	},
	{
		nombre: "ADMIN",
		descripcion: "Administrador con acceso total",
		permisos: "todos",
	},
	{
		nombre: "MOD",
		descripcion: "Moderador con acceso parcial",
		permisos: ["usuarios:crear", "usuarios:leer", "usuarios:actualizar"],
	},
];
