---
slug: healthcheck-docker-compose
title: Healthcheck en Docker Compose: ejemplos listos para copiar
description: Healthchecks de Docker Compose probados para PostgreSQL, MySQL, Redis, Node.js y nginx, los ajustes correctos y los errores que los inutilizan.
date: 2026-12-31
---

Un contenedor «Up» no es una aplicación que responde. Docker solo sabe que el proceso está en marcha. El `healthcheck` le enseña a hacer la pregunta de verdad: ¿funciona?

## Ejemplos por servicio

**PostgreSQL**

```yaml
healthcheck:
  test: ['CMD-SHELL', 'pg_isready -U app -d app']
  interval: 10s
  timeout: 5s
  retries: 5
```

**MySQL**

```yaml
healthcheck:
  test: ['CMD-SHELL', 'mysqladmin ping -h 127.0.0.1 -p"$$MYSQL_ROOT_PASSWORD" --silent']
  interval: 10s
  retries: 5
  start_period: 30s
```

El doble `$$` es intencionado: sin él, Compose sustituye la variable antes de iniciar el contenedor.

**Redis**

```yaml
healthcheck:
  test: ['CMD', 'redis-cli', 'ping']
  interval: 10s
```

**nginx, o cualquier imagen que incluya wget**

```yaml
healthcheck:
  test: ['CMD', 'wget', '-qO-', 'http://127.0.0.1/']
  interval: 10s
```

**Node.js, sin curl ni wget**

```yaml
healthcheck:
  test:
    - CMD
    - node
    - -e
    - "fetch('http://127.0.0.1:3000/health').then(r => process.exit(r.ok ? 0 : 1)).catch(() => process.exit(1))"
  interval: 10s
```

## ¿Qué significan los ajustes?

| Ajuste         | Función                                              | Por defecto |
| -------------- | ---------------------------------------------------- | ----------- |
| `interval`     | Tiempo entre dos comprobaciones                      | 30 s        |
| `timeout`      | Pasado ese tiempo, la comprobación cuenta como fallo | 30 s        |
| `retries`      | Fallos seguidos antes de `unhealthy`                 | 3           |
| `start_period` | Tiempo de arranque en el que se toleran los fallos   | 0 s         |

Con los valores por defecto, un servicio roto puede tardar más de un minuto en señalarse. Un `interval` de 10 segundos va bien para la mayoría de los sitios.

## Cuatro errores frecuentes

1. **Usar `curl` en una imagen que no lo tiene.** El servicio aparece como `unhealthy` aunque esté bien. Prueba el comando con `docker compose exec`.
2. **Escribir `localhost`.** Según la imagen, ese nombre puede ser la dirección IPv6 mientras la aplicación solo escucha en IPv4. `127.0.0.1` evita la sorpresa.
3. **Comprobar una página que siempre responde.** Una portada estática sigue en verde cuando la base de datos ha caído. Prepara una ruta `/health` que compruebe lo esencial.
4. **Creer que Docker reinicia un servicio `unhealthy`.** No lo hace: `restart: always` solo reacciona cuando el proceso se detiene.

## Leer el resultado

```bash
docker inspect --format '{{json .State.Health}}' mi-contenedor
```

Ahí están las últimas comprobaciones, con el mensaje de error de cada una.

## Para qué sirve después

Un healthcheck es útil cuando alguien lo lee. `docker compose up --wait` falla si un servicio no está sano, lo que permite [una vuelta atrás automática](page:blog/automatic-rollback). Vercio se apoya en él en cada despliegue: si la nueva versión no llega a estar sana, recupera la anterior. También puede avisarte cuando un servicio pasa a `unhealthy`.

La [documentación de Compose](https://docs.docker.com/reference/compose-file/services/#healthcheck) describe todas las opciones.
