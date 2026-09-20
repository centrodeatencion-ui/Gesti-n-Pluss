# Arquitectura de Pluss_Gestión

## Stack tecnológico y justificación

| Capa | Tecnología | Justificación |
|------|------------|----------------|
| Backend | Node.js 20 + TypeScript + Express | Amplio soporte, tipado estático, ecosistema maduro, fácil de operar en servidor propio sin dependencias exóticas. |
| ORM / Base de datos | Prisma + PostgreSQL 16 | PostgreSQL es robusto para datos relacionales con integridad referencial fuerte (proyectos, asignaciones, auditoría). Prisma da migraciones versionadas y tipado end-to-end. |
| Autenticación | JWT (access + refresh) en cookies `httpOnly` + bcrypt | Evita almacenar sesión en el cliente de forma insegura; refresh tokens revocables en base de datos. |
| Archivos | Sistema de archivos del servidor (`/data/storage`) + metadatos en PostgreSQL | Evita inflar la base de datos con binarios; permite backups y políticas de almacenamiento independientes. |
| PDF | Puppeteer (HTML → PDF) | Permite maquetar reportes complejos (tablas, fotos, semáforo) con CSS en vez de librerías de bajo nivel. |
| IA | Google Gemini (API REST) | Solicitado explícitamente para resúmenes ejecutivos; se usa solo como asistente de redacción, nunca escribe directamente en la base de datos. |
| Frontend | React + TypeScript + Vite + Tailwind CSS | SPA rápida de desarrollar, tipado compartido con el backend vía contratos, Tailwind acelera una UI consistente y responsive. |
| Notificaciones | Telegram Bot API + SMTP (Nodemailer) | Cumple el requerimiento de notificar por Telegram y correo sin atar el sistema a un proveedor específico (todo por variables de entorno). |
| Contenedores | Docker + Docker Compose | Despliegue reproducible en servidor propio detrás de Cloudflare Tunnel. |

## Decisiones técnicas relevantes tomadas de forma autónoma

1. **Un único servicio backend monolítico modular** (no microservicios): el volumen de uso
   (una empresa, equipo técnico acotado) no justifica la complejidad operativa de
   microservicios. Los módulos están separados por dominio (`src/modules/*`) para poder
   evolucionar hacia servicios independientes si el negocio crece.
2. **Control de acceso a proyectos por asignación histórica**: un técnico puede ver un proyecto
   si tiene o tuvo alguna asignación (responsable o apoyo), lo que resuelve el requisito de
   "rotación de técnicos sin pérdida de conocimiento" sin exponer proyectos ajenos (anti-IDOR).
3. **Semáforo calculado dinámicamente** (no almacenado) a partir de: brecha de avance
   esperado/real, obstáculos abiertos, días hábiles sin reporte y fases retrasadas, con
   umbrales configurables en `system_settings`. Se recalcula en cada consulta para reflejar
   siempre el estado real.
4. **Integridad de reportes diarios**: una vez `SUBMITTED`, un reporte no puede editarse
   libremente; solo un administrador/gerencial puede solicitar corrección, lo que reabre el
   reporte a `DRAFT` dejando auditoría completa del snapshot anterior.
5. **Puntuación de técnicos basada en calidad, no en volumen**: los puntos se otorgan por
   cumplimiento (a tiempo, con evidencia, con objetivo del día siguiente, obstáculos bien
   documentados, validación gerencial), no por cantidad de fotos o reportes.
6. **Información financiera oculta a técnicos** en todas las respuestas de la API (no solo en
   el frontend), para evitar fugas de datos comerciales sensibles.
7. **Gemini como asistente, no como fuente de verdad**: genera texto de resumen a partir de
   datos ya validados en la base de datos; nunca escribe ni modifica registros.

## Estructura de carpetas

```
backend/
  prisma/schema.prisma       Modelo de datos completo
  src/modules/<dominio>/     Rutas, controladores, servicios y validadores por módulo
  src/middleware/            Auth, manejo de errores, subida de archivos
  src/jobs/                  Tareas programadas (alertas de reportes faltantes)
frontend/
  src/pages/                 Vistas por rol (dashboard, admin, técnico)
  src/api/                   Cliente HTTP y contratos tipados
docs/                        Arquitectura, despliegue, respaldos
```

## Extensiones futuras sugeridas (no implementadas en esta primera versión)

- Exportación a Excel/CSV desde el dashboard (la base para filtros ya existe en la API).
- Autenticación multifactor para el rol Administrador.
- App móvil nativa (la API ya está desacoplada del frontend web y lista para consumirse desde
  una app nativa).
