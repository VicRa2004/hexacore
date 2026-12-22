---
name: autenticacion
description: "Flujo de autenticación del backend: access token JWT + refresh token en cookie httpOnly, endpoints /api/auth/*, rotación, expiraciones, recuperación de contraseña, verificación de email, bloqueo por intentos y cómo debe consumirlo el frontend. Úsala al tocar el módulo auth, sesiones, cookies, correos de cuenta o la renovación de tokens en el cliente."
---

# Autenticación con Refresh Tokens (Hexacore)

## Endpoints

| Método | Ruta | Body | Respuesta |
|--------|------|------|-----------|
| POST | `/api/auth/login` | `{ email, password }` | `{ accessToken, usuario }` + cookie, o `{ requiere2fa: true, token2fa }` sin cookie si el usuario tiene 2FA |
| POST | `/api/auth/login/2fa` | `{ token2fa, codigo }` | `{ accessToken, usuario }` + cookie (código TOTP o de recuperación) |
| POST | `/api/auth/registro` | `{ nombre, email, password }` | `{ accessToken, usuario }` + cookie |
| POST | `/api/auth/refresh` | — (lee la cookie) | `{ accessToken }` + cookie nueva |
| POST | `/api/auth/logout` | — (lee la cookie) | `{ mensaje }` y borra la cookie |
| POST | `/api/auth/recuperar-password` | `{ email }` | `{ mensaje }` (igual exista o no el email) |
| POST | `/api/auth/restablecer-password` | `{ token, password }` | `{ mensaje }`; cierra todas las sesiones y desbloquea |
| POST | `/api/auth/verificar-email` | `{ token }` | `{ mensaje }` |
| POST | `/api/auth/verificar-email/reenviar` | — (Bearer) | `{ mensaje }` |
| PUT | `/api/auth/password` | `{ passwordActual, passwordNueva }` (Bearer) | `{ accessToken }` + cookie nueva; revoca el resto de sesiones |
| POST | `/api/auth/logout-todas` | — (Bearer) | `{ mensaje }`; revoca todos los refresh tokens y borra la cookie |
| GET | `/api/auth/sesiones` | — (Bearer + cookie) | `Sesion[]`: una por dispositivo (user agent, último uso), `actual` = la de la cookie |
| DELETE | `/api/auth/sesiones/{id}` | — (Bearer) | `{ mensaje }`; borra el token de esa sesión (no lo revoca: su dispositivo lo reenviará y un revocado reutilizado cerraría todas). `404` si no es tuya o ya no existe |

El refresh token **nunca** viaja en el body: el servidor lo fija en la cookie
`refresh_token` (`HttpOnly`, `SameSite=Strict`, `Path=/api/auth`, `Secure` en
producción). El navegador la envía sola a las rutas de auth y JavaScript no
puede leerla.

Límites por IP: login 5 intentos / 15 min, registro 4 / hora, correos (recuperar
y reenviar verificación) 5 / hora, uso de tokens 10 / 15 min (responden `429`).

Bloqueo por cuenta (además del límite por IP, contra ataques distribuidos): 5
fallos seguidos bloquean la cuenta 15 min (`429`, sin comprobar la contraseña).
Un login correcto o restablecer la contraseña reinician el contador.

## Verificación en dos pasos (TOTP)

- Opcional por usuario. Endpoints (Bearer): `GET /2fa` (`{ activo, codigosRestantes }`),
  `POST /2fa/alta` (`{ secreto, otpauthUri }`, el alta queda pendiente),
  `POST /2fa/activar` `{ codigo }` (activa y devuelve 10 códigos de recuperación),
  `POST /2fa/desactivar` `{ password, codigo }` y `POST /2fa/codigos-recuperacion`
  `{ codigo }` (los regenera). Los códigos de recuperación solo se ven en esas respuestas.
- TOTP RFC 6238 (SHA-1, 6 dígitos, 30 s, ±1 paso) con `node:crypto`
  (`application/services/totp.ts`). Un código ya aceptado no se reutiliza
  (`usr_totp_ultimo_paso`).
- Secreto cifrado con AES-256-GCM (`AesGcmCifrador`) con `TOTP_ENCRYPTION_KEY`, o
  derivado de `JWT_SECRET` si no está (rotar `JWT_SECRET` invalidaría entonces todos
  los 2FA). Códigos de recuperación en `codigo_recuperacion` como hash SHA-256.
- `token2fa`: JWT de 5 min firmado con una clave derivada de `JWT_SECRET`, así que no
  vale como access token. `/login/2fa` tiene límite propio (10 / 15 min por IP) y
  comparte el bloqueo por cuenta: con 2FA, la contraseña correcta **no** reinicia el
  contador (lo hace el código), para que repetirla no dé intentos ilimitados.
