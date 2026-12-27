---
slug: docker-exit-code-137
title: Exit code 137: por qué Docker ha matado tu contenedor
description: El código 137 indica que el contenedor se detuvo a la fuerza, a menudo por falta de memoria. Cómo confirmarlo, hallar la causa y poner un límite.
date: 2027-02-01
---

`Exited (137)`. Sin mensaje de error, sin rastro en los logs de la aplicación: no tuvo tiempo de escribirlo. El número, en cambio, ya dice mucho.

## Qué significa 137

137 es 128 + 9. El proceso ha recibido la señal 9, `SIGKILL`, la que no se puede rechazar. Dos causas cubren casi todos los casos:

- **la falta de memoria**: Linux mató el proceso para proteger lo demás;
- **una parada demasiado lenta**: tras `docker stop`, la aplicación no salió en 10 segundos y Docker la forzó.

## Saber cuál de las dos

```bash
docker inspect --format '{{.State.OOMKilled}} {{.State.ExitCode}}' mi-contenedor
```

`true 137`: es la memoria. `false 137`: mira más bien cómo se detuvo, o la memoria de todo el servidor. En este último caso, el kernel deja rastro:

```bash
sudo journalctl -k | grep -i "killed process"
```

## Causa n.º 1: la memoria

Mira primero cuánto consumen tus contenedores:

```bash
docker stats --no-stream
```

Sin límite, un contenedor puede quedarse con toda la memoria del servidor, y entonces Linux elige a su víctima. A veces es la base de datos, que no tenía culpa. Un límite deja el problema en casa del culpable:

```yaml
services:
  web:
    image: ghcr.io/mi-organizacion/mi-sitio:latest
    mem_limit: 512m
    restart: unless-stopped
```

Mide el consumo en condiciones normales y añade margen, alrededor del 50 %. Un límite demasiado justo crea exactamente la avería que querías evitar.

Algunos programas también necesitan conocer su límite:

| Programa | Ajuste                                                             |
| -------- | ------------------------------------------------------------------ |
| Node.js  | `NODE_OPTIONS=--max-old-space-size=384`                            |
| Java     | `JAVA_TOOL_OPTIONS=-XX:MaxRAMPercentage=75`                        |
| Redis    | `--maxmemory 256mb --maxmemory-policy allkeys-lru`, para una caché |

Si el consumo sube y nunca baja, tienes una fuga de memoria. Aumentar el límite solo retrasa la siguiente parada.

## Causa n.º 2: una parada demasiado lenta

Con `docker stop`, la aplicación recibe `SIGTERM` y debe cerrarse. A menudo ni lo ve, porque hay un shell de por medio:

```dockerfile
# El shell recibe la señal, no node
CMD npm start

# node recibe la señal
CMD ["node", "server.js"]
```

Si tu aplicación necesita de verdad más tiempo, por ejemplo para terminar una tarea, dáselo con `stop_grace_period: 60s`.

## Con Vercio

Vercio guarda diez minutos de historial de procesador y memoria de cada contenedor, y puede avisarte si la saturación se repite. Cuando un contenedor muere, la notificación indica que fue por falta de memoria (OOM): sabes dónde buscar antes de abrir un terminal. [Ver el uso diario](page:docs/everyday).

Referencia: [los límites de recursos en la documentación de Docker](https://docs.docker.com/engine/containers/resource_constraints/).
