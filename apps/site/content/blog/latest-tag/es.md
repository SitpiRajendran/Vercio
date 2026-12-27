---
slug: tag-latest-docker
title: El tag latest de Docker no significa «la última versión»
description: latest es un tag como cualquier otro y puede cambiar sin avisar. Cuándo usarlo y cómo fijar una imagen por su huella (digest).
date: 2027-01-21
---

Lanzas `docker compose up -d`, no pasa nada y tu sitio sigue en la versión del mes pasado. Sin embargo, el archivo dice `latest`. Docker no ha mentido: lo que engaña es el nombre del tag.

## Qué es latest en realidad

`latest` es el tag que Docker usa cuando no indicas ninguno. Nada más. Apunta a la imagen que alguien publicó con ese nombre, que puede ser antigua, de prueba o de otra rama.

Y en tu servidor designa la última imagen **descargada**. `docker compose up` no comprueba si existe una más reciente. Hay que pedirlo:

```bash
docker compose pull && docker compose up -d
```

## Por qué molesta en producción

- **No sabes qué está en marcha.** Dos servidores en `latest` pueden tener dos versiones distintas.
- **No puedes volver atrás.** El tag ya se ha movido y la imagen antigua se ha quedado sin nombre.
- **Una actualización puede llegar sin que la pidas.** Un `pull` de rutina y cambias de versión mayor de base de datos.

## Cuatro formas de escribirlo

| Escritura                 | Qué puede cambiar                   | Para qué                         |
| ------------------------- | ----------------------------------- | -------------------------------- |
| `postgres:latest`         | Todo, incluso la versión mayor      | Una prueba en tu equipo          |
| `postgres:17`             | Las correcciones de la versión 17   | La mayoría de los servicios      |
| `postgres:17.6`           | Solo la reconstrucción de la imagen | Cuando cada versión importa      |
| `postgres@sha256:84962f…` | Nada                                | Saber exactamente qué se ejecuta |

Un tag es una etiqueta que se puede despegar. La huella se calcula a partir del contenido: si la imagen cambia, la huella también.

## Encontrar la huella de una imagen

La de una imagen que ya tienes:

```bash
docker inspect --format '{{index .RepoDigests 0}}' postgres:17
```

La que está publicada ahora mismo, sin descargar nada:

```bash
docker buildx imagetools inspect postgres:17
```

Si son distintas, te espera una imagen más reciente.

## Una regla sencilla para tus propias imágenes

En tu CI, publica dos tags en cada build: `latest` por comodidad y otro que no se mueva nunca, como el número del commit o `v1.4.2`. Despliegas con el primero y vuelves atrás con el segundo.

Fijar tiene un inconveniente: una imagen congelada deja de recibir correcciones de seguridad. Necesitas algo que te diga cuándo moverla, como Renovate o una herramienta de despliegue.

## Con Vercio

Dejas `latest` en tu archivo. Al desplegar, Vercio anota la huella exacta de cada imagen y es esa la que ejecuta. Así, el historial siempre dice qué estaba en marcha, y [la vuelta atrás](page:blog/automatic-rollback) encuentra la imagen correcta aunque el tag se haya movido. [Ver un despliegue en detalle](page:docs/how-it-works).
