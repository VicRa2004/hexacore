# Reglas del Backend (Hexacore)

> Parte del monorepo Hexacore. Para reglas de workspaces, instalación y lint ver `../AGENTS.md`.

## Operación en el monorepo

- **Instalar:** siempre con pnpm desde la raíz y versión exacta: `pnpm add -E <paquete> --filter backend`. Prohibido `bun install` / `bun add`.
- **Ejecutar:** siempre con Bun desde este workspace: `pnpm --filter backend dev`, `pnpm --filter backend test`, `bun scripts/create-admin.ts`, `bun prisma/seed.ts`.
- **Lint:** no hay Biome local; se lintea desde la raíz con `pnpm lint` / `pnpm lint:fix`.
- Todas las rutas de este archivo son relativas a `backend/` (`src/`, `prisma/`, `scripts/`).

## Stack

- **Runtime:** Bun (solo ejecución, nunca instalación)
- **Framework:** Hono
- **DB:** Solo Prisma v7 con PostgreSQL (pinnado a `7.x`, prohibido v8)
- **Idioma de respuesta:** Español

## Skills

Viven en `backend/.agents/skills/`: arquitectura hexagonal, Prisma (solo PostgreSQL), `crear-modulo`, `testing-backend` y `autenticacion`. Las transversales (`code-design-and-structure`, `optimal-test-design`, `typescript-advanced-types`) están en la raíz.

## Dependencias

Antes de instalar cualquier paquete, revisar `package.json` para confirmar si ya existe.

## Arquitectura

- `src/` — todo el código
- `src/core/` — base general, utilidades compartidas, configuración y módulos de dominio transversales (ej. `src/core/usuario`)
- `src/modules/<nombre>/{domain,application,infrastructure}` — módulos de características delimitadas (ej. `auth`, `autorizacion`)

## Capas

### Domain

Interfaces, errores (extendiendo `BaseError`) y modelos. Sin dependencias de frameworks.

### Application

- Método principal de Use Cases: `ejecutar` (nunca `run` ni `execute`). Idioma de los nombres: ver "Idioma del código" en `../AGENTS.md`
- Prohibido devolver entidades de dominio hacia HTTP. Usar Mappers y DTOs
- DTO solo si tiene forma (varios campos: entrada de crear/actualizar, filtros de listado, salida). Un único primitivo va como parámetro: `ejecutar(id: number)`, no `ejecutar({ id })`

### Infrastructure — HTTP

Todo en `infrastructure/http/`: Rutas, Controladores, Middlewares, Schemas.

**Middlewares** — llamar `await next()` fuera de cualquier `try/catch` propio, para no capturar errores de los handlers siguientes. Para códigos HTTP usar `ContentfulStatusCode` (`hono/utils/http-status`), nunca `as any`.

**Controladores** — en `http/controllers/`, por defecto **uno por recurso** (`UsuarioController` con `crear`, `obtenerTodos`, `obtenerUno`, `actualizar`, `eliminar`). Separar en varios cuando pase de ~6 handlers, cuando los handlers necesiten dependencias muy distintas o cuando tengan un ciclo HTTP propio (p. ej. `auth`: 4 controladores por las cookies del refresh token):

- Heredan de `BaseController`, usan `this.executeSafely(c, async () => { ... })`
- Cada handler es un método flecha `nombre = (c: Context): Promise<Response> => ...` (Hono usa `Context`, nunca `req, res`). Un controlador de un solo handler lo llama `ejecutar`
- Reciben sus casos de uso en un objeto con nombres (`{ crear, obtenerUno, ... }`), no posicionales

**Rutas** — clases en `http/routes/`:

- Reciben controladores y middlewares por constructor
- `public readonly router = new OpenAPIHono()` interno (`@hono/zod-openapi`; nunca `Router()` de Express)
- Documentación: antes de cada endpoint, `this.router.openAPIRegistry.registerPath({...})` con los mismos schemas Zod que valida el controlador (helpers en `core/shared/infrastructure/http/openapi.ts`). Nada de JSDoc `@openapi`
- Registro de endpoints: `this.router.get("/", this.controller.obtenerTodos)` o `this.router.post("/", middleware.handle(...), this.controller.crear)`
- Prohibido usar `container.get()` en la declaración de rutas
- Montaje en el servidor: en el `mount` del `module.ts` del módulo con `app.route("/api/...", new Router(...).router)`

## Inyección de dependencias

Sin decoradores ni librería de DI (ADR [0006](../docs/decisions/0006-contenedor-propio.md)).

