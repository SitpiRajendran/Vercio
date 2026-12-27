---
slug: alternativa-watchtower
title: Watchtower está archivado: ¿con qué sustituirlo?
description: El repositorio de Watchtower es de solo lectura desde diciembre de 2025. Las alternativas para actualizar tus contenedores Docker y sus límites.
date: 2027-01-14
---

Durante años, Watchtower actualizó contenedores mientras todos dormían. Su repositorio oficial, `containrrr/watchtower`, está [archivado desde el 17 de diciembre de 2025](https://github.com/containrrr/watchtower). Ya no recibirá correcciones, tampoco de seguridad.

## ¿Hay que quitarlo ya?

Tus contenedores no se van a parar. Pero Watchtower tiene acceso al socket de Docker y, por tanto, a todo el servidor. Mantener un programa tan potente sin correcciones no es buena idea. Prepara su sustitución.

## Lo que Watchtower no hacía

Es buen momento para preguntarte si la actualización silenciosa te convenía. Watchtower cambiaba la imagen y pasaba a otra cosa. Si la nueva versión no arrancaba, te enterabas por tus visitantes. Tampoco conocía tus archivos Compose: recreaba los contenedores uno a uno.

## Las opciones

| Necesidad                                       | Solución                                            |
| ----------------------------------------------- | --------------------------------------------------- |
| Mantener exactamente el mismo funcionamiento    | Un fork mantenido, como `nicholas-fedor/watchtower` |
| Recibir un aviso y decidir tú                   | Una herramienta de notificación, como Diun          |
| Seguir las versiones en Git, con revisión       | Renovate o Dependabot                               |
| Desplegar, comprobar y volver atrás si se rompe | Una herramienta de despliegue, como Vercio          |

**El fork** es lo que menos esfuerzo pide: cambias el nombre de la imagen. Comprueba que sigue activo antes de confiarle tu servidor.

**Renovate** encaja muy bien si tus archivos Compose están en Git. Abre una petición de cambio por cada versión nueva, y conservas el historial.

## ¿Actualizar solo, o no?

Depende del servicio.

- **Tu propia aplicación**: sí, si tiene un healthcheck y una forma de volver atrás.
- **Una corrección del mismo tag**, como `postgres:17` reconstruido con un fallo menos: sí, mejor a una hora elegida.
- **Una versión mayor de base de datos**: nunca. [Pasar a PostgreSQL 18](page:blog/postgres-upgrade) exige exportar e importar.

## Una versión sencilla con cron

Para un servidor pequeño, esto suele bastar:

```bash
cd /srv/mi-sitio && docker compose pull --quiet && docker compose up -d --wait
```

Con `--wait`, el comando falla si un servicio no está sano. Envíate un mensaje en ese caso; si no, habrás vuelto a hacer Watchtower.

## Qué hace Vercio

Vercio vigila el registry o recibe un webhook de tu CI, despliega la nueva imagen, espera a que esté sana y recupera la anterior si falla. Para postgres, redis y las demás imágenes que no construyes tú, señala las correcciones y te deja elegir el momento. No hace nada a tus espaldas.

Trabaja por proyecto Compose, no sobre todos los contenedores de la máquina. Si buscas una herramienta invisible que lo actualice todo, el fork encaja mejor. Si no, [mira cómo funciona en el día a día](page:docs/everyday).
