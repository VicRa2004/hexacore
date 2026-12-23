import type { EventBus } from "@/core/shared/domain/events/EventBus";
import {
	CuentaAdminProtegidaError,
	UsuarioNoEncontradoError,
} from "@/core/usuario";
import { UltimoAdminError } from "../../domain/error/UltimoAdminError";
import type { Rol } from "../../domain/Rol";
import { AsignacionUsuarioActualizadaEvent } from "../../domain/event/AsignacionUsuarioActualizadaEvent";
import type {
	AsignacionUsuario,
	RolRepository,
} from "../../domain/repository/RolRepository";

function serializarPermisosDirectos(
	permisos: AsignacionUsuario["permisosDirectos"],
): string[] {
	return permisos
		.map((permiso) => `${permiso.permisoId}:${permiso.concedido}`)
		.sort();
}

function permisosCambiaron(
	anteriores: AsignacionUsuario["permisosDirectos"],
	nuevos: AsignacionUsuario["permisosDirectos"],
): boolean {
	if (anteriores.length !== nuevos.length) return true;
	const listaAnterior = serializarPermisosDirectos(anteriores);
	const listaNueva = serializarPermisosDirectos(nuevos);
	return listaAnterior.some((item, idx) => item !== listaNueva[idx]);
}

/**
 * Caso de uso: Reemplaza los roles y permisos directos de un usuario.
 *
 * @throws {UsuarioNoEncontradoError} si el usuario no existe.
 * @throws {RolNoEncontradoError} | {PermisoNoEncontradoError} si algún ID no existe.
 * @throws {CuentaAdminProtegidaError} si quien no es ADMIN toca a uno o concede el rol.
 * @throws {UltimoAdminError} si quita el rol al último ADMIN activo.
 * @method ejecutar - método principal obligatorio por convención del proyecto
 */
export class ActualizarAsignacionUsuarioUseCase {
	constructor(
		private readonly rolRepository: RolRepository,
		private readonly eventBus?: EventBus,
	) {}

	async ejecutar(
		usuarioId: number,
		asignacion: AsignacionUsuario,
		solicitanteId?: number,
	): Promise<AsignacionUsuario> {
		const anterior = await this.rolRepository.obtenerAsignacion(usuarioId);
		if (!anterior) {
			throw new UsuarioNoEncontradoError();
		}

		const roles = await this.rolRepository.buscarTodos();
		await this.protegerAdmin(
			usuarioId,
			anterior,
			asignacion,
			roles.find((rol) => rol.esAdmin()),
			solicitanteId,
		);

		await this.rolRepository.actualizarAsignacion(usuarioId, asignacion);

		if (this.eventBus) {
			const rolesAnteriores = new Set(anterior.rolIds);
			const rolesNuevos = new Set(asignacion.rolIds);
			const idsAgregados = [...rolesNuevos].filter(
				(id) => !rolesAnteriores.has(id),
			);
			const idsQuitados = [...rolesAnteriores].filter(
				(id) => !rolesNuevos.has(id),
			);
			const permisosDirectosCambiados = permisosCambiaron(
				anterior.permisosDirectos,
				asignacion.permisosDirectos,
			);

			if (
				idsAgregados.length > 0 ||
				idsQuitados.length > 0 ||
				permisosDirectosCambiados
			) {
				const nombresPorId = new Map(
					roles.map((rol) => [rol.getId(), rol.getNombre()]),
				);
				await this.eventBus.publish(
					new AsignacionUsuarioActualizadaEvent({
						usuarioId,
						rolesAgregados: idsAgregados
							.map((id) => nombresPorId.get(id))
							.filter((nombre): nombre is string => Boolean(nombre)),
						rolesQuitados: idsQuitados
							.map((id) => nombresPorId.get(id))
							.filter((nombre): nombre is string => Boolean(nombre)),
						permisosDirectosCambiados,
					}),
				);
			}
		}

		return asignacion;
	}

	private async protegerAdmin(
		usuarioId: number,
		anterior: AsignacionUsuario,
		nueva: AsignacionUsuario,
		rolAdmin: Rol | undefined,
		solicitanteId?: number,
	): Promise<void> {
		if (!rolAdmin) return;
		const adminId = rolAdmin.getId();
		const loTenia = anterior.rolIds.includes(adminId);
		const loTendra = nueva.rolIds.includes(adminId);
		if (!loTenia && !loTendra) return;

		const solicitante =
			solicitanteId === undefined
				? null
				: await this.rolRepository.obtenerAsignacion(solicitanteId);
		if (!solicitante?.rolIds.includes(adminId))
			throw new CuentaAdminProtegidaError();

		if (
			loTenia &&
			!loTendra &&
			!(await this.rolRepository.tieneOtroUsuarioActivo(adminId, usuarioId))
		)
			throw new UltimoAdminError();
	}
}