- **`module.ts` = composition root del módulo:** construye repos, casos de uso, controladores y router con `new` y pasa las dependencias por constructor. Fuera de `module.ts` (y de los tests) no se cablea nada.
- **Contenedor (`DependencyContainer`, `src/core/shared/infrastructure/di/`):** solo para lo que se comparte entre módulos o se puede sustituir. Tokens tipados con `token<T>("Nombre")`; `container.set(TOKEN, () => new Impl())` en `register` y `container.get(TOKEN)` en `mount`/`onStart` (tipado, sin casts). Todo es singleton y se resuelve en diferido; registrar de nuevo un token lo sustituye.
- **Tokens:** los compartidos del núcleo en `TOKENS` (`src/core/shared/infrastructure/di/tokens.ts`: `EventBus`, `PermisoGuard`, `Mailer`, `Scheduler`, `UnitOfWork`, `Almacenamiento`, `Telemetria`); los de cada módulo en su `infrastructure/tokens.ts` (`USUARIO_TOKENS`, `AUTH_TOKENS`), exportados por `index.ts`. Lo interno de un módulo no lleva token.
- `container.ts` solo registra la infraestructura compartida (`EventBus`, guard por defecto, `Mailer`: Resend si hay `RESEND_API_KEY`, si no consola; `Scheduler`, `UnitOfWork`; `Almacenamiento`: S3 si hay `S3_BUCKET`, si no disco; `Telemetria`: `OtelTelemetria`) y luego recorre `src/modules.ts`.

## Piezas de infraestructura del núcleo

Puertos en `core/shared/domain/`, implementaciones en `core/shared/infrastructure/`.

- **Transacciones (`TOKENS.UnitOfWork`):** `uow.ejecutar(async () => { ... })` hace atómico todo lo que ocurre dentro. Los repositorios no cambian: el `prisma` exportado por `core/config/prisma.ts` es un proxy que usa la transacción en curso (AsyncLocalStorage). Las transacciones anidadas y los `prisma.$transaction` internos se unen a la exterior. Patrón en los casos de uso de escritura: guardar + `eventBus.publishAll(...)` dentro del mismo `uow.ejecutar` (con `eventos-outbox` el evento se guarda en la misma transacción).
- **Tareas programadas (`TOKENS.Scheduler`):** `scheduler.programar("modulo.tarea", cadaMs, async () => ...)` en el `onStart` del módulo. No solapa ejecuciones, loguea los errores y se detiene en el apagado. Nunca `setInterval` suelto.
- **Archivos (`TOKENS.Almacenamiento`):** `guardar(clave, bytes, tipo)`, `obtener(clave)`, `eliminar(clave)`. Local en `STORAGE_DIR` (por defecto `uploads/`, volumen `uploads` en Docker) o S3/R2/MinIO con el cliente nativo de Bun. Validar el tipo por los bytes (magic bytes), no por el `Content-Type`. Ejemplo: avatar del usuario (`/api/avatares`, `CambiarAvatarUseCase`).
- **Contexto de petición (`core/shared/infrastructure/contexto.ts`):** `contexto.actual()` da `requestId` y `usuarioId` en cualquier punto de la petición sin pasarlos por parámetro. Logs con `log.info|warn|error` de `core/shared/infrastructure/logger.ts` (en prod JSON con `requestId`/`usuarioId` y `traceId`/`spanId` si OpenTelemetry está activo). Los buses copian el contexto en `event.meta` al publicar.
- **Errores a GlitchTip (`core/shared/infrastructure/monitoreo.ts`, SDK `@sentry/bun`):** con `SENTRY_DSN` se reportan los 5xx de `onError` con `requestId` y `usuarioId` (sin cuerpo, query, cookies ni breadcrumbs). La web (`@sentry/react`, `frontend/src/core/monitoreo.ts`) usa el mismo DSN compilado como `VITE_SENTRY_DSN` y envía por el túnel `POST /api/monitoreo`, que solo reenvía sobres dirigidos a nuestro DSN. Sin DSN no se hace nada.
- **Telemetría OpenTelemetry (`core/shared/infrastructure/telemetria.ts`, puerto `TOKENS.Telemetria`):** se activa solo si existe `OTEL_EXPORTER_OTLP_ENDPOINT` (OTLP/HTTP); sin la variable el API opera en no-op. Instrumenta automáticamente HTTP Hono (`telemetriaHttp`: span con `hexacore.request_id`, métricas `http.server.request.duration` por ruta y estado), consultas Prisma (spans hijos, sin argumentos/PII), `IntervalScheduler` (span + `scheduler.ejecuciones`/`scheduler.duracion`), `InMemoryEventBus` y `OutboxEventBus` (span + `outbox.entregas` y gauge `outbox.pendientes`), correlaciona `traceId`/`spanId` en `logger.ts` y expone el túnel `POST /api/telemetria/v1/traces` para la web (ver skill `opentelemetry`).
- **Usuarios inactivos:** `PUT /api/usuarios/{id}` con `isActivo: false` (`Usuario.cambiarActivo`): no pueden hacer login ni renovar el token y sus permisos efectivos quedan vacíos al momento. Nadie puede desactivarse ni eliminarse a sí mismo (el caso de uso recibe `solicitanteId`).
- **Rol `ADMIN` (`ROL_ADMIN`, `core/shared/domain/roles.ts`):** solo un ADMIN modifica, desactiva o elimina la cuenta de otro ADMIN, cambia sus permisos o concede ese rol (403 `CuentaAdminProtegidaError`); al último ADMIN activo no se le puede quitar (409 `UltimoAdminError`); y el rol no se renombra, borra ni pierde permisos (409 `RolAdminProtegidoError`). El rol del solicitante se lee de la BD, no del JWT.
- **Rol `USUARIO`:** lo recibe cualquiera que se registre; no tiene permisos de administración. No añadirle `usuarios:leer`: expone el email de todos.
- **Búsqueda de usuarios:** `GET /api/usuarios?busqueda=` busca en nombre y email; `email` (solo email) se mantiene por compatibilidad.
- **Borrado lógico:** `usuario.deleted_at`. `PrismaUsuarioRepository.eliminar` lo rellena y todas sus búsquedas filtran `deletedAt: null`; un usuario borrado no puede hacer login. El email sigue ocupado (índice único): para reutilizarlo, borrar la fila a mano. Quién hizo qué no va en columnas `creadoPor`/`actualizadoPor`: lo guarda el módulo `auditoria`.

