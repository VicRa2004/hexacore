import { BaseError } from "@/core/shared/domain/error/BaseError";

/** Alguien que no es administrador intenta tocar la cuenta o el rol de un administrador. */
export class CuentaAdminProtegidaError extends BaseError {
	constructor() {
		super(
			"Solo un administrador puede modificar la cuenta de otro administrador o conceder ese rol",
			403,
		);
	}
}
