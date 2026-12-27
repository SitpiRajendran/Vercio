---
slug: rotacion-logs-docker
title: Limitar el tamaño de los logs de Docker de una vez por todas
description: Por defecto, Docker guarda los logs sin límite. El ajuste para daemon.json o Compose, y el paso olvidado para que se aplique.
date: 2027-01-28
---

Un contenedor hablador puede escribir varios gigabytes de logs por semana. Por defecto, Docker los guarda todos en un solo archivo, hasta llenar el disco. Dos líneas de configuración resuelven el asunto.

## El ajuste para todo el servidor

Abre `/etc/docker/daemon.json`, o créalo:

```json
{
  "log-driver": "local",
  "log-opts": {
    "max-size": "10m",
    "max-file": "3"
  }
}
```

Cada contenedor guarda entonces como máximo tres archivos de 10 MB. Los valores van entre comillas, incluso el número 3. Comprueba el archivo antes de reiniciar, porque una coma de más impide que Docker arranque:

```bash
sudo dockerd --validate --config-file /etc/docker/daemon.json
```

```bash
sudo systemctl restart docker
```

Este reinicio detiene tus contenedores unos instantes. Hazlo a una hora tranquila.

## El paso que todos olvidan

El nuevo ajuste solo afecta a los contenedores **creados después**. Reiniciar un contenedor no basta, hay que recrearlo:

```bash
docker compose up -d --force-recreate
```

Para comprobarlo:

```bash
docker inspect --format '{{json .HostConfig.LogConfig}}' mi-contenedor
```

## El ajuste para un solo servicio

Si no puedes tocar el servidor, o si un servicio habla más que los demás, pon el límite en el archivo Compose:

```yaml
services:
  web:
    image: ghcr.io/mi-organizacion/mi-sitio:latest
    logging:
      driver: local
      options:
        max-size: 10m
        max-file: '3'
```

## ¿local o json-file?

| Driver      | ¿Por defecto? | Rotación de serie   | Conviene saber                       |
| ----------- | ------------- | ------------------- | ------------------------------------ |
| `json-file` | Sí            | Ninguna             | Lo leen muchas herramientas externas |
| `local`     | No            | 5 archivos de 20 MB | Más compacto, recomendado por Docker |

`docker logs` funciona con los dos. Quédate con `json-file`, con los mismos límites, si un recolector como Promtail lee directamente los archivos.

## ¿Cuánto guardar?

30 MB por servicio suelen ser varios días para un sitio pequeño. Si tienes que conservar los logs más tiempo, por ejemplo por una obligación legal, no subas el límite: envíalos a otro servidor.

Piensa también en el origen. Una aplicación en modo `debug` en producción llena sus 30 MB en una hora, y el error que buscas ha desaparecido.

¿El disco ya está lleno? Empieza por [liberar espacio sin riesgo](page:blog/disk-full).

## Con Vercio

Vercio muestra en directo los logs de cada contenedor y respeta los ajustes de tu archivo Compose. No sustituye a la rotación: pon primero el límite. Su aviso de poco disco sirve de red de seguridad, y [la guía del día a día](page:docs/everyday) enseña dónde está lo demás.

Referencia: [la configuración de logs en la documentación de Docker](https://docs.docker.com/engine/logging/configure/).
