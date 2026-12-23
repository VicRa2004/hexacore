import { BaseError } from "@/core/shared/domain/error/BaseError";

/** Intento de quitar el rol de administrador al último que queda activo. */
export class UltimoAdminError extends BaseError {
	constructor() {
		super(
			"Es el último administrador activo: asigna el rol ADMIN a otra persona antes de quitárselo",
			409,
		);
	}
}
