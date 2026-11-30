# Entorno local de desarrollo (esta máquina)

Este documento describe cómo se instaló y cómo se administra el entorno de desarrollo en esta
máquina Windows específica. Para el despliegue en el servidor de producción, seguir en cambio
[`DEPLOY_CLOUDFLARE.md`](DEPLOY_CLOUDFLARE.md) (Docker).

## Qué se instaló y por qué de esta forma

- **Node.js 24 LTS**: instalado en modo *portable* (`winget install --scope user`), en
  `C:\Users\Lenovo M79\AppData\Local\Microsoft\WinGet\Packages\OpenJS.NodeJS.LTS_...\node-v24.19.0-win-x64`.
  Se usó modo usuario (no el instalador MSI de administrador) porque esta cuenta no puede
  aprobar el diálogo de UAC de forma no interactiva.
- **PostgreSQL 17**: instalado como binarios *portables* (sin servicio de Windows) en
  `C:\Reportes\.tools\pgsql`, con su directorio de datos en `C:\Reportes\.tools\pgdata`.
  **Se detectó que esta máquina ya tiene una instancia de PostgreSQL corriendo como servicio
  de Windows (`PostgreSQL_For_Odoo`, puerto 5432) para una instalación de Odoo existente.**
  No se tocó ese servicio ni su base de datos. La instancia de Pluss_Gestión corre en el
  **puerto 5433** para evitar cualquier conflicto.

## Puertos en uso en esta máquina

| Puerto | Proceso | Notas |
|---|---|---|
| 4000 | Backend Node de Pluss_Gestión (`backend/dist/index.js`) | Sirve la API (`/api`) **y** el frontend compilado (`frontend/dist`) |
| 5433 | PostgreSQL portable de Pluss_Gestión | `C:\Reportes\.tools\pgsql` / `.tools\pgdata` |
| 5432 | PostgreSQL de Odoo (servicio `PostgreSQL_For_Odoo`) | No pertenece a este proyecto; no tocar |
| 5173 | Vite (solo en modo desarrollo) | Normalmente apagado |

`cloudflared` publica el puerto 4000 hacia `https://reportes.plusservicegt.com`
(protegido con Cloudflare Access).

**Todos los usuarios entran por `https://reportes.plusservicegt.com`**, también desde la
oficina. El inicio de sesión lo hace Cloudflare Access (correo + código de verificación); la
aplicación no tiene contraseñas propias. Si alguien abre `http://192.168.0.14:4000` (red local) o
`http://192.168.192.128:4000` (ZeroTier), la aplicación carga pero muestra un aviso para usar el
dominio, porque esas direcciones no pasan por Cloudflare y no hay forma de identificar al usuario.

## Modo normal: producción con arranque automático

Así está funcionando actualmente la aplicación. El script [`start-app.ps1`](../start-app.ps1) se
ejecuta automáticamente al iniciar sesión en Windows (Programador de tareas:
**`PlussGestion-AutoStart`**) y:

1. Inicia PostgreSQL portable en el puerto 5433, si no está ya escuchando.
2. Inicia el backend en modo producción (`node dist/index.js`) en el puerto 4000, si no está ya
   escuchando. El backend sirve también el frontend compilado, así que **no** hace falta un
   proceso aparte para el frontend.

`cloudflared` (servicio de Windows) y el PostgreSQL de Odoo sí arrancan solos al encender la PC.
Pluss_Gestión, en cambio, solo arranca con la tarea anterior, que originalmente se disparaba **al
iniciar sesión**. Para que arranque al encender la PC aunque nadie inicie sesión, ejecutar una sola
vez, en PowerShell **como administrador**, el script
[`configurar-autoarranque.ps1`](../configurar-autoarranque.ps1):

```powershell
powershell -ExecutionPolicy Bypass -File C:\Reportes\configurar-autoarranque.ps1
```

- **URL local**: `http://localhost:4000`
- **Comprobación rápida**: `http://localhost:4000/health` debe responder
  `{"ok":true,"app":"Pluss_Gestión"}`.
- **Logs del backend**: `C:\Reportes\.tools\logs\backend.out.log` y `backend.err.log`.
- **Log de PostgreSQL**: `C:\Reportes\.tools\pg.log`.

Para arrancarlo a mano (por ejemplo, si se detuvo el backend), basta con ejecutar el script:

```powershell
powershell -ExecutionPolicy Bypass -File C:\Reportes\start-app.ps1
```

> El script espera 10 segundos al inicio (pensado para el arranque de Windows) y solo levanta
> lo que no esté corriendo ya.

### Aplicar cambios de código en producción

Como el backend ejecuta el código **compilado**, después de modificar el código hay que
recompilar y reiniciar el proceso de Node:

```powershell
$env:Path += ";C:\Users\Lenovo M79\AppData\Local\Microsoft\WinGet\Packages\OpenJS.NodeJS.LTS_Microsoft.Winget.Source_8wekyb3d8bbwe\node-v24.19.0-win-x64"
cd C:\Reportes\frontend; npm run build
cd C:\Reportes\backend;  npm run build
# Detener el backend actual (el proceso node.exe que escucha en el puerto 4000)
Stop-Process -Id (Get-NetTCPConnection -LocalPort 4000 -State Listen).OwningProcess
powershell -ExecutionPolicy Bypass -File C:\Reportes\start-app.ps1
```

