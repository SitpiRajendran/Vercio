---
slug: copia-seguridad-postgres-docker
title: Una copia de seguridad que nunca se ha restaurado no es una copia de seguridad
description: Haz una copia de PostgreSQL en Docker, sácala del servidor y, sobre todo, restáurala de verdad: el método en cuatro comandos.
date: 2026-12-26
---

Un archivo `backup.sql.gz` creado cada noche tranquiliza. También puede llevar tres meses vacío. La única prueba es una restauración.

## No copies el volumen en caliente

Copiar la carpeta de datos de una base en marcha suele dar una copia incoherente. Usa la herramienta de la propia base de datos:

```bash
docker compose exec -T db pg_dump -U app app | gzip > app-$(date +%F).sql.gz
```

Cuidado con una trampa: si `pg_dump` falla, `gzip` crea un archivo de todos modos. En un script bash, añade `set -o pipefail` al principio para que el error salga a la luz.

## Sácala del servidor

Una copia de seguridad en el mismo disco desaparece con él. Envíala a un almacenamiento S3 o a otra máquina. Si la cifras, guarda la frase de cifrado en un lugar que no sea este servidor.

## Restáurala de verdad

Inicia una base de datos desechable y carga el archivo en ella:

```bash
docker run --rm -d --name prueba-restauracion -e POSTGRES_PASSWORD=test postgres:17
```

```bash
gunzip -c app-2026-12-26.sql.gz | docker exec -i prueba-restauracion psql -v ON_ERROR_STOP=1 -U postgres
```

¿Errores sobre un rol desconocido? Créalo en la base de prueba o añade `--no-owner --no-acl` a `pg_dump`. Cuenta después las filas de una tabla que conozcas y elimina la base:

```bash
docker stop prueba-restauracion
```

Ponte un recordatorio cada tres meses. Anota cuánto tarda: es lo que durará tu próxima caída de verdad.

## Con Vercio

Vercio programa las copias de seguridad de PostgreSQL, MySQL, MariaDB, MongoDB y de tus volúmenes, en S3 o en una carpeta, cifradas si lo pides. La restauración se inicia desde la interfaz.

Y hace la prueba por ti: cada semana restaura tus bases en un contenedor desechable, sin red, cuenta las tablas y las filas y anota la duración. Si una base no vuelve, te avisa.

Acuérdate también de hacer copias de seguridad del propio Vercio y de guardar `VERCIO_SECRET_KEY` fuera del servidor. Todo está en [la guía de copias de seguridad](page:docs/backups).
