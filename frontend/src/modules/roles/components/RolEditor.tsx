import { Lock, RotateCcw, Save, Trash2 } from "lucide-react";
import { useEffect, useState } from "react";
import { usePermisos } from "@/core/auth/permisos";
import { ROL_ADMIN } from "@/core/auth/rol";
import { Button } from "@/core/components/ui/Button";
import { Card } from "@/core/components/ui/Card";
import { ConfirmDialog } from "@/core/components/ui/ConfirmDialog";
import { Input } from "@/core/components/ui/Input";
import type { PermisoDto, RolDto } from "../api/rolesApi";
import {
	useActualizarRolMutation,
	useEliminarRolMutation,
} from "../hooks/useRolesMutation";
import { PermisosMatriz } from "./PermisosMatriz";

interface RolEditorProps {
	rol: RolDto;
	permisos: PermisoDto[];
	onEliminado: () => void;
	/** Avisa de si hay cambios sin guardar, para no perderlos al cambiar de rol. */
	onSucio: (sucio: boolean) => void;
}

const mismos = (a: Set<number>, b: Set<number>) =>
	a.size === b.size && [...a].every((id) => b.has(id));

/** Detalle de un rol: datos y matriz de permisos con guardado explícito. Montar con `key={rol.id}`. */
export function RolEditor({
	rol,
	permisos,
	onEliminado,
	onSucio,
}: RolEditorProps) {
	const inicial = new Set(rol.permisos.map((p) => p.id));
	const [nombre, setNombre] = useState(rol.nombre);
	const [descripcion, setDescripcion] = useState(rol.descripcion ?? "");
	const [seleccionados, setSeleccionados] = useState(inicial);
	const [confirmando, setConfirmando] = useState(false);
	const { puede } = usePermisos();
	const editable = puede("roles:actualizar");
	// ADMIN: ni se renombra, ni se borra, ni pierde permisos (también lo impide el backend).
	const protegido = rol.nombre === ROL_ADMIN;
	const borrable = puede("roles:eliminar") && !protegido;
	const actualizar = useActualizarRolMutation();
	const eliminar = useEliminarRolMutation();

	const sucio =
		nombre !== rol.nombre ||
		descripcion !== (rol.descripcion ?? "") ||
		!mismos(seleccionados, inicial);

	useEffect(() => {
		onSucio(sucio);
		return () => onSucio(false);
	}, [sucio, onSucio]);

	const cambiar = (ids: number[], marcar: boolean) =>
		setSeleccionados((actual) => {
			const siguiente = new Set(actual);
			for (const id of ids) {
				if (marcar) siguiente.add(id);
				else if (!protegido || !inicial.has(id)) siguiente.delete(id);
			}
			return siguiente;
		});

	const descartar = () => {
		setNombre(rol.nombre);
		setDescripcion(rol.descripcion ?? "");
		setSeleccionados(inicial);
	};

	const guardar = () =>
		actualizar.mutate({
			id: rol.id,
			datos: {
				nombre: nombre.trim(),
				descripcion: descripcion.trim() || null,
				permisoIds: [...seleccionados],
			},
		});

	return (
		<>
			<Card className="space-y-5 p-0">
				{/* Sin roles:actualizar, el mismo editor sirve de vista de solo lectura. */}
				<fieldset
					disabled={!editable}
					className={
						editable || borrable ? "space-y-5" : "space-y-5 pb-4 sm:pb-6"
					}
				>
					{protegido && (
						<p className="-mb-1 flex items-center gap-2 px-4 pt-4 text-xs text-tinta-tenue sm:px-6 sm:pt-6">
							<Lock className="size-3.5 shrink-0" />
							Rol protegido: siempre tiene todos los permisos. Solo se edita su
							descripción.
						</p>
					)}
					<div className="grid gap-3 px-4 pt-4 sm:grid-cols-[1fr_2fr] sm:px-6 sm:pt-6">
						<Input
							id={`rol-${rol.id}-nombre`}
							label="Nombre"
							placeholder="SOPORTE"
							value={nombre}
							disabled={protegido}
							onChange={(e) => setNombre(e.target.value)}
							error={nombre.trim() ? undefined : "El nombre es requerido"}
						/>
						<Input
							id={`rol-${rol.id}-descripcion`}
							label="Descripción"
							placeholder="Qué puede hacer quien tenga este rol"
							value={descripcion}
							onChange={(e) => setDescripcion(e.target.value)}
						/>
					</div>

					<div className="space-y-2 px-4 sm:px-6">
						<div className="flex items-baseline justify-between gap-3">
							<h3 className="text-sm font-semibold">Permisos</h3>
							<p className="text-xs text-tinta-tenue tabular-nums">
								{seleccionados.size} de {permisos.length} concedidos
							</p>
						</div>
						<fieldset disabled={protegido && inicial.size >= permisos.length}>
							<PermisosMatriz
								permisos={permisos}
								seleccionados={seleccionados}
								onCambiar={cambiar}
							/>
						</fieldset>
					</div>
				</fieldset>

				{(editable || borrable) && (
					<div className="flex flex-wrap items-center gap-2 rounded-b-xl border-t border-borde bg-elevada/40 px-4 py-3 sm:px-6">
						{borrable && (
							<Button
								variant="ghost"
								size="sm"
								onClick={() => setConfirmando(true)}
								className="text-peligro-tinta hover:bg-peligro-suave hover:text-peligro-tinta"
							>
								<Trash2 />
								Eliminar rol
							</Button>
						)}
						{editable && (
							<>
								<span
									className="ml-auto text-xs text-aviso-tinta"
									aria-live="polite"
								>
									{sucio && "Cambios sin guardar"}
								</span>
								<Button
									variant="ghost"
									size="sm"
									onClick={descartar}
									disabled={!sucio}
								>
									<RotateCcw />
									Descartar
								</Button>
								<Button
									size="sm"
									onClick={guardar}
									isLoading={actualizar.isPending}
									disabled={!sucio || !nombre.trim()}
								>
									<Save />
									Guardar
								</Button>
							</>
						)}
					</div>
				)}
			</Card>
			<ConfirmDialog
				abierto={confirmando}
				titulo={`¿Eliminar el rol ${rol.nombre}?`}
				mensaje="Sus permisos dejan de aplicarse. No se puede eliminar si algún usuario lo tiene."
				textoConfirmar="Eliminar"
				peligroso
				isLoading={eliminar.isPending}
				onCancelar={() => setConfirmando(false)}
				onConfirmar={() =>
					eliminar.mutate(rol.id, {
						onSuccess: onEliminado,
						onSettled: () => setConfirmando(false),
					})
				}
			/>
		</>
	);
}
