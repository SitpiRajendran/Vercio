---
slug: rollback-docker-compose
title: Docker Compose no tiene vuelta atrás. Así puedes conseguirla
description: Un healthcheck, la opción --wait y una versión fijada: la receta de una vuelta atrás automática con Docker Compose, explicada con sencillez.
date: 2026-12-26
---

`docker compose up -d` sustituye el contenedor antiguo por el nuevo. Si el nuevo falla, el antiguo ya no está. Compose no tiene ningún comando para deshacer. Esa red de seguridad tienes que construirla tú, y consta de tres piezas.

## 1. Definir qué significa « funciona »

Un contenedor iniciado no es una aplicación que responde. El `healthcheck` marca la diferencia:

```yaml
services:
  web:
    image: ghcr.io/mi-organizacion/mi-sitio:latest
    healthcheck:
      test: ['CMD', 'wget', '-qO-', 'http://127.0.0.1:3000/health']
      interval: 10s
      retries: 5
```

Prueba una ruta real, que use lo que la aplicación necesita. Comprueba que `wget` o `curl` existe en la imagen.

## 2. Esperar el veredicto

```bash
docker compose up -d --wait --wait-timeout 120
```

Con `--wait`, el comando falla si un servicio no está sano a tiempo. Tu script sabe por fin si el despliegue ha funcionado.

## 3. Saber a dónde volver

Aquí es donde fallan muchos scripts. Si tu archivo dice `latest`, « la versión anterior » ya no existe: el tag ya apunta a la imagen rota. Anota el digest de la imagen en ejecución antes de desplegar:

```bash
docker inspect --format '{{index .RepoDigests 0}}' ghcr.io/mi-organizacion/mi-sitio:latest
```

Si falla, vuelve a ejecutar Compose con ese digest en lugar del tag.

## Lo que la vuelta atrás no arregla

Volver a la imagen antigua no deshace una migración de base de datos. Escribe tus migraciones de forma que la versión anterior pueda seguir funcionando después: añade primero la columna nueva y elimina la antigua una versión más tarde.

## Vercio da estos tres pasos por ti

Vercio fija cada imagen por su digest, ejecuta `docker compose up --wait` y vuelve por sí solo a la última versión sana si un servicio no arranca. También puedes elegir una versión más antigua en el historial, con un clic.

Solo necesita una cosa de tu parte: el `healthcheck`. [Descubre cómo preparar tu aplicación](page:docs/new-app).