## Verificación de arquitectura y código sin uso

- **Dependency-Cruiser (`pnpm check:architecture`, config en `.dependency-cruiser.cjs`):** valida el grafo de imports de `src/`:
  1. **Domain → Infrastructure ❌** y **Domain → Application ❌**.
  2. **Application → Infrastructure ❌**.
  3. **Dependencias circulares ❌**.
  4. **Módulo A → internals de Módulo B ❌:** entre módulos (`src/modules/*`, `src/core/*`) sólo se importa vía `index.ts` público o desde `src/core/shared/` y `src/core/config/`.
  5. **`domain/` y `application/` sin librerías de infraestructura:** prohibido Node I/O (`fs`, `node:http`, `net`, …; se permiten `node:crypto` y `node:util`), Hono, Prisma/cliente generado, librerías HTTP y drivers de BD (`pg`).
  - Los `*.spec.ts` / `*.test.ts` están exentos de las reglas de capas.
- **Knip (`pnpm knip`, desde la raíz):** detecta archivos, exports y dependencias sin uso, y dependencias no listadas en `package.json`.
- Ejecutar ambos al añadir, mover o eliminar archivos, exports, dependencias o imports entre capas/módulos.

## Módulos enchufables

Cada módulo tiene un `module.ts` que exporta un `AppModule` (`src/core/shared/infrastructure/di/AppModule.ts`): `register?(container)`, `mount?(app, container)` y `onStart?(container)` (tareas de arranque, p. ej. la limpieza de refresh tokens de `auth`). La lista de módulos activos es `src/modules.ts`, el **único archivo central** que se toca al añadir o quitar uno. El `module.ts` no se exporta por `index.ts` (crearía ciclos entre módulos); solo lo importa `src/modules.ts`.

