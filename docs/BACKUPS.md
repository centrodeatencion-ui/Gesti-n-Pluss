# Estrategia de respaldos

## Servidor actual (DESKTOP-6GCO4CO, sin Docker) — configurado el 23/11/2026

| Qué | Dónde |
|-----|-------|
| Script de respaldo | `deploy\respaldar.ps1` |
| Programación | Tarea `Reportes-Respaldo`, diaria a las 02:00 (`deploy\programar-respaldo.ps1`) |
| Destino | `C:\Respaldos\Reportes` (`db\` dumps, `storage\` archivos, `respaldo.log`) |
| Retención | Dumps de los últimos 30 días + el primero de cada mes durante 12 meses |

- **Base de datos**: `pg_dump -Fc` de `plustrack` (PostgreSQL portable, puerto 5433). Cada dump se
  verifica con `pg_restore --list`. Se probó una restauración completa en una base temporal con
  los mismos conteos que producción.
- **Archivos**: `robocopy /E` de `STORAGE_ROOT` (`C:\Reportes\storage`) a `C:\Respaldos\Reportes\storage`;
  copia solo lo nuevo o modificado y no borra del respaldo lo que se elimine en la app.
- **No incluye `backend\.env`** (tiene secretos): guardarlo aparte en un lugar seguro.
- La tarea se registró sin permisos de administrador, así que **solo corre con la sesión de SERVIDOR
  iniciada** (si a las 02:00 no hay sesión, corre al iniciarla). Para que corra siempre, ejecutar como
  administrador: `powershell -ExecutionPolicy Bypass -File C:\Reportes\deploy\programar-respaldo.ps1`.
- **Pendiente**: el equipo tiene un solo disco. Para no perder todo si el disco falla, agregar una copia
  fuera del equipo (USB, disco de red o carpeta sincronizada con la nube):
  `deploy\programar-respaldo.ps1 -CopiaExterna "E:\RespaldosReportes"` (como administrador).

Respaldo manual: `powershell -ExecutionPolicy Bypass -File C:\Reportes\deploy\respaldar.ps1`

Restaurar (detener antes el backend del puerto 4000):

```powershell
$env:PGPASSWORD = '<contraseña de DATABASE_URL>'
C:\Reportes\.tools\pgsql\bin\pg_restore.exe -h localhost -p 5433 -U plustrack -d plustrack --clean --if-exists --no-owner C:\Respaldos\Reportes\db\db_FECHA.dump
robocopy C:\Respaldos\Reportes\storage C:\Reportes\storage /E
powershell -ExecutionPolicy Bypass -File C:\Reportes\start-app.ps1 -NoWait
```

Las secciones siguientes describen el procedimiento para un despliegue con Docker.

## Qué se respalda

1. **Base de datos PostgreSQL** (toda la información transaccional: proyectos, reportes,
   usuarios, auditoría, etc.).
2. **Archivos en disco** (`/data/storage`, montado como volumen Docker `storage_data`):
   fotografías, documentos y planos.
3. **Configuración**: el archivo `.env` (fuera del control de versiones) debe respaldarse por
   separado y de forma segura (gestor de secretos o almacenamiento cifrado), nunca en texto
   plano junto al código.

## Frecuencia y retención recomendadas

| Elemento          | Frecuencia        | Retención sugerida |
|-------------------|-------------------|---------------------|
| Base de datos      | Diaria (cron 02:00)| 30 días diarios + 12 mensuales |
| Archivos (storage)  | Diaria             | 30 días |
| Configuración (.env)| En cada cambio     | Historial completo en gestor de secretos |

## Comandos de referencia

Respaldo de base de datos (ejecutar en el host, con Docker Compose activo):

```bash
docker compose exec -T db pg_dump -U plustrack plustrack | gzip > backups/db_$(date +%F).sql.gz
```

Respaldo de archivos:

```bash
docker run --rm -v plustrack_storage_data:/data -v $(pwd)/backups:/backup \
  alpine tar czf /backup/storage_$(date +%F).tar.gz -C /data .
```

Automatizar ambos con un `cron` diario en el servidor, y copiar los archivos resultantes a un
destino externo (otro servidor, almacenamiento en la nube, etc.) para cumplir la regla 3-2-1.

## Procedimiento de restauración

1. Restaurar el volumen de archivos:
   ```bash
   docker run --rm -v plustrack_storage_data:/data -v $(pwd)/backups:/backup \
     alpine sh -c "cd /data && tar xzf /backup/storage_FECHA.tar.gz"
   ```
2. Restaurar la base de datos:
   ```bash
   gunzip -c backups/db_FECHA.sql.gz | docker compose exec -T db psql -U plustrack plustrack
   ```
3. Reiniciar el backend: `docker compose restart backend`.
4. Verificar en `/health` y con un login de prueba que el sistema responde correctamente.

## Notas

- Antes de restaurar en producción, probar el procedimiento completo en un entorno de prueba.
- Los respaldos contienen información sensible (datos de clientes, finanzas, fotografías de
  sitios); deben cifrarse en reposo y en tránsito hacia el destino externo.
