# Pluss_Gestión — Gestión de proyectos, avances y reportes

Aplicación web para administrar proyectos tecnológicos (CCTV, redes, fibra óptica, cableado
estructurado, sistemas eléctricos, internet satelital Starlink, etc.), controlar avances
diarios de técnicos, almacenar evidencia fotográfica y documental, generar reportes en PDF
(con apoyo de IA) y ofrecer dashboards administrativos y gerenciales con semáforo de proyectos.

Ver el detalle de arquitectura y decisiones técnicas en [`docs/ARQUITECTURA.md`](docs/ARQUITECTURA.md),
la guía de despliegue detrás de Cloudflare Zero Trust en [`docs/DEPLOY_CLOUDFLARE.md`](docs/DEPLOY_CLOUDFLARE.md),
la estrategia de respaldos en [`docs/BACKUPS.md`](docs/BACKUPS.md), y cómo levantar/detener el
entorno ya instalado en esta máquina en [`docs/ENTORNO_LOCAL.md`](docs/ENTORNO_LOCAL.md).

> **Servidor actual (09/11/2026): DESKTOP-6GCO4CO**, publicado como `https://reportes.plusservicegt.com`
> detrás del nginx de Odoo, con integración de presupuestos de Odoo 20. Ver
> [`docs/PUBLICAR_REPORTES.md`](docs/PUBLICAR_REPORTES.md), el instalador reutilizable
> [`deploy/instalar.ps1`](deploy/instalar.ps1) + [`deploy/publicar-nginx.ps1`](deploy/publicar-nginx.ps1), y el
> contraste con los estándares en [`docs/CUMPLIMIENTO_ESTANDARES.md`](docs/CUMPLIMIENTO_ESTANDARES.md).
> `configurar-autoarranque.ps1` quedó obsoleto (era del equipo anterior): lo reemplaza `deploy/instalar.ps1`.

## Estructura del repositorio

```
backend/    API REST (Node.js + TypeScript + Express + Prisma + PostgreSQL)
frontend/   SPA (React + TypeScript + Vite + Tailwind CSS)
docs/       Documentación de arquitectura, despliegue y respaldos
docker-compose.yml   Orquestación para despliegue en servidor propio
.env.example          Plantilla de variables de entorno (copiar a .env)
```

## Requisitos

- Node.js 20+ y npm (para desarrollo local sin Docker).
- Docker y Docker Compose (recomendado para producción y para levantar PostgreSQL fácilmente).
- Una cuenta de Cloudflare con Zero Trust configurado (para el despliegue final).

> **Estado verificado:** en esta máquina se instaló Node.js 24 (modo portable) y PostgreSQL 17
> (binarios portables, puerto 5433 para no chocar con una instancia de PostgreSQL ya existente
> usada por Odoo). Se ejecutaron con éxito: migración de base de datos, seed inicial, `tsc --noEmit`
> y `npm run build` en backend y frontend, generación de PDF con Puppeteer, y un flujo completo de
> login → dashboard → creación de proyecto probado en el navegador. (El login con contraseña se
> reemplazó el 29/09/2026 por Cloudflare Access.)
> Docker no se instaló en esta máquina (requiere WSL2/reinicio); para producción seguir
> `docs/DEPLOY_CLOUDFLARE.md`. Ver `docs/ENTORNO_LOCAL.md` para reiniciar los servidores locales
> tras reiniciar la PC.

## Primera puesta en marcha (con Docker — recomendado)

```bash
cp .env.example .env
# Editar .env: contraseña de PostgreSQL, CF_ACCESS_TEAM_DOMAIN / CF_ACCESS_AUD (Cloudflare Access),
# ADMIN_EMAIL, y opcionalmente Telegram/SMTP/Gemini.

docker compose build
docker compose up -d
docker compose exec backend npx tsx prisma/seed.ts
```

- Backend disponible en `http://localhost:4000` (uso interno, normalmente no se expone).
- Frontend disponible en `http://localhost:8080`.
- El acceso se hace por el dominio protegido con Cloudflare Access, usando el correo `ADMIN_EMAIL`
  (Cloudflare envía un código de verificación; no hay contraseña).

## Desarrollo local sin Docker

### Backend

```bash
cd backend
cp ../.env.example .env   # ajustar DATABASE_URL a una instancia local de PostgreSQL
npm install
npx prisma migrate dev --name init
npm run prisma:seed
npm run dev
```

> Para desarrollo local (sin Cloudflare delante), agrega `CF_ACCESS_DEV_EMAIL=<correo registrado>`
> en `backend/.env` para simular la identidad de Cloudflare Access. Se ignora con `NODE_ENV=production`.

### Frontend

```bash
cd frontend
npm install
npm run dev
```

El frontend en desarrollo (`npm run dev`, puerto 5173) usa un proxy de Vite hacia
`http://localhost:4000` para las llamadas a `/api` (ver `frontend/vite.config.ts`).

## Acceso y cuentas (Cloudflare Access)

