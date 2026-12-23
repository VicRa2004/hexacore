import { RolAdminProtegidoError } from "../../domain/error/RolAdminProtegidoError";
import type { RolRepository } from "../../domain/repository/RolRepository";

/**
 * Caso de uso: Elimina un rol sin usuarios asignados.
 *
 * @throws {RolNoEncontradoError} si el rol no existe.
 * @throws {RolEnUsoError} si algún usuario tiene el rol.
 * @throws {RolAdminProtegidoError} si es el rol ADMIN.
 * @method ejecutar - método principal obligatorio por convención del proyecto
 */
export class EliminarRolUseCase {
	constructor(private readonly rolRepository: RolRepository) {}

	async ejecutar(id: number): Promise<void> {
		const rol = await this.rolRepository.buscarPorId(id);
		if (rol?.esAdmin()) throw new RolAdminProtegidoError();
		await this.rolRepository.eliminar(id);
	}
}
