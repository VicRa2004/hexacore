import { Link, type LinkProps } from "@tanstack/react-router";
import {
	ArrowUpRight,
	BookOpen,
	History,
	KeyRound,
	type LucideIcon,
	ShieldCheck,
	Users,
} from "lucide-react";
import { type Permiso, usePermisos } from "@/core/auth/permisos";
import { varianteRol } from "@/core/auth/rol";
import { useAuthStore } from "@/core/auth/store";
import { Encabezado } from "@/core/components/layout/Encabezado";
import { Avatar } from "@/core/components/ui/Avatar";
import { Badge } from "@/core/components/ui/Badge";
import { Button } from "@/core/components/ui/Button";
import { Card, CardTitle } from "@/core/components/ui/Card";
import { Skeleton } from "@/core/components/ui/Skeleton";
import { ActividadReciente } from "@/modules/auditoria/components/ActividadReciente";
import { useAuditoriaQuery } from "@/modules/auditoria/hooks/useAuditoriaQuery";
import {
	usePermisosQuery,
	useRolesQuery,
} from "@/modules/roles/hooks/useRolesQuery";
import { useUsuariosQuery } from "../hooks/useUsuariosQuery";

interface Metrica {
	etiqueta: string;
	icono: LucideIcon;
	to: LinkProps["to"];
	/** Sin él, la tarjeta no se muestra ni se pide el dato. */
	permiso: Permiso;
	valor?: number;
	isLoading: boolean;
	/** Si la petición falla se muestra «—» en vez de romper el panel. */
	isError: boolean;
}

function TarjetaMetrica({
	etiqueta,
	icono: Icono,
	to,
	valor,
	isLoading,
	isError,
}: Omit<Metrica, "permiso">) {
	return (
		<Link
			to={to}
			className="group rounded-xl border border-borde bg-superficie p-4 shadow-sm transition-[border-color,box-shadow] hover:border-acento-borde hover:shadow focus-visible:outline-2 sm:p-5 focus-visible:outline-acento"
		>
			<div className="flex items-center justify-between text-sm text-tinta-tenue">
				<span className="flex items-center gap-2">
					<span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-acento-suave text-acento-tinta">
						<Icono className="size-4" />
					</span>
					{etiqueta}
				</span>
				<ArrowUpRight className="hidden size-4 opacity-0 sm:block transition-opacity group-hover:opacity-100" />
			</div>
			<div className="mt-4 text-3xl font-semibold tracking-tight tabular-nums">
				{isLoading ? (
					<Skeleton className="h-9 w-16" />
				) : isError || valor === undefined ? (
					<span className="text-tinta-tenue" title="No disponible">
						—
					</span>
				) : (
					valor.toLocaleString("es")
				)}
			</div>
		</Link>
	);
}

function saludo() {
	const hora = new Date().getHours();
	if (hora < 12) return "Buenos días";
	if (hora < 20) return "Buenas tardes";
	return "Buenas noches";
}

export function DashboardPage() {
	const usuario = useAuthStore((state) => state.usuario);
	const { puede } = usePermisos();
	const verAuditoria = puede("auditoria:leer");
	const usuarios = useUsuariosQuery(
		{ pagina: 1, limite: 1 },
		{ enabled: puede("usuarios:leer") },
	);
	const roles = useRolesQuery({ enabled: puede("roles:leer") });
	const permisos = usePermisosQuery({ enabled: puede("permisos:leer") });
	const auditoria = useAuditoriaQuery(
		{ pagina: 1, limite: 6 },
		{ enabled: verAuditoria },
	);

	const todas: Metrica[] = [
		{
			etiqueta: "Usuarios",
			icono: Users,
			to: "/usuarios",
			permiso: "usuarios:leer",
			valor: usuarios.data?.totalElementos,
			isLoading: usuarios.isLoading,
			isError: usuarios.isError,
		},
		{
			etiqueta: "Roles",
			icono: ShieldCheck,
			to: "/roles",
			permiso: "roles:leer",
			valor: roles.data?.length,
			isLoading: roles.isLoading,
			isError: roles.isError,
		},
		{
			etiqueta: "Permisos",
			icono: KeyRound,
			to: "/roles",
			permiso: "permisos:leer",
			valor: permisos.data?.length,
			isLoading: permisos.isLoading,
			isError: permisos.isError,
		},
		{
			etiqueta: "Eventos auditados",
			icono: History,
			to: "/auditoria",
			permiso: "auditoria:leer",
			valor: auditoria.data?.totalElementos,
			isLoading: auditoria.isLoading,
			isError: auditoria.isError,
		},
	];
	const metricas = todas.filter((m) => puede(m.permiso));

	return (
		<div className="space-y-8">
			<Encabezado
				titulo={`${saludo()}, ${usuario?.nombre.split(" ")[0] ?? ""}`}
				descripcion="Resumen de tu espacio de trabajo."
				acciones={
					<Button
						variant="outline"
						onClick={() => window.open("/docs", "_blank", "noopener")}
					>
						<BookOpen />
						API
					</Button>
				}
			/>

			{metricas.length > 0 && (
				<div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
					{metricas.map(({ permiso: _, ...m }) => (
						<TarjetaMetrica key={m.etiqueta} {...m} />
					))}
				</div>
			)}

			<div className="grid gap-6 lg:grid-cols-3">
				{verAuditoria && (
					<div className="lg:col-span-2">
						<ActividadReciente />
					</div>
				)}
				{usuario && (
					<Card className="space-y-5">
						<CardTitle>Tu cuenta</CardTitle>
						<div className="flex items-center gap-3">
							<Avatar nombre={usuario.nombre} src={usuario.avatarUrl} />
							<div className="min-w-0">
								<p className="truncate text-sm font-medium">{usuario.nombre}</p>
								<p className="truncate text-xs text-tinta-tenue">
									{usuario.email}
								</p>
							</div>
						</div>
						<div className="flex flex-wrap gap-1.5">
							<Badge variant={varianteRol(usuario.roles)}>
								{usuario.roles.join(", ")}
							</Badge>
							{usuario.emailVerificado === false ? (
								<Badge variant="warning">Email sin verificar</Badge>
							) : (
								<Badge variant="success">Email verificado</Badge>
							)}
						</div>
						<Link
							to="/perfil"
							className="inline-flex items-center gap-1 text-sm font-medium text-acento-tinta hover:underline"
						>
							Gestionar perfil y sesiones
							<ArrowUpRight className="size-3.5" />
						</Link>
					</Card>
				)}
			</div>
		</div>
	);
}
