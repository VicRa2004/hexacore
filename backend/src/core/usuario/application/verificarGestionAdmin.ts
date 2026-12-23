import { CuentaAdminProtegidaError } from "../domain/error/CuentaAdminProtegidaError";
import type { UsuarioRepository } from "../domain/repository/UsuarioRepository";
import type { Usuario } from "../domain/Usuario";

/**
 * La cuenta de un administrador solo la modifica otro administrador. El rol se lee de la
 * BD y no del JWT, que puede estar desfasado.
 *
 * @throws {CuentaAdminProtegidaError}
 */
export async function verificarGestionAdmin(
	repo: Pick<UsuarioRepository, "buscarPorId">,
	objetivo: Usuario,
	solicitanteId?: number,
): Promise<void> {
	if (!objetivo.esAdmin()) return;
	const solicitante =
		solicitanteId === undefined ? null : await repo.buscarPorId(solicitanteId);
	if (!solicitante?.esAdmin()) throw new CuentaAdminProtegidaError();
}