- **Núcleo (siempre presentes):** `core/usuario`, `modules/auth`.
- **Opcionales:** `modules/autorizacion`, `modules/eventos` o `modules/eventos-outbox` (uno de los dos), `modules/auditoria`, `modules/notificaciones`.
- **`autorizacion` expone:** `/api/permisos` (CRUD + permisos efectivos; `GET /api/permisos/mios` da los del usuario en sesión sin permiso extra, para que la web oculte lo que no puede usar), `/api/roles` (CRUD de roles con sus permisos; no se borra un rol con usuarios) y `/api/asignaciones/usuarios/{id}` (roles y permisos directos del usuario, reemplazo completo). Permisos: `roles:*` y `asignaciones:leer|actualizar`. Los roles cambian en el JWT al renovar el token; los permisos se consultan en BD en cada petición.
- **Catálogo de permisos (`prisma/catalogo.ts`):** fuente de verdad de permisos y roles base. `prisma/seed.ts` lo sincroniza en cada despliegue (servicio `migrate`): crea los nuevos y los concede a sus roles, desactiva (`isActivo: false`, sin borrar asignaciones) los que ya no están y no devuelve a un rol lo que un administrador le quitó, salvo a `ADMIN`, que siempre los tiene todos. Al usar un permiso nuevo en una ruta, añadirlo ahí: `src/catalogoPermisos.spec.ts` falla si el catálogo y las rutas no coinciden. Un permiso creado a mano con `POST /api/permisos` que no esté en el catálogo se desactiva en el siguiente despliegue; un rol del catálogo borrado se vuelve a crear.
- **Permisos sin `autorizacion`:** las rutas usan el contrato `PermisoGuard` (`TOKENS.PermisoGuard`, en `core/shared/infrastructure/http/permisoGuard.ts`). El núcleo registra `PermitirAutenticadoGuard` (solo exige estar autenticado) y `autorizacion` lo sustituye por `RequierePermisoMiddleware` al registrarse. Sin `autorizacion`, **cualquier usuario autenticado** pasa los `requierePermiso`.
- **Eventos sin `eventos`:** los casos de uso publican en `TOKENS.EventBus` y los módulos se suscriben en su `mount` (no en `register`: el bus real puede registrarse después). El núcleo registra `NoopEventBus` (no entrega nada) y `eventos` lo sustituye por `InMemoryEventBus`. Quitar `eventos` = borrar su carpeta y su línea en `src/modules.ts`; no hay schema ni casos de uso que tocar. Añadirlo = lo inverso. Un subscriber de `"*"` recibe todos los eventos.
- **`eventos-outbox` (alternativa a `eventos`):** `publish` inserta en `evento_outbox` dentro de la transacción en curso y una tarea del `Scheduler` los entrega cada 2 s con el `contexto` original (entrega «al menos una vez»: subscribers idempotentes; 10 intentos y se queda en la tabla con `ultimoError`; los procesados se purgan a los 7 días). Activarlo = cambiar `eventosModule` por `eventosOutboxModule` en `src/modules.ts`. Quitarlo: carpeta, modelo `EventoOutbox` y migración.
- **`auditoria`:** suscrito a `"*"`, guarda cada evento con su `meta` (usuario y request id) en la tabla `auditoria` y expone `GET /api/auditoria` (paginado, filtros `evento` —por prefijo— y `usuarioId`, permiso `auditoria:leer`; pantalla `/auditoria` en el frontend). Necesita `eventos` o `eventos-outbox`; con el bus en memoria la auditoría se pierde si el proceso cae. Quitarlo: carpeta, línea en `src/modules.ts`, modelo `Auditoria` + migración y su permiso en `prisma/catalogo.ts`.
- **`notificaciones`:** suscrito a eventos de usuario (`usuario.actualizado` cuando lo edita otro), autorización (`autorizacion.asignacion_actualizada`) y auth (`auth.password_cambiada`, `auth.sesion_iniciada`, `auth.2fa_activado`, `auth.2fa_desactivado`), guarda notificaciones en `notificacion`, expone `GET /api/notificaciones`, `PATCH /api/notificaciones/leer-todas` y `PATCH /api/notificaciones/{id}/leer` para el propio usuario autenticado, y purga notificaciones de más de 90 días cada 24 h con `Scheduler`. Necesita `eventos` o `eventos-outbox`. Quitarlo: carpeta, línea en `src/modules.ts`, modelo `Notificacion` y relación `Usuario.notificaciones` + migración, y parte frontend (ver `frontend/AGENTS.md`).

### Cómo quitar un módulo

Ejemplo con `autorizacion` (probado: `pnpm verify` pasa tras estos pasos):

1. **Carpeta:** borrar `src/modules/<nombre>/`.
2. **Lista:** quitar su línea (import y entrada) en `src/modules.ts`.
3. **Schema:** borrar sus modelos y las relaciones inversas en otros modelos de `prisma/schema.prisma`. Para `autorizacion`: `Permiso`, `RolPermiso`, `UsuarioPermiso`, `Usuario.permisosDirectos` y `Rol.permisos` (`Rol` y `UsuarioRol` son del núcleo: los roles van en el usuario y en el JWT).
4. **Migración:** `pnpm db:migrate` (crea una migración nueva que elimina las tablas) y `pnpm db:generate`.
5. **Seed / scripts:** quitar sus permisos de `prisma/catalogo.ts` y lo que use esos modelos en `prisma/seed.ts` y `scripts/` (para `autorizacion`: dejar en el seed solo la creación de roles y borrar `src/catalogoPermisos*.spec.ts`).
6. **Frontend:** quitar sus rutas en `frontend/src/routes/`, sus enlaces en `SECCIONES` de `Sidebar.tsx` y su carpeta en `frontend/src/modules/` (ver `frontend/AGENTS.md`). Para `autorizacion`: `modules/roles/`, `routes/_authenticated/roles.tsx`, el enlace «Roles» y el botón «Permisos» de `UsuariosTable` con su `AsignacionUsuarioPanel` en `UsuariosPage`.
7. **Contrato API:** `pnpm gen:api` y commitear `schema.gen.ts`.
8. **Cierre:** `pnpm verify`.

Añadir un módulo es lo inverso: `pnpm gen:module <nombre>` crea la carpeta, su modelo Prisma, sus permisos en `prisma/catalogo.ts` y su línea en `src/modules.ts` (skill `crear-modulo`).
