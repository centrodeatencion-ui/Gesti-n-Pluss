# Estrategia de respaldos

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
