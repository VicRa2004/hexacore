import type { Paginacion } from "@/core/shared/domain/Paginacion";
import type {
	AuditoriaFiltros,
	AuditoriaRepository,
	RegistroAuditoriaDetalle,
} from "../../domain/repository/AuditoriaRepository";

export class ObtenerAuditoriaUseCase {
	constructor(private readonly auditoria: AuditoriaRepository) {}

	ejecutar(
		filtros: AuditoriaFiltros,
	): Promise<Paginacion<RegistroAuditoriaDetalle>> {
		return this.auditoria.buscar(filtros);
	}
}
