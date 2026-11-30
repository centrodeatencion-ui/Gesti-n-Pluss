-- Por qué: el informe al cliente debe listar el personal (técnicos) que trabajó en el proyecto.
-- Se guarda como lista editable [{name, role}] porque puede incluir personal externo o subcontratado
-- que no es usuario de la aplicación. Migración solo aditiva.
-- Verificación: SELECT "staff" FROM "WorkReport" LIMIT 1;

ALTER TABLE "WorkReport" ADD COLUMN "staff" JSONB NOT NULL DEFAULT '[]';
