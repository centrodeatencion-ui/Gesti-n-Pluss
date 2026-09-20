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

## Cómo iniciar todo después de reiniciar la PC

Como PostgreSQL se instaló en modo portable (no como servicio), hay que arrancarlo manualmente
cada vez que se reinicie la máquina:

```powershell
# 1. Iniciar PostgreSQL portable (puerto 5433)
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

Luego abrir `http://localhost:5173` en el navegador.

## Cómo detener PostgreSQL portable

```powershell
& "C:\Reportes\.tools\pgsql\bin\pg_ctl.exe" -D "C:\Reportes\.tools\pgdata" stop
```

## Credenciales de acceso (entorno local)

- **URL**: http://localhost:5173
- **Correo**: centrodeatencion@plusservicegt.com
- **Contraseña**: la que se estableció al cambiar la contraseña temporal inicial
  (`Pluss2026**`) en el primer inicio de sesión.
- Base de datos: `postgresql://plustrack:cfUVqiLX4ObKVOu0sKLdteta@localhost:5433/plustrack`
  (ver `backend/.env`, generado automáticamente y **no** incluido en control de versiones).

## Notas

- `backend/.env` tiene `COOKIE_SECURE=false` y `TELEGRAM_ENABLED=false` / `EMAIL_ENABLED=false` /
  `GEMINI_ENABLED=false` para desarrollo local sin credenciales externas. El PDF ejecutivo usará
  un resumen generado localmente (sin IA) mientras `GEMINI_ENABLED=false`.
- Puppeteer descargó su propio Chromium (~200 MB) en `%USERPROFILE%\.cache\puppeteer` durante
  `npm install`; la generación de PDF ya fue probada y funciona.
- `C:\Reportes\.tools` (Node portable descargado por winget vive fuera de esta carpeta; solo
  PostgreSQL portable vive aquí) no debe subirse a control de versiones — ya está cubierto por
  patrones genéricos, pero conviene agregarlo explícitamente a `.gitignore` si se inicializa git
  en este directorio.
