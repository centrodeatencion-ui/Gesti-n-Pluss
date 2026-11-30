# Pluss_Gestión frente a los estándares (CEN / BASE / MJ / QA)

Revisión del 09/11/2026. Solo se evalúan las reglas que **aplican** a esta app (Node + PostgreSQL
en un servidor Windows propio, sin Oracle ni AWS). ✅ cumple · 🟡 parcial · ❌ falta · ➖ no aplica.

## Lo que ya cumple

| Regla | Estado | Evidencia |
|---|---|---|
| Backend manda; la UI solo muestra | ✅ | `requireAuth` + `requireRole` en cada ruta; `assertProjectAccess` por proyecto |
| Login solo con Cloudflare Access, sin contraseñas | ✅ | `middleware/auth.ts`, `lib/cloudflareAccess.ts` (firma, `aud`, `iss`) |
| Falla cerrado | ✅ | En producción, sin `CF_ACCESS_*` el backend no arranca; sin token → 401 |
| Correo no registrado → rechazo | 🟡 | Devuelve 403 con mensaje (BASE pide 404 uniforme) |
| Validación de entradas | ✅ | Zod en controladores |
| Secretos en `.env` fuera de git | ✅ | `.gitignore` cubre `.env`, `.tools/` |
| Auditoría | ✅ | `AuditLog` en acciones sensibles, incluidas las nuevas de Odoo |
| Migraciones solo aditivas, con su porqué | ✅ | La nueva `20261109230000_add_odoo_links` lo sigue (cabecera + consulta de verificación) |
| Archivos fuera de la base | ✅ | `STORAGE_ROOT`; la base guarda la ruta |
| Integraciones con tiempo de espera, error en el log y degradación | ✅ | Odoo: timeout 10 s, log, 502 sin traza; la app sigue si Odoo cae |
| Fuente única / copias declaradas | ✅ | Odoo es dueño del presupuesto; `odooOrderId` + `odooSyncedAt` marcan la copia |
| Idempotencia | ✅ | Revincular el mismo presupuesto o reimportar el cliente no falla ni duplica |
| Paginación con máximo 100 | ✅ | Solo en `/api/odoo/quotations` (`pageSize` ≤ 100); otros listados no paginan |
| `/health` con versión | ✅ | Agregado hoy |
| Solo alcanzable por Cloudflare | ✅ | Agregado hoy: `HOST=127.0.0.1`; solo nginx (443) llega al backend |
| Cierre ordenado (SIGTERM) | ✅ | Agregado hoy en `index.ts` |
| Separación de funciones, allowlist por rol | 🟡 | Roles por ruta, pero sin "nadie aprueba dos etapas seguidas" (la app no tiene aprobaciones en cadena) |

## Lo que falta (en orden de valor)

| Regla | Estado | Propuesta |
|---|---|---|
| Pruebas automatizadas | ❌ | `vitest` y `supertest` instalados pero `tests/` vacío. Mínimo MJ §9: health, ruta sin sesión = 401, token manipulado, 404 uniforme, y servicio de Odoo con `fetch` simulado |
| CI (build + typecheck + test en cada push) | ❌ | No hay remoto/CI; al menos un script `verificar.ps1` local antes de desplegar |
| Versiones exactas de dependencias | ❌ | `package.json` usa `^`; fijar y correr `npm audit --omit=dev` |
| Deploy con respaldo y vuelta atrás | 🟡 | `instalar.ps1` respalda `.env` y `nginx.conf`; falta conservar `dist` anterior y volver si `/health` no responde |
| Respaldos de PostgreSQL probados | 🟡 | Ver `docs/BACKUPS.md`; programar `pg_dump` diario de 5433 y probar una restauración |
| CSRF | 🟡 | Cookie `CF_Authorization` es SameSite=Lax; las apps en subdominios de plusservicegt.com son "mismo sitio". Agregar double-submit (CEN §4.3) |
| Límite de peticiones por IP real | 🟡 | `express-rate-limit` existe; usar `CF-Connecting-IP` y `trust proxy` = 2 (Cloudflare + nginx) |
| Node fijado (`.nvmrc`) | ❌ | Fijar `24` en `.nvmrc` y `engines` |
| TypeScript estricto extra | 🟡 | Revisar `noUncheckedIndexedAccess` / `exactOptionalPropertyTypes` (MJ) |
| Formato de respuesta `{success,data}` | ⚖️ | La app usa `{recurso}` / `{error}`; cambiarlo rompe el frontend sin ganancia clara |
| Identificadores en español | ⚖️ | El código usa inglés; los textos visibles están en español |

## No aplica aquí

Oracle, Knex, utPLSQL, APEX/RDS, Java, AWS S3/Bedrock (la app usa Gemini y disco local),
DynamoDB, agentes de equipo, systemd (Windows → tarea programada).
Si la app pasa a la plataforma de AgroAmérica, esto sí aplicaría y requiere migrar de motor.
