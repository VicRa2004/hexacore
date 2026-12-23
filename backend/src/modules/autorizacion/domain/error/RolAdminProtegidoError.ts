import { BaseError } from "@/core/shared/domain/error/BaseError";

/** Intento de renombrar, eliminar o quitar permisos al rol de administrador. */
export class RolAdminProtegidoError extends BaseError {
	constructor() {
		super(
			"El rol ADMIN está protegido: no se puede renombrar, eliminar ni quitarle permisos",
			409,
		);
	}
}