- Con sesión, un código incorrecto responde `400` (un `401` haría renovar el token en
  la web). Activar/desactivar publican `auth.2fa_activado` / `auth.2fa_desactivado`
  (auditoría).

## Login social (Google / GitHub)

- Opcional por entorno: un proveedor existe solo con `<PROVEEDOR>_CLIENT_ID` y
  `<PROVEEDOR>_CLIENT_SECRET` (`GET /oauth/proveedores` lista los activos; la web oculta
  los botones si está vacío). Callback a registrar en el proveedor:
  `${APP_URL}/api/auth/oauth/<proveedor>/callback`.
- Vive en `auth` (no es módulo aparte): reutiliza `EmisorSesion`, la cookie del refresh
  y el 2FA. Rutas en `OAuthRouter`, montado en `/api/auth/oauth`.
- Flujo Authorization Code + PKCE (S256): `POST /oauth/{proveedor}/iniciar` (o
  `/vincular` con Bearer) fija la cookie firmada `oauth_estado` (state, verificador y,
  al vincular, el usuario; `SameSite=Lax`, `Path=/api/auth/oauth`, 10 min) y devuelve
  `{ url }`. El proveedor vuelve a `GET /oauth/{proveedor}/callback`, que redirige a
  `${APP_URL}/oauth-callback#codigo=…` (`#vinculada=…` o `#error=…`). La web canjea el
  código en `POST /oauth/canjear`: misma respuesta que `/login` (sesión + cookie o
  `requiere2fa`). El código es un `token_cuenta` de tipo `oauth_login` (2 min, un uso).
- Resolución del usuario (`AutenticarOAuthUseCase`): cuenta ya vinculada
  (`cuenta_oauth`, único por proveedor + id externo y por usuario + proveedor) → usuario
  con el mismo email **verificado por el proveedor** (se vincula) → alta nueva con
  contraseña aleatoria y email verificado. Sin email verificado se rechaza.
- `GET /oauth/cuentas` y `DELETE /oauth/cuentas/{proveedor}` (Bearer) gestionan las
  vinculadas desde el perfil.

## Tokens de un solo uso y correos

- Tabla `token_cuenta` (hash SHA-256, nunca el token en claro), tipos
  `recuperar_password` (1 h) y `verificar_email` (24 h). Pedir uno nuevo
  invalida los anteriores sin usar del mismo tipo.
- `EmisorCorreosCuenta` genera el token y envía el enlace `${APP_URL}/<ruta>?token=…`
  por el puerto `Mailer` (`TOKENS.Mailer`): `ResendMailer` si hay `RESEND_API_KEY`,
  si no `ConsoleMailer` (en prod no imprime el cuerpo, para no filtrar enlaces).
- El registro envía la verificación; un fallo del correo no deshace el registro.
  Verificar el email es informativo (`usuario.emailVerificado`): no bloquea el login.
- En los e2e, `spyOn(container.get(TOKENS.Mailer), "enviar")` captura los enlaces.

---

## Tokens

| Token | Duración | Dónde vive | Configurable en |
|-------|----------|------------|-----------------|
| Access (JWT) | 15 min | No se guarda en BD; la web lo persiste en `localStorage` para sobrevivir a recargas | `JwtService.ts` → `expiresIn` |
| Refresh (opaco) | 7 días | Hash en la tabla `refresh_token`; en el navegador, solo en la cookie httpOnly | `DIAS_EXPIRACION_REFRESH_TOKEN` en `EmisorSesion.ts` y `maxAge` en `refreshTokenCookie.ts` |

- El access token no se puede cancelar antes de que expire; el refresh se revoca con
  `revocado = true`.
- La cookie usa `Path=/api/auth`: la web llama a la API en el **mismo origen** (en
  desarrollo, el proxy `/api` de Vite).

## Cliente web

Todo pasa por `apiClient` (`frontend/src/core/api/client.ts`): añade el `Bearer`, y ante un
`401` renueva y reintenta una vez. No escribir otro cliente ni otra renovación.

- Una sola renovación en vuelo (`refreshPromise`): `/refresh` rota el token, así que dos
  llamadas simultáneas con la misma cookie se invalidarían entre sí.
- Si `/refresh` devuelve `401`, el refresh token ya no vale: cerrar la sesión local e ir al login.
- En logout, llamar a `/api/auth/logout` antes de limpiar el estado local; si no, el
  refresh token sigue vivo en el servidor.
- El refresh token no se copia a `localStorage` ni a JavaScript.
