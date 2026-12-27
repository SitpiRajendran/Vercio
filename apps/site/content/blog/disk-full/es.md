---
slug: docker-disco-lleno
title: Docker ha llenado tu disco: qué puedes borrar sin riesgo
description: «No space left on device»: descubre qué guarda Docker en el disco, libera espacio sin perder datos y evita que vuelva a pasar.
date: 2027-01-04
---

`no space left on device`. Los sitios caen, la base de datos se niega a escribir y el despliegue que iba a arreglarlo también falla. Este es el orden a seguir, de lo más seguro a lo más peligroso.

## Encontrar al culpable

```bash
docker system df
```

La columna `RECLAIMABLE` indica lo que se puede liberar. Siempre aparecen cuatro sospechosos: las imágenes antiguas, la caché de build, los volúmenes y los logs. Ojo, los logs no salen en esta tabla.

Para pesar los logs:

```bash
sudo sh -c 'du -h /var/lib/docker/containers/*/*-json.log | sort -h | tail'
```

## Liberar sin riesgo

**1. La caché de build.** Se reconstruye sola; el próximo build solo será más lento.

```bash
docker builder prune
```

**2. Las imágenes que ningún contenedor usa.** Se volverán a descargar si hacen falta.

```bash
docker image prune -a
```

¿Dudas? Si guardas imágenes antiguas para volver atrás, limita el comando a las más viejas:

```bash
docker image prune -a --filter "until=720h"
```

**3. Un archivo de log enorme.** Vacíalo, no lo borres: Docker mantiene el archivo abierto y el espacio no se devolvería.

```bash
sudo truncate -s 0 /var/lib/docker/containers/<id>/<id>-json.log
```

## Lo que no debes lanzar en pleno pánico

```bash
docker system prune -a --volumes
```

Este comando circula mucho. Borra los contenedores detenidos y después los volúmenes anónimos que ya no se usan. Una base de datos parada «solo para liberar espacio» puede irse con ellos. Evita también `docker compose down -v`, que elimina los volúmenes del proyecto.

Lista primero los volúmenes huérfanos y mira qué contienen:

```bash
docker volume ls --filter dangling=true
```

## Por qué vuelve a pasar

Cada despliegue deja la imagen anterior en el disco. Con una imagen de 500 MB y dos publicaciones al día, puedes llenar hasta 30 GB en un mes. Bastan tres hábitos:

- limita el tamaño de los logs en la configuración de Docker;
- limpia las imágenes sin usar una vez por semana, con un filtro de antigüedad;
- vigila el disco, con una alerta al 80 %.

## Con Vercio

La página **Hôte** (servidor) muestra el espacio libre y lo que ocupa Docker: imágenes, contenedores, volúmenes, caché. Tú eliges qué se borra, con el detalle a la vista. Vercio también puede [avisarte](page:docs/everyday) cuando queda poco disco, antes de que la base de datos se pare.

Y antes de una gran limpieza, [comprueba tus copias de seguridad](page:blog/test-your-backups).
