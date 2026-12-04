# Publicar reportes.plusservicegt.com (servidor DESKTOP-6GCO4CO)

## Arquitectura (igual que presupuestos.plusservicegt.com)

```
Navegador ──HTTPS──> Cloudflare (proxy + Access) ──HTTPS :443──> nginx-odoo (C:\nginx-odoo)
                                                                   ├─ reportes.plusservicegt.com ─> http://127.0.0.1:4000  (Pluss_Gestión)
                                                                   └─ cualquier otro (default) ───> http://127.0.0.1:8069  (Odoo)
Pluss_Gestión ──> PostgreSQL portable 127.0.0.1:5433 (propio, NO el 5432 de Odoo)
Pluss_Gestión ──> Odoo API JSON-2 http://127.0.0.1:8069/json/2 (presupuestos)
```

| Puerto | Qué | Expuesto |
|---|---|---|
| 443 / 80 | nginx-odoo (único punto de entrada) | Sí, por el router hacia Cloudflare |
| 4000 | Backend + frontend de Pluss_Gestión | No: escucha solo en 127.0.0.1 |
| 5433 | PostgreSQL de Pluss_Gestión | No (localhost) |
| 8069 / 5432 | Odoo y su PostgreSQL | No (localhost) |

**No hay que abrir puertos nuevos en el router**: reportes entra por el mismo 443 que presupuestos;
nginx distingue por el nombre de dominio.

## Pasos que faltan (requieren al dueño)

1. **Reiniciar nginx como administrador** (la configuración ya está escrita y validada con `nginx -t`):
   ```powershell
   Restart-Service nginx-odoo
   ```
   Corta Odoo 1–2 segundos. Si algo falla, el respaldo está en `C:\nginx-odoo\conf\nginx.conf.bak-*`.
2. **Autoarranque como servicios de Windows** (PowerShell como administrador, una sola vez). Crea
   `Reportes-PostgreSQL` y `Reportes-App`, que arrancan al encender la PC aunque nadie inicie sesión y se
   reinician solos si se caen; desactiva la tarea `Reportes-AutoStart`:
   ```powershell
   powershell -ExecutionPolicy Bypass -File C:\Reportes\deploy\instalar-servicios.ps1
   ```
   Reiniciar la app: `Restart-Service Reportes-App`. Quitar los servicios y volver a la tarea:
   el mismo script con `-Desinstalar`.
   > 23/11/2026: tras un reinicio la tarea `Reportes-AutoStart` arrancó PostgreSQL pero se quedó colgada
   > antes de lanzar el backend (postgres heredaba el pipe de `pg_ctl ... | Out-Null`). Corregido en
   > `start-app.ps1`; los servicios evitan además depender del Programador de tareas.
3. **Cloudflare → DNS**: crear `reportes` igual que `presupuestos` (mismo destino), con proxy activado (nube naranja).
4. **Cloudflare → SSL/TLS**: el modo actual ya es "Completo" (Full), porque presupuestos funciona con un
   certificado de la CA local. Mejora recomendada: crear un *Origin Certificate* (SSL/TLS → Servidor de
   origen) para `reportes.plusservicegt.com`, guardarlo como
   `C:\nginx-odoo\conf\certs\reportes.plusservicegt.com.origin.crt` / `.origin.key`, volver a ejecutar
   `deploy\publicar-nginx.ps1` y subir a "Completo (estricto)".
5. **Cloudflare Zero Trust → Access**: lo más simple es agregar `reportes.plusservicegt.com` como
   *hostname adicional* de la aplicación que ya existía para gestionpluss: así el AUD no cambia y
   `CF_ACCESS_AUD` en `backend\.env` sigue sirviendo. Si se crea una aplicación nueva, copiar su AUD a
   `CF_ACCESS_AUD` y reiniciar el backend.
6. **Equipo anterior (Lenovo M79)**: si sigue corriendo la copia vieja (gestionpluss), apagarla o
   redirigirla, para no tener dos bases de datos que se separan.
7. **Firma del acta de entrega por el cliente (02/12/2026)**: el cliente abre
   `https://reportes.plusservicegt.com/firma/<enlace>` sin cuenta, así que esa ruta debe saltarse Cloudflare
   Access. En Zero Trust → Access → Applications → *Add an application* → *Self-hosted*:
   - Nombre: `Reportes - firma de actas`; dominio `reportes.plusservicegt.com`, **ruta `firma`**.
   - Política: acción **Bypass**, incluir **Everyone**.
   Cloudflare aplica la aplicación con la ruta más específica, así que el resto del sitio sigue protegido.
   La seguridad de `/firma` la da el enlace (aleatorio, de un solo firmante, vence a los 30 días y se
   invalida al reenviar o cancelar). Sin este paso, el cliente ve la pantalla de inicio de sesión de Cloudflare.
   La misma regla cubre la firma del Anexo I (`/firma/anexo/<enlace>`, 03/12/2026): no hace falta otra.

## Odoo

- Variables en `backend\.env`: `ODOO_ENABLED`, `ODOO_URL` (http://127.0.0.1:8069), `ODOO_DB` (plusservice),
  `ODOO_API_KEY`, `ODOO_PUBLIC_URL`.
- La API key debe ser de un usuario **con permiso de lectura en Ventas** (no hace falta administrador).
  Para cambiarla: Odoo → Mi perfil → Seguridad de la cuenta → Nueva clave API; reemplazarla en `.env` y
  reiniciar el backend (`Stop-Process` del proceso en el puerto 4000 y `start-app.ps1 -NoWait`).
- En la app: **Administrativo → Presupuestos Odoo** (búsqueda, detalle con líneas, vincular a proyecto,
  importar cliente) y en cada proyecto **Finanzas → Presupuesto en Odoo** (actualizar / quitar vínculo).
- Se sincroniza solo cada hora de 6:00 a 20:00. Si Odoo cae, solo fallan esas pantallas.

## Otra aplicación en el futuro

```powershell
# 1) Instalar (Node, PostgreSQL propio en otro puerto, .env, build, autoarranque)
powershell -ExecutionPolicy Bypass -File C:\NuevaApp\deploy\instalar.ps1 -Domain nueva.plusservicegt.com -Port 4010 -PgPort 5434 -DbName nueva
# 2) Publicar con HTTPS en el mismo nginx (como administrador)
powershell -ExecutionPolicy Bypass -File C:\NuevaApp\deploy\publicar-nginx.ps1 -Domain nueva.plusservicegt.com -Port 4010
```
Requisitos de la app: carpetas `backend/` y `frontend/`, `.env.example`, `npm run build`, y que el backend
lea `PORT`/`HOST` del `.env`. Puertos reservados: 4000 reportes, 5433 su PostgreSQL, 5432/8069 Odoo.