- No hay contraseñas: la identidad la verifica Cloudflare Access (correo + código) y el backend
  valida el JWT de Cloudflare en cada petición (`backend/src/middleware/auth.ts`).
- El primer usuario administrador se crea automáticamente al iniciar el backend (o al correr el
  seed) con `ADMIN_EMAIL` de `.env`, **solo si no existe ningún usuario en la base de datos**.
- Para dar acceso a alguien: permitir su correo en la política de Cloudflare Access **y** crearlo
  (activo, con ese mismo correo y su rol) en **Administrativo → Usuarios**.

## Roles

- **Administrador**: crea proyectos, gestiona usuarios, asigna/desasigna técnicos, administra
  información financiera, configura el sistema.
- **Gerencial**: visualiza todos los proyectos y dashboards, genera reportes, asigna/desasigna
  técnicos, pausa/reactiva proyectos; no puede eliminar proyectos ni gestionar usuarios.
- **Técnico**: ve únicamente los proyectos donde participa (actual o históricamente), registra
  avances diarios con fotografías, reporta obstáculos, ve su puntuación y el ranking mensual.

## Qué quedó implementado en esta primera versión funcional

Autenticación con Cloudflare Access (sin contraseñas propias), gestión de usuarios/clientes, creación y ciclo
de vida de proyectos (borrador → activo → pausado/reactivado → finalizado), asignación de
técnicos con historial, reportes diarios con fotografías y control de horario efectivo,
obstáculos/solicitudes de apoyo con notificación automática, fases por plantilla, documentos y
planos versionados, dashboard con semáforo configurable y filtros, alertas de reportes
faltantes (con notificación a Telegram y penalización de puntos), ranking mensual de técnicos,
reportes PDF (diario, ejecutivo con resumen generado por Gemini, histórico), notificaciones
internas, auditoría completa y búsqueda global.

## Informes de trabajo para el cliente (23/11/2026)

En cada proyecto, pestaña **Informes** (solo Administrador y Gerencial): se inicia un informe con
plantilla (mantenimiento preventivo, reparación de puntos de red, cableado estructurado o en blanco),
se suben fotos de **Antes / Trabajo realizado / Después** (o se copian de los reportes diarios de los
técnicos) y se descarga el PDF con el formato de los reportes Word de Plusservice: portada con el
**logo del cliente** (Administrativo → Clientes → Editar → Logo), encabezado Plusservice en cada
página, antes y después lado a lado y observaciones. Código: `backend/src/modules/workReports/`.

### Informes del día, de avance y final (24/11/2026)

- **Informe del día**: cada técnico lo genera desde su reporte diario (pestaña Informes → "Generar
  informe de hoy"); administración lo ve y descarga en formato de informe (RD-<proyecto>-<fecha>).
- **Informe de avance** (INF-000001-AV): informe general + bitácora de todos los informes del día
  enviados desde la fecha de inicio, avance por fase y trazabilidad.
- **Informe final** (INF-000001-F): cierra el informe con fecha de cierre; puede reabrirse.
- **✨ Mejorar con Gemini**: reescribe trabajos, observaciones, conclusiones y descripciones de fotos
  como técnico instalador y lo guarda (reintenta si Gemini está saturado; nunca cambia cantidades).
- Pie de página con enlaces a sitio web, WhatsApp y correo: configurables con `COMPANY_*` en `.env`.
- Se retiró el antiguo "reporte de avance con IA" de la pestaña Reportes PDF.

### Plantillas de informe y cierre de proyecto (30/11/2026)

- **Plantilla del proyecto**: se elige al crear el proyecto (o en Informes → "Cambiar plantilla"), con
  búsqueda sin acentos y previsualización (para qué sirve, opciones, fases, fotos que pide, detalle
  técnico, trabajos, esquema y referencia normativa). Catálogo en
  `frontend/src/pages/projects/tabs/workReportTemplates.ts` (18 plantillas basadas en lo que más se
  cotiza en Odoo; Starlink con opción "Incluye UniFi Cloud Gateway").
- La plantilla crea las **fases sugeridas**, precarga el **informe general** (incluye "Detalle técnico
  de la instalación" y "Esquema de la solución" en el PDF) y muestra a los técnicos una **guía** en su
  informe del día: actividades con un toque y fotos pedidas una por una (se suben con su descripción).
- **✔ Finalizar reporte** (administración): cierra el informe como FINAL y concluye el proyecto
  (Finalizado, avance 100 %, historial de estados). El PDF muestra "FINALIZADO" en portada y datos.

## Pendiente / siguientes iteraciones sugeridas

- Exportación a Excel/CSV desde el dashboard.
- Pruebas automatizadas (unitarias, de integración y end-to-end) — la base de código está
  organizada por módulos para facilitar agregarlas (`backend/tests`, `vitest` ya configurado).
- Pulido de UX/diseño una vez validado el flujo con usuarios reales (técnicos en campo).
- Verificación de compilación e instalación de dependencias en un entorno con Node.js/Docker,
  dado que este entorno de desarrollo no contaba con ellos instalados.
