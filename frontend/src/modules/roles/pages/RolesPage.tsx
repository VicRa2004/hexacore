import { useNavigate, useSearch } from "@tanstack/react-router";
import { AlertCircle, Plus, ShieldCheck } from "lucide-react";
import { useEffect, useState } from "react";
import { getErrorMessage } from "@/core/api/client";
import { usePermisos } from "@/core/auth/permisos";
import { Encabezado } from "@/core/components/layout/Encabezado";
import { Button } from "@/core/components/ui/Button";
import { ConfirmDialog } from "@/core/components/ui/ConfirmDialog";
import { Dialog } from "@/core/components/ui/Dialog";
import { EmptyState } from "@/core/components/ui/EmptyState";
import { Skeleton } from "@/core/components/ui/Skeleton";
import { CrearRolForm } from "../components/CrearRolForm";
import { RolEditor } from "../components/RolEditor";
import { RolesLista } from "../components/RolesLista";
import { usePermisosQuery, useRolesQuery } from "../hooks/useRolesQuery";

export function RolesPage() {
	const { puede } = usePermisos();
	const search = useSearch({ from: "/_authenticated/roles" });
	const navigate = useNavigate({ from: "/roles" });
	const roles = useRolesQuery();
	const permisos = usePermisosQuery();
	const error = roles.error ?? permisos.error;
	const [seleccionadoId, setSeleccionadoId] = useState<number>();
	const [creando, setCreando] = useState(false);
	const [sucio, setSucio] = useState(false);
	/** Rol al que se quiere pasar con cambios sin guardar, a la espera de confirmar. */
	const [destinoId, setDestinoId] = useState<number>();
	const puedeCrear = puede("roles:crear");

	useEffect(() => {
		if (search.accion !== "crear") return;
		if (puedeCrear) {
			setCreando(true);
		}
		navigate({
			search: (prev) => ({ ...prev, accion: undefined }),
			replace: true,
		});
	}, [search.accion, puedeCrear, navigate]);

	const lista = roles.data ?? [];
	const rol = lista.find((r) => r.id === seleccionadoId) ?? lista[0];

	const seleccionar = (id: number) => {
		if (id === rol?.id) return;
		if (sucio) setDestinoId(id);
		else setSeleccionadoId(id);
	};

	return (
		<div className="space-y-6">
			<Encabezado
				titulo="Roles y permisos"
				descripcion="Elige un rol para ver y editar sus permisos. Los roles se asignan a cada usuario desde Usuarios."
				acciones={
					puede("roles:crear") && (
						<Button onClick={() => setCreando(true)}>
							<Plus />
							Nuevo rol
						</Button>
					)
				}
			/>

			{error ? (
				<div className="flex items-center gap-3 rounded-xl border border-peligro-borde bg-peligro-suave p-4 text-sm text-peligro-tinta">
					<AlertCircle className="h-5 w-5 shrink-0" />
					{getErrorMessage(error)}
				</div>
			) : roles.isLoading || permisos.isLoading ? (
				<div className="grid grid-cols-1 gap-6 lg:grid-cols-[17rem_1fr]">
					<Skeleton className="h-64" />
					<Skeleton className="h-96" />
				</div>
			) : !rol ? (
				<EmptyState
					icono={ShieldCheck}
					titulo="Aún no hay roles"
					descripcion="Crea el primero y marca qué permisos concede."
					accion={
						puede("roles:crear") && (
							<Button size="sm" onClick={() => setCreando(true)}>
								<Plus />
								Nuevo rol
							</Button>
						)
					}
				/>
			) : (
				<div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[17rem_1fr]">
					<RolesLista
						roles={lista}
						totalPermisos={permisos.data?.length ?? 0}
						seleccionadoId={rol.id}
						onSeleccionar={seleccionar}
					/>
					<RolEditor
						key={rol.id}
						rol={rol}
						permisos={permisos.data ?? []}
						onEliminado={() => setSeleccionadoId(undefined)}
						onSucio={setSucio}
					/>
				</div>
			)}

			<Dialog
				abierto={creando}
				onCerrar={() => setCreando(false)}
				titulo="Nuevo rol"
				descripcion="Después de crearlo, marca sus permisos en la matriz."
			>
				{creando && (
					<CrearRolForm
						onCreado={(id) => {
							setCreando(false);
							seleccionar(id);
						}}
						onCancelar={() => setCreando(false)}
					/>
				)}
			</Dialog>

			<ConfirmDialog
				abierto={destinoId !== undefined}
				titulo="¿Descartar los cambios?"
				mensaje={`Hay cambios sin guardar en el rol ${rol?.nombre}. Si cambias de rol, se pierden.`}
				textoConfirmar="Descartar cambios"
				peligroso
				onCancelar={() => setDestinoId(undefined)}
				onConfirmar={() => {
					setSeleccionadoId(destinoId);
					setDestinoId(undefined);
				}}
			/>
		</div>
	);
}
