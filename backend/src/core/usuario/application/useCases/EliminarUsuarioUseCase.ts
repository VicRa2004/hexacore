import type { EventBus } from "@/core/shared/domain/events/EventBus";
import type { UnitOfWork } from "@/core/shared/domain/UnitOfWork";
import { UsuarioInvalidoError } from "../../domain/error/UsuarioInvalidoError";
import { UsuarioNoEncontradoError } from "../../domain/error/UsuarioNoEncontradoError";
import { verificarGestionAdmin } from "../verificarGestionAdmin";
import type { UsuarioRepository } from "../../domain/repository/UsuarioRepository";

/** Borrado lógico: el usuario deja de existir para la app pero su fila queda en la BD. */
export class EliminarUsuarioUseCase {
	constructor(
		private readonly usuarioRepository: UsuarioRepository,
		private readonly eventBus: EventBus,
		private readonly uow: UnitOfWork,
	) {}

	/**
	 * `solicitanteId`: quien hace la petición; no puede eliminarse a sí mismo ni, sin ser
	 * administrador, eliminar a uno.
	 */
	async ejecutar(id: number, solicitanteId?: number) {
		if (solicitanteId === id) {
			throw new UsuarioInvalidoError("No puedes eliminar tu propia cuenta");
		}
		const usuario = await this.usuarioRepository.buscarPorId(id);
		if (!usuario) {
			throw new UsuarioNoEncontradoError();
		}

		await verificarGestionAdmin(this.usuarioRepository, usuario, solicitanteId);

		usuario.eliminar();
		await this.uow.ejecutar(async () => {
			await this.usuarioRepository.eliminar(id);
			await this.eventBus.publishAll(usuario.pullDomainEvents());
		});
	}
}
