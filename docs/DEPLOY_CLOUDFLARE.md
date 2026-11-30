# Despliegue detrás de Cloudflare Zero Trust

## Arquitectura de red

```
Internet
   │
Cloudflare (DNS + proxy)
   │
Cloudflare Access / Zero Trust (opcional, protege el hostname)
   │
Cloudflare Tunnel (cloudflared) — corre en el servidor, sin puertos entrantes expuestos
   │
Nginx (frontend, puerto 80 interno) ──proxy /api──> Backend (Node/Express, puerto 4000)
   │                                                      │
   └── Archivos estáticos del SPA                         └── PostgreSQL + /data/storage (disco del servidor)
```

**Importante:** Cloudflare Access **es la autenticación de Pluss_Gestión**; la aplicación ya no
tiene login ni contraseñas propias. Cloudflare identifica a la persona (correo + código de
verificación) y adjunta a cada petición un JWT firmado (`Cf-Access-Jwt-Assertion`). El backend
valida ese JWT (firma, `aud` = `CF_ACCESS_AUD`, `iss` = `CF_ACCESS_TEAM_DOMAIN`) y busca al usuario
por correo en su base de datos, que es donde viven los roles (Administrador/Técnico/Gerencial) y
los permisos. Un correo permitido por Cloudflare pero no registrado (o inactivo) en la aplicación
recibe "sin acceso".

## Pasos de despliegue

1. **Servidor**: Linux con Docker y Docker Compose instalados.
2. Clonar el repositorio en el servidor, copiar `.env.example` a `.env` y completar todos los
   valores (contraseña de PostgreSQL, `CF_ACCESS_TEAM_DOMAIN`, `CF_ACCESS_AUD`, credenciales
   SMTP/Telegram/Gemini, dominio).
3. Ejecutar:
   ```bash
   docker compose build
   docker compose up -d
   ```
   Esto levanta PostgreSQL, el backend (aplica migraciones automáticamente al iniciar) y el
   frontend servido por Nginx en el puerto `8080` del host.
4. Ejecutar el seed inicial (tipos de proyecto, plantillas de fases, configuración por defecto):
   ```bash
   docker compose exec backend npx tsx prisma/seed.ts
   ```
5. **Cloudflare Tunnel**: crear un túnel en el panel de Cloudflare Zero Trust, apuntando al
   servicio `http://frontend:80` (o `http://localhost:8080` si el túnel corre en el host).
   Descomentar el servicio `cloudflared` en `docker-compose.yml` y definir
   `CLOUDFLARE_TUNNEL_TOKEN` en `.env`, o instalar `cloudflared` directamente en el host.
6. **Cloudflare Access** (obligatorio): crear una aplicación *Self-hosted* sobre el hostname
   público con una política que permita los correos del personal (OTP por correo, Google
   Workspace, etc.). Copiar su *Application Audience (AUD) Tag* a `CF_ACCESS_AUD` y el dominio
   del equipo (`https://<equipo>.cloudflareaccess.com`) a `CF_ACCESS_TEAM_DOMAIN`.
7. Configurar `FRONTEND_ORIGIN` y `APP_URL` en `.env` con el dominio público real.

## Consideraciones de seguridad adicionales

- El backend nunca debe exponerse directamente a Internet; solo el frontend/Nginx debe recibir
  tráfico del túnel, y Nginx reenvía `/api` al backend por la red interna de Docker.
- La sesión es la de Cloudflare Access (cookie `CF_Authorization`); "Salir" en la aplicación
  redirige a `/cdn-cgi/access/logout`.
- Todas las rutas de la API verifican el rol y la pertenencia del usuario al recurso (proyecto)
  en el backend — nunca confiar solo en lo que oculta el frontend.
