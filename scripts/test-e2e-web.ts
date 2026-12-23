import { existsSync, readFileSync } from "node:fs";
import net from "node:net";
import path from "node:path";

const ROOT_DIR = path.resolve(import.meta.dirname, "..");
const BACKEND_DIR = path.join(ROOT_DIR, "backend");
const FRONTEND_DIR = path.join(ROOT_DIR, "frontend");

function cargarEnvBackendSiFalta(): void {
	const envPath = path.join(BACKEND_DIR, ".env");
	if (!existsSync(envPath)) return;

	for (const linea of readFileSync(envPath, "utf8").split(/\r?\n/)) {
		const limpia = linea.trim();
		if (!limpia || limpia.startsWith("#")) continue;
		const separador = limpia.indexOf("=");
		if (separador === -1) continue;

		const clave = limpia.slice(0, separador).trim();
		if (!clave || process.env[clave] !== undefined) continue;

		let valor = limpia.slice(separador + 1).trim();
		if (
			(valor.startsWith('"') && valor.endsWith('"')) ||
			(valor.startsWith("'") && valor.endsWith("'"))
		) {
			valor = valor.slice(1, -1);
		}
		process.env[clave] = valor;
	}
}

function obtenerPuertoLibre(): Promise<number> {
	return new Promise((resolve, reject) => {
		const servidor = net.createServer();
		servidor.unref();
		servidor.on("error", reject);
		servidor.listen(0, "localhost", () => {
			const direccion = servidor.address();
			if (!direccion || typeof direccion === "string") {
				servidor.close(() =>
					reject(new Error("No se pudo obtener un puerto libre")),
				);
				return;
			}
			const puerto = direccion.port;
			servidor.close((err) => (err ? reject(err) : resolve(puerto)));
		});
	});
}

function ejecutarSync(
	cmd: string[],
	cwd: string,
	env: Record<string, string | undefined>,
): void {
	const { exitCode } = Bun.spawnSync(cmd, {
		cwd,
		env,
		stdio: ["inherit", "inherit", "inherit"],
	});
	if (exitCode !== 0) process.exit(exitCode);
}

async function esperarUrl(
	url: string,
	nombre: string,
	proceso: Bun.Subprocess,
	timeoutMs = 30_000,
): Promise<void> {
	const inicio = Date.now();
	while (Date.now() - inicio < timeoutMs) {
		if (proceso.exitCode !== null) {
			throw new Error(
				`${nombre} terminó inesperadamente con código ${proceso.exitCode}`,
			);
		}
		try {
			const res = await fetch(url);
			if (res.ok) return;
		} catch {
			// Servidor aún arrancando.
		}
		await Bun.sleep(250);
	}
	throw new Error(`Timeout esperando a ${nombre} en ${url}`);
}

async function detenerProceso(
	proceso: Bun.Subprocess | undefined,
): Promise<void> {
	if (!proceso || proceso.exitCode !== null) return;
	proceso.kill("SIGTERM");
	const timeout = setTimeout(() => {
		if (proceso.exitCode === null) proceso.kill("SIGKILL");
	}, 3_000);
	await proceso.exited;
	clearTimeout(timeout);
}

cargarEnvBackendSiFalta();

const testDbUrl = process.env.DATABASE_URL_TEST;
if (!testDbUrl) {
	console.error("❌ Define DATABASE_URL_TEST (ver backend/.env.example).");
	process.exit(1);
}
if (testDbUrl === process.env.DATABASE_URL) {
	console.error("❌ DATABASE_URL_TEST no puede ser la misma que DATABASE_URL.");
	process.exit(1);
}

const dbEnv = { ...process.env, DATABASE_URL: testDbUrl, NODE_ENV: "test" };
const prismaBin = path.join(BACKEND_DIR, "node_modules/prisma/build/index.js");

ejecutarSync(
	["bun", prismaBin, "migrate", "reset", "--force"],
	BACKEND_DIR,
	dbEnv,
);
ejecutarSync(["bun", "prisma/seed-demo.ts"], BACKEND_DIR, dbEnv);

const puertoBackend = await obtenerPuertoLibre();
const puertoFrontend = await obtenerPuertoLibre();
const urlBackend = `http://localhost:${puertoBackend}`;
const urlFrontend = `http://localhost:${puertoFrontend}`;

let backendProc: Bun.Subprocess | undefined;
let frontendProc: Bun.Subprocess | undefined;
let playwrightProc: Bun.Subprocess | undefined;
let codigoSalida = 1;

// Desde aquí una señal pasa por el `finally`; antes no hay procesos que cerrar.
const corte = Promise.withResolvers<never>();
for (const [senal, codigo] of [
	["SIGINT", 130],
	["SIGTERM", 143],
] as const) {
	process.on(senal, () => {
		codigoSalida = codigo;
		corte.reject(new Error(`Interrumpido por ${senal}`));
	});
}

try {
	backendProc = Bun.spawn(["bun", "src/index.ts"], {
		cwd: BACKEND_DIR,
		env: {
			...dbEnv,
			PORT: String(puertoBackend),
			CORS_ORIGIN: urlFrontend,
			APP_URL: urlFrontend,
			JWT_SECRET:
				process.env.JWT_SECRET ||
				"e2e_test_secret_de_al_menos_32_caracteres_xx",
		},
		stdio: ["ignore", "inherit", "inherit"],
	});

	// Sin pasar por pnpm: la señal solo le llegaría a él y Vite seguiría vivo.
	frontendProc = Bun.spawn(
		[
			"node",
			"node_modules/vite/bin/vite.js",
			"--port",
			String(puertoFrontend),
			"--strictPort",
			"--host",
			"localhost",
		],
		{
			cwd: FRONTEND_DIR,
			env: {
				...process.env,
				VITE_API_URL: urlBackend,
			},
			stdio: ["ignore", "inherit", "inherit"],
		},
	);

	await Promise.race([
		corte.promise,
		esperarUrl(`${urlBackend}/health`, "Backend E2E", backendProc),
	]);
	await Promise.race([
		corte.promise,
		esperarUrl(`${urlFrontend}/login`, "Frontend E2E", frontendProc),
	]);

	playwrightProc = Bun.spawn(
		[
			"node",
			"node_modules/@playwright/test/cli.js",
			"test",
			...process.argv.slice(2),
		],
		{
			cwd: FRONTEND_DIR,
			env: {
				...process.env,
				E2E_BASE_URL: urlFrontend,
			},
			stdio: ["inherit", "inherit", "inherit"],
		},
	);

	codigoSalida = await Promise.race([corte.promise, playwrightProc.exited]);
} catch (error) {
	console.error(error instanceof Error ? error.message : error);
} finally {
	await Promise.all([
		detenerProceso(playwrightProc),
		detenerProceso(frontendProc),
		detenerProceso(backendProc),
	]);
}

process.exit(codigoSalida);
