---
slug: depends-on-docker-compose
title: depends_on no espera a que tu base de datos esté lista
description: ¿«Connection refused» al arrancar? depends_on solo gestiona el orden. Así se espera a la base y se lanzan las migraciones con Docker Compose.
date: 2027-01-11
---

Tu aplicación arranca, busca la base de datos, recibe `connection refused` y se detiene. La vuelves a lanzar y funciona. Sin embargo, `depends_on` está en el archivo.

## Qué hace realmente depends_on

En su forma corta, `depends_on` solo garantiza una cosa: el contenedor de la base se **inicia** antes que el de la aplicación. Después, PostgreSQL necesita unos segundos para aceptar conexiones, y Compose no los espera.

```yaml
depends_on:
  - db
```

## Esperar a que la base responda

Hace falta un healthcheck en la base y la forma larga de `depends_on`:

```yaml
services:
  web:
    image: ghcr.io/mi-organizacion/mi-sitio:latest
    depends_on:
      db:
        condition: service_healthy

  db:
    image: postgres:17
    environment:
      POSTGRES_USER: app
      POSTGRES_DB: app
      POSTGRES_PASSWORD: ${DB_PASSWORD}
    healthcheck:
      test: ['CMD-SHELL', 'pg_isready -U app -d app']
      interval: 5s
      retries: 10
```

Ahora Compose espera a que la base esté sana antes de iniciar `web`. Tienes más comandos en nuestros [ejemplos de healthcheck](page:blog/healthcheck).

## Lanzar las migraciones en el momento justo

Las migraciones deben ir después de la base y antes de la aplicación. Basta con un servicio que se ejecuta una vez:

```yaml
services:
  migrate:
    image: ghcr.io/mi-organizacion/mi-sitio:latest
    command: npm run migrate
    restart: 'no'
    depends_on:
      db:
        condition: service_healthy

  web:
    image: ghcr.io/mi-organizacion/mi-sitio:latest
    depends_on:
      migrate:
        condition: service_completed_successfully
```

Si la migración falla, `web` no arranca. Es justo lo que quieres.

## Las tres condiciones

| Condición                        | Compose espera a que el servicio…    |
| -------------------------------- | ------------------------------------ |
| `service_started`                | se haya iniciado (es la forma corta) |
| `service_healthy`                | supere su healthcheck                |
| `service_completed_successfully` | termine sin errores                  |

## El límite que conviene conocer

Estas condiciones solo valen durante un `docker compose up`. Si la base se reinicia a las 3 de la mañana, o si se reinicia todo el servidor, Docker vuelve a lanzar los contenedores sin respetar ese orden.

Por eso tu aplicación debe saber reintentar la conexión. La mayoría de las bibliotecas tienen una opción para ello. Si no, deja que se detenga y añade `restart: unless-stopped`: Docker la relanzará hasta que la base responda.

Olvida, eso sí, el `sleep 10` en el comando de arranque. Es demasiado nueve de cada diez veces, y demasiado poco el día que importa.

## Con Vercio

Vercio despliega tu archivo Compose tal cual, con sus condiciones. Si el servicio de migración falla, el despliegue falla y se recupera la versión anterior. Su mapa de contenedores muestra también quién arranca después de quién. Para preparar tu archivo, sigue la guía [Añadir una aplicación](page:docs/new-app).

Referencia: [el orden de arranque en la documentación de Docker](https://docs.docker.com/compose/how-tos/startup-order/).
