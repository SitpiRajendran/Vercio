---
slug: docker-ignora-ufw
title: Tu cortafuegos no protege tus puertos Docker
description: Docker publica sus puertos saltándose ufw. Cómo comprobarlo con un comando y cómo cerrar una base de datos expuesta sin que lo sepas.
date: 2026-12-26
---

Has activado `ufw` y has bloqueado todo salvo 22, 80 y 443. Aun así, puede que se pueda llegar a tu base PostgreSQL desde cualquier lugar. No es un bug, es el funcionamiento normal de Docker.

## Qué ocurre

Cuando un contenedor publica un puerto, Docker escribe sus propias reglas de red. El tráfico hacia el contenedor se redirige antes de llegar a las reglas de `ufw`. [La documentación de Docker lo dice claramente](https://docs.docker.com/engine/network/packet-filtering-firewalls/): Docker y ufw son incompatibles en este punto.

Esta línea de un archivo Compose basta para exponer una base de datos:

```yaml
ports: ['5432:5432']
```

Sin una dirección delante, Docker escucha en todas las interfaces del servidor, incluida la pública.

## Comprobarlo con un comando

```bash
docker ps --format 'table {{.Names}}\t{{.Ports}}'
```

Busca `0.0.0.0:` o `[::]:`. Todo lo que sigue está abierto a internet, salvo que lo bloquee un cortafuegos externo al servidor. `127.0.0.1:` significa que solo se puede acceder desde el servidor.

## Cerrar lo que debe estar cerrado

**Solo otros contenedores usan el servicio.** Elimina la sección `ports`. Los servicios de un mismo proyecto Compose ya se comunican entre sí por su nombre.

**El servicio pasa por tu proxy inverso.** Escucha en local:

```yaml
ports: ['127.0.0.1:8080:3000']
```

**Solo querías abrir la base de datos desde tu ordenador.** Usa un túnel SSH en lugar de un puerto público.

## Y con Vercio

Vercio muestra en un mapa los puertos de todos tus proyectos y cuáles están abiertos a internet. Ya no tienes que releer tus archivos uno a uno. Para consultar una base PostgreSQL, ofrece un explorador de tablas y una consola SQL sin abrir ningún puerto.

El consejo también vale para Vercio: su interfaz controla Docker. Mantenla detrás de una VPN o de una lista de IP autorizadas, como explica [la guía de instalación](page:docs/install).
