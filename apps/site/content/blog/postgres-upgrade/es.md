---
slug: actualizar-postgresql-docker
title: Pasar a PostgreSQL 18 en Docker sin perder tus datos
description: Cambiar el tag postgres:17 por postgres:18 no basta. El método completo con Docker Compose: exportar, nuevo volumen, importar y comprobar.
date: 2027-01-07
---

Cambias `postgres:17` por `postgres:18`, reinicias y la base de datos se niega a arrancar. Es normal, y tus datos siguen ahí. PostgreSQL no sabe leer los archivos de otra versión mayor.

## Qué cambia con PostgreSQL 18

La imagen oficial también ha movido su carpeta de datos. El volumen se monta ahora un nivel más arriba:

| Versión         | Volumen que montar         |
| --------------- | -------------------------- |
| 17 y anteriores | `/var/lib/postgresql/data` |
| 18 y siguientes | `/var/lib/postgresql`      |

Si dejas la ruta antigua, la imagen se detiene con un mensaje largo que empieza por `Error: in 18+, these Docker images are configured to store database data in a format…`.

## El método, paso a paso

Prevé una parada: detén la aplicación para que nadie escriba durante la operación. Aquí el servicio se llama `db` y el usuario `app`.

**1. Exportar desde la versión antigua**

```bash
docker compose stop web
docker compose exec -T db pg_dumpall -U app > dump.sql
tail -n 3 dump.sql
```

El final del archivo debe contener `PostgreSQL database cluster dump complete`. Si no, la exportación está incompleta: detente ahí.

**2. Cambiar la imagen y usar un volumen nuevo**

```yaml
services:
  db:
    image: postgres:18
    volumes:
      - pgdata18:/var/lib/postgresql

volumes:
  pgdata:
  pgdata18:
```

Conserva el volumen antiguo `pgdata` en el archivo. Es tu billete de vuelta.

**3. Arrancar e importar**

```bash
docker compose up -d --wait db
docker compose exec -T db psql -U app -d postgres < dump.sql
```

Se esperan dos errores: `role "app" already exists` y `database "app" already exists`. La imagen acaba de crearlos. Cualquier otro error merece una lectura.

**4. Recalcular las estadísticas**

```bash
docker compose exec -T db vacuumdb -U app --all --analyze-in-stages
```

Sin ellas, las primeras consultas pueden ser muy lentas.

**5. Comprobar y volver a abrir**

Cuenta las filas de una tabla que conozcas y vuelve a poner en marcha la aplicación con `docker compose up -d`.

## Volver atrás

Recupera `postgres:17` y el volumen antiguo en el archivo y reinicia. Nada ha cambiado en `pgdata`. Bórralo solo después de unos días sin problemas y una copia de seguridad correcta en la nueva versión.

## ¿Y pg_upgrade?

`pg_upgrade` es mucho más rápido con una base grande, porque reutiliza los archivos. A cambio, necesita los programas de las dos versiones en el mismo contenedor, algo que la imagen oficial no ofrece. Por debajo de unas decenas de gigabytes, exportar sigue siendo el camino más sencillo.

## Con Vercio

Vercio indica que existe una versión más reciente, pero nunca cambia de versión mayor por ti. Antes de la operación, lanza una [copia de seguridad del proyecto](page:docs/backups). Después, el explorador de tablas permite comprobar tus datos sin abrir ningún puerto.

Para los detalles del cambio de carpeta, consulta la [página de la imagen oficial](https://hub.docker.com/_/postgres).