## Modo desarrollo (opcional, con recarga automática)

Solo para trabajar en el código. **Primero hay que detener el backend de producción**, porque
también usa el puerto 4000 (ver el comando `Stop-Process` de la sección anterior).

```powershell
# 1. Iniciar PostgreSQL portable (puerto 5433), si no está corriendo
& "C:\Reportes\.tools\pgsql\bin\pg_ctl.exe" -D "C:\Reportes\.tools\pgdata" -l "C:\Reportes\.tools\pg.log" start

# 2. Agregar Node.js al PATH de la sesión de PowerShell actual
$env:Path += ";C:\Users\Lenovo M79\AppData\Local\Microsoft\WinGet\Packages\OpenJS.NodeJS.LTS_Microsoft.Winget.Source_8wekyb3d8bbwe\node-v24.19.0-win-x64"

# 3. Backend (puerto 4000)
cd C:\Reportes\backend
npm run dev

# 4. Frontend (puerto 5173), en otra terminal
cd C:\Reportes\frontend
npm run dev
```

Luego abrir `http://localhost:5173` en el navegador. Al terminar, cerrar ambos procesos y volver
a ejecutar `start-app.ps1` para dejar la aplicación en modo producción.

## Cómo detener PostgreSQL portable

```powershell
& "C:\Reportes\.tools\pgsql\bin\pg_ctl.exe" -D "C:\Reportes\.tools\pgdata" stop
```

## Acceso a la aplicación (Cloudflare Access)

- **URL**: https://reportes.plusservicegt.com
- **Administrador principal**: centrodeatencion@plusservicegt.com
- **Cómo se ingresa**: Cloudflare pide el correo y envía un código de verificación a ese buzón.
  No hay contraseña.
- **Configuración** (`backend/.env`): `CF_ACCESS_TEAM_DOMAIN=https://plusservice.cloudflareaccess.com`
  y `CF_ACCESS_AUD` = *Application Audience (AUD) Tag* de la aplicación en Zero Trust → Access →
  Applications. El backend valida con ellos el JWT que Cloudflare adjunta a cada petición.
- **Para dar acceso a una persona** hacen falta dos cosas:
  1. Que su correo esté permitido en la política de la aplicación en Cloudflare Access.
  2. Que exista como usuario **activo con ese mismo correo** en Administrativo → Usuarios, que es
     donde se define su rol (Administrador, Gerencial o Técnico). Los usuarios con "correo
     pendiente" (`dpi-…@pendiente.plusservicegt.com`) no pueden entrar hasta registrar su correo real.
- **Modo desarrollo** (`npm run dev`, sin Cloudflare): definir `CF_ACCESS_DEV_EMAIL=<correo>` en
  `backend/.env` para simular la identidad. Se ignora cuando `NODE_ENV=production`.
- Base de datos: usuario `plustrack`, base `plustrack`, `localhost:5433`. La cadena de conexión
  completa, con la contraseña, está en `DATABASE_URL` de `backend/.env` (generado
  automáticamente y **no** incluido en control de versiones).

## Solución de problemas: la aplicación no carga o tarda mucho

Esta PC tiene solo ~3.7 GB de RAM y ejecuta a la vez Odoo (con su PostgreSQL), Pluss_Gestión
(con otro PostgreSQL), `cloudflared` y normalmente Chrome. Cuando se queda sin memoria, Windows
mueve el backend a disco y este deja de responder durante varios segundos o minutos, aunque el
puerto 4000 siga abierto. En `pg.log` aparecen entonces avisos como *"proceso ayudante
autovacuum tomó demasiado tiempo para iniciarse"* o *"ya tenemos demasiados clientes"*.

Pasos para revisar (29/09/2026 se diagnosticó exactamente este caso):

1. Abrir `http://localhost:4000/health`. Si responde después de un rato, el problema es falta de
   memoria, no un error de la aplicación.
2. Revisar la memoria libre en el Administrador de tareas. Cerrar Chrome o pestañas y otras
   aplicaciones pesadas que no se estén usando.
3. Revisar `C:\Reportes\.tools\logs\backend.err.log`. Si tiene errores, el problema es otro.
4. Si sigue lento, reiniciar la PC; `start-app.ps1` vuelve a levantar todo al iniciar sesión.

**Solución definitiva recomendada:** ampliar la RAM a 8 GB o más.

## Notas

- `backend/.env` tiene `TELEGRAM_ENABLED=false` / `EMAIL_ENABLED=false` /
  `GEMINI_ENABLED=false` para desarrollo local sin credenciales externas. El PDF ejecutivo usará
  un resumen generado localmente (sin IA) mientras `GEMINI_ENABLED=false`.
- Puppeteer descargó su propio Chromium (~200 MB) en `%USERPROFILE%\.cache\puppeteer` durante
  `npm install`; la generación de PDF ya fue probada y funciona.
- `C:\Reportes\.tools` (Node portable descargado por winget vive fuera de esta carpeta; solo
  PostgreSQL portable vive aquí) no debe subirse a control de versiones — ya está cubierto por
  patrones genéricos, pero conviene agregarlo explícitamente a `.gitignore` si se inicializa git
  en este directorio.
