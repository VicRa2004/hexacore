import {
	createRootRouteWithContext,
	Outlet,
	useMatches,
} from "@tanstack/react-router";
import { Toaster } from "sonner";
import type { RouterContext } from "@/core/router";
import { useTema } from "@/core/tema";
import { useAplicarAjustesPublicos } from "@/modules/ajustes/hooks/useAjustesQuery";

export const Route = createRootRouteWithContext<RouterContext>()({
	component: RootComponent,
});

function RootComponent() {
	const { efectivo } = useTema();
	const titulo = useMatches({
		select: (matches) =>
			matches.flatMap((m) => m.staticData.titulo ?? []).at(-1),
	});
	useAplicarAjustesPublicos(titulo);
	return (
		<>
			<Outlet />
			<Toaster
				richColors
				position="top-right"
				theme={efectivo === "oscuro" ? "dark" : "light"}
			/>
		</>
	);
}
