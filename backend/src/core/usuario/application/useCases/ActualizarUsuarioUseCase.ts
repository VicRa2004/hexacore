import type { ActualizarUsuarioDto } from "../dtos/ActualizarUsuarioDto";
import type { UsuarioDto } from "../dtos/UsuarioDto";
import type { UsuarioRepository } from "../../domain/repository/UsuarioRepository";
import type { PasswordHasher } from "../../domain/service/PasswordHasher";
import type { EventBus } from "@/core/shared/domain/events/EventBus";
import type { UnitOfWork } from "@/core/shared/domain/UnitOfWork";
import { UsuarioMapper } from "../mappers/UsuarioMapper";
import { UsuarioInvalidoError } from "../../domain/error/UsuarioInvalidoError";
import { UsuarioNoEncontradoError } from "../../domain/error/UsuarioNoEncontradoError";
import { verificarGestionAdmin } from "../verificarGestionAdmin";

export class ActualizarUsuarioUseCase {
	constructor(
		private readonly usuarioRepository: UsuarioRepository,
		private readonly passwordHasher: PasswordHasher,
		private readonly eventBus: EventBus,
		private readonly uow: UnitOfWork,
	) {}

	/**
	 * `solicitanteId`: quien hace la petición; no puede desactivarse a sí mismo ni, sin ser
	 * administrador, tocar la cuenta de uno.
	 */
	async ejecutar(
		id: number,
		dto: ActualizarUsuarioDto,
		solicitanteId?: number,
	): Promise<UsuarioDto> {
		if (dto.isActivo === false && solicitanteId === id) {
			throw new UsuarioInvalidoError("No puedes desactivar tu propia cuenta");
		}

		const usuario = await this.usuarioRepository.buscarPorId(id);
		if (!usuario) {
			throw new UsuarioNoEncontradoError();
		}

		await verificarGestionAdmin(this.usuarioRepository, usuario, solicitanteId);

		usuario.actualizar({
			nombre: dto.nombre,
			email: dto.email,
			passwordHash: dto.password
				? await this.passwordHasher.hash(dto.password)
				: undefined,
		});
		if (dto.isActivo !== undefined) usuario.cambiarActivo(dto.isActivo);

		const usuarioActualizado = await this.uow.ejecutar(async () => {
			const guardado = await this.usuarioRepository.actualizar(usuario);
			await this.eventBus.publishAll(usuario.pullDomainEvents());
			return guardado;
		});
		return UsuarioMapper.toDto(usuarioActualizado);
	}
}
