---
slug: secretos-docker-compose
title: Dónde guardar las contraseñas con Docker Compose
description: Archivo .env, variables o secrets de Compose: qué protege de verdad cada método y cómo evitar que una contraseña acabe en Git o en una imagen.
date: 2027-01-18
---

`POSTGRES_PASSWORD: contrasena123`, en claro en un archivo Compose que además se sube a Git. Casi todo el mundo lo ha hecho alguna vez. Así se hace mejor, sin instalar una caja fuerte de gran empresa.

## ¿Quién puede leer qué?

| Método                    | ¿En Git?                        | ¿Visible con `docker inspect`? |
| ------------------------- | ------------------------------- | ------------------------------ |
| En claro en `compose.yml` | Sí                              | Sí                             |
| `.env` y `${VARIABLE}`    | No, si está ignorado            | Sí                             |
| `secrets` de Compose      | No, si el archivo está ignorado | No                             |

Cualquiera con acceso a Docker en el servidor puede lanzar `docker inspect`. Pero también podría hacerse administrador de la máquina. El peligro real está en otra parte: Git, los logs, las capturas de pantalla y las imágenes.

## Lo mínimo: un archivo .env

```yaml
services:
  db:
    image: postgres:17
    environment:
      POSTGRES_PASSWORD: ${DB_PASSWORD:?falta la contraseña}
```

```bash
echo "DB_PASSWORD=$(openssl rand -hex 24)" >> .env
chmod 600 .env
echo ".env" >> .gitignore
```

El `:?` lo cambia todo. Sin él, una variable olvidada se convierte en una cadena vacía y el contenedor arranca con una configuración coja. Con él, Compose se detiene y te dice cuál falta.

## Mejor: los secrets de Compose

Compose puede montar un secreto como archivo, en `/run/secrets`. Ya no aparece en el entorno del contenedor.

```yaml
services:
  db:
    image: postgres:17
    environment:
      POSTGRES_PASSWORD_FILE: /run/secrets/db_password
    secrets:
      - db_password

secrets:
  db_password:
    file: ./db_password.txt
```

Las imágenes oficiales de PostgreSQL, MySQL y MariaDB aceptan estas variables terminadas en `_FILE`. Tu propia aplicación tiene que saber leer el archivo.

No te confundas: el archivo sigue en claro en el servidor. Los secrets de Compose evitan fugas accidentales, no cifran nada.

## La trampa de las imágenes

Un secreto pasado con `ARG` o copiado durante el build se queda en la imagen, aunque un paso posterior lo borre. Cualquiera puede recuperarlo con `docker history`. Para un token necesario en el build, usa un montaje temporal:

```dockerfile
RUN --mount=type=secret,id=npm_token \
    NPM_TOKEN="$(cat /run/secrets/npm_token)" npm ci
```

## Una contraseña ha acabado en Git

Cámbiala enseguida. Borrarla en un commit nuevo no basta, el historial la conserva. Reescribir el historial viene después, si te importa.

## Con Vercio

Escribes `${DB_PASSWORD}` en el archivo Compose e introduces el valor en la interfaz. Vercio lo cifra en su base de datos y lo entrega en el momento del despliegue. Todo depende de una clave, `VERCIO_SECRET_KEY`: [guarda una copia fuera del servidor](page:docs/data).

Para ir más lejos: [los secrets en la documentación de Compose](https://docs.docker.com/compose/how-tos/use-secrets/).
