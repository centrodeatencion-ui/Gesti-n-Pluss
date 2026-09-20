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

**Importante:** Cloudflare Access protege el *acceso a la aplicación* a nivel de red/identidad
(por ejemplo, exigiendo login corporativo antes de siquiera llegar al servidor), pero **no
reemplaza la autenticación propia de Pluss_Gestión**. La aplicación mantiene su propio login,
roles (Administrador/Técnico/Gerencial) y control de permisos en el backend, ya que
Cloudflare Access no conoce los roles internos del negocio.

## Pasos de despliegue

1. **Servidor**: Linux con Docker y Docker Compose instalados.
2. Clonar el repositorio en el servidor, copiar `.env.example` a `.env` y completar todos los
   valores (contraseñas, secretos JWT, credenciales SMTP/Telegram/Gemini, dominio).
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
6. **Cloudflare Access** (opcional pero recomendado): configurar una política de Access sobre
   el hostname público para exigir autenticación corporativa (Google Workspace, GitHub, OTP por
   correo, etc.) antes de llegar al login de la aplicación. Esto añade una capa adicional de
   seguridad perimetral.
7. Configurar `COOKIE_DOMAIN` y `FRONTEND_ORIGIN` en `.env` con el dominio público real.
8. Verificar `COOKIE_SECURE=true` en producción (requiere HTTPS, que Cloudflare provee por
   defecto).

## Consideraciones de seguridad adicionales

- El backend nunca debe exponerse directamente a Internet; solo el frontend/Nginx debe recibir
  tráfico del túnel, y Nginx reenvía `/api` al backend por la red interna de Docker.
- Las cookies de sesión son `httpOnly` y `secure`, con `SameSite=Lax`.
- Todas las rutas de la API verifican el rol y la pertenencia del usuario al recurso (proyecto)
  en el backend — nunca confiar solo en lo que oculta el frontend.
