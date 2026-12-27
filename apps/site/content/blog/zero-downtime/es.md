---
slug: docker-compose-sin-interrupcion
title: Actualizar un sitio con Docker Compose sin interrupción
description: docker compose up detiene la versión antigua antes de lanzar la nueva. Qué se puede hacer con Traefik, qué hemos medido y cuándo renunciar.
date: 2027-02-08
---

Lanzas `docker compose up -d` y durante unos segundos tus visitantes ven un error 502. Es el funcionamiento normal de Compose: detiene el contenedor antiguo y después inicia el nuevo. ¿Se puede hacer mejor sin pasar a Kubernetes?

## Empieza por medir

Un corte de 3 segundos a las 6 de la mañana no suele molestar a nadie. Antes de añadir piezas, cronometra el tuyo durante una actualización:

```bash
while true; do
  curl -s -o /dev/null -w '%{time_total}s %{http_code}\n' https://mi-sitio.es/health
  sleep 0.2
done
```

Si la mayor parte del tiempo se va en el arranque de la aplicación, empieza por ahí.

## El principio

Dos versiones tienen que convivir unos instantes, detrás de un reverse proxy que sepa con cuál hablar:

1. iniciar la versión nueva junto a la antigua;
2. esperar a que esté sana;
3. detener la antigua.

## Con Compose y Traefik

Tu servicio no debe tener ni `container_name` ni un puerto publicado en el servidor: dos contenedores no pueden compartir el mismo. Es Traefik quien recibe a los visitantes. Un [healthcheck](page:blog/healthcheck) es obligatorio.

```bash
docker compose pull web
antiguo=$(docker compose ps -q web)
docker compose up -d --no-deps --no-recreate --scale web=2 --wait web
docker stop "$antiguo" && docker rm "$antiguo"
docker compose up -d --no-deps --no-recreate --scale web=1 web
```

## Lo que hemos medido

Enviamos 250 peticiones durante este cambio, con Traefik v3.6 y un pequeño servidor web. Resultado: 248 respuestas correctas, un error 502 y un tiempo de espera agotado.

Es mucho mejor que un corte completo, pero no es cero. En el momento de la parada, Traefik todavía envía una o dos peticiones al contenedor antiguo. Para reducir ese resto, la aplicación debe terminar las peticiones en curso al recibir `SIGTERM`, y el proxy puede reintentar las que fallan.

## Cuándo hay que renunciar

- **Una base de datos.** Dos PostgreSQL nunca deben escribir en el mismo volumen. Un corte breve es la respuesta correcta.
- **Una migración que rompe la versión antigua.** Si cambias el nombre de una columna, el código antiguo falla durante el cambio. Añade primero la columna nueva y elimina la antigua en una publicación posterior.
- **Una tarea programada.** Con dos copias, tus clientes reciben el mismo correo dos veces.

## Con Vercio

Vercio ofrece una actualización sin interrupción que se activa servicio por servicio. Un pequeño relevo nginx conserva el puerto, la versión nueva arranca al lado y la antigua solo se detiene cuando la nueva está sana. Vercio te dice cuándo un servicio no se presta a ello, y por qué.

Los límites anteriores siguen valiendo: ninguna herramienta hace compatibles dos versiones que no lo son. Si necesitas varios servidores, te hace falta un orquestador, y Vercio no lo es. Si no, [mira cómo transcurre un despliegue](page:docs/how-it-works).
