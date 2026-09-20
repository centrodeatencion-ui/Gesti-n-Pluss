# Pluss_Gestión — Gestión de proyectos, avances y reportes

Aplicación web para administrar proyectos tecnológicos (CCTV, redes, fibra óptica, cableado
estructurado, sistemas eléctricos, internet satelital Starlink, etc.), controlar avances
diarios de técnicos, almacenar evidencia fotográfica y documental, generar reportes en PDF
(con apoyo de IA) y ofrecer dashboards administrativos y gerenciales con semáforo de proyectos.

Ver el detalle de arquitectura y decisiones técnicas en [`docs/ARQUITECTURA.md`](docs/ARQUITECTURA.md),
la guía de despliegue detrás de Cloudflare Zero Trust en [`docs/DEPLOY_CLOUDFLARE.md`](docs/DEPLOY_CLOUDFLARE.md),
la estrategia de respaldos en [`docs/BACKUPS.md`](docs/BACKUPS.md), y cómo levantar/detener el
entorno ya instalado en esta máquina en [`docs/ENTORNO_LOCAL.md`](docs/ENTORNO_LOCAL.md).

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
> login → cambio de contraseña forzado → dashboard → creación de proyecto probado en el navegador.
> Docker no se instaló en esta máquina (requiere WSL2/reinicio); para producción seguir
> `docs/DEPLOY_CLOUDFLARE.md`. Ver `docs/ENTORNO_LOCAL.md` para reiniciar los servidores locales
> tras reiniciar la PC.

## Primera puesta en marcha (con Docker — recomendado)

```bash
cp .env.example .env
# Editar .env: contraseñas de PostgreSQL, secretos JWT (openssl rand -base64 48),
# ADMIN_INITIAL_PASSWORD, y opcionalmente Telegram/SMTP/Gemini.

docker compose build
docker compose up -d
docker compose exec backend npx tsx prisma/seed.ts
```

- Backend disponible en `http://localhost:4000` (uso interno, normalmente no se expone).
- Frontend disponible en `http://localhost:8080`.
- Inicia sesión con `ADMIN_EMAIL` / `ADMIN_INITIAL_PASSWORD` definidos en `.env`; el sistema
  forzará el cambio de contraseña en el primer inicio de sesión.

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

> Para desarrollo local sobre `http://localhost` (sin HTTPS), agrega `COOKIE_SECURE=false` en
> `backend/.env`; de lo contrario el navegador descartará las cookies de sesión al no haber TLS.
> En producción, detrás de Cloudflare, debe quedar en `true`.

### Frontend

```bash
cd frontend
npm install
npm run dev
```

El frontend en desarrollo (`npm run dev`, puerto 5173) usa un proxy de Vite hacia
`http://localhost:4000` para las llamadas a `/api` (ver `frontend/vite.config.ts`).

## Cuentas y contraseñas iniciales

- El primer usuario administrador se crea automáticamente al iniciar el backend (o al correr el
  seed) usando `ADMIN_EMAIL` y `ADMIN_INITIAL_PASSWORD` de `.env`, **solo si no existe ningún
  usuario en la base de datos**.
- Los usuarios creados posteriormente por el administrador reciben una contraseña temporal
  (`DEFAULT_TEMP_PASSWORD` o una por defecto) y deben cambiarla en su primer inicio de sesión.
- El administrador puede resetear la contraseña de cualquier usuario desde
  **Administrativo → Usuarios**.

## Roles

- **Administrador**: crea proyectos, gestiona usuarios, asigna/desasigna técnicos, administra
  información financiera, configura el sistema, resetea contraseñas.
- **Gerencial**: visualiza todos los proyectos y dashboards, genera reportes, asigna/desasigna
  técnicos, pausa/reactiva proyectos; no puede eliminar proyectos ni gestionar usuarios.
- **Técnico**: ve únicamente los proyectos donde participa (actual o históricamente), registra
  avances diarios con fotografías, reporta obstáculos, ve su puntuación y el ranking mensual.

## Qué quedó implementado en esta primera versión funcional

Autenticación con cambio de contraseña forzado, gestión de usuarios/clientes, creación y ciclo
de vida de proyectos (borrador → activo → pausado/reactivado → finalizado), asignación de
técnicos con historial, reportes diarios con fotografías y control de horario efectivo,
obstáculos/solicitudes de apoyo con notificación automática, fases por plantilla, documentos y
planos versionados, dashboard con semáforo configurable y filtros, alertas de reportes
faltantes (con notificación a Telegram y penalización de puntos), ranking mensual de técnicos,
reportes PDF (diario, ejecutivo con resumen generado por Gemini, histórico), notificaciones
internas, auditoría completa y búsqueda global.

## Pendiente / siguientes iteraciones sugeridas

- Exportación a Excel/CSV desde el dashboard.
- Pruebas automatizadas (unitarias, de integración y end-to-end) — la base de código está
  organizada por módulos para facilitar agregarlas (`backend/tests`, `vitest` ya configurado).
- Pulido de UX/diseño una vez validado el flujo con usuarios reales (técnicos en campo).
- Verificación de compilación e instalación de dependencias en un entorno con Node.js/Docker,
  dado que este entorno de desarrollo no contaba con ellos instalados.
