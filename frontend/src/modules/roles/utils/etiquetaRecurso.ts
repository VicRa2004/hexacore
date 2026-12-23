/** Recursos cuyo nombre técnico (sin tildes) se lee mal en pantalla. */
const ETIQUETAS: Record<string, string> = { auditoria: "auditoría" };

/** Nombre legible de un recurso: `auditoria` → `auditoría`, `tipos-pago` → `tipos pago`. */
export function etiquetaRecurso(recurso: string): string {
	return ETIQUETAS[recurso] ?? recurso.replaceAll("-", " ");
}
