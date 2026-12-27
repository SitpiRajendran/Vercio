---
slug: escanear-imagen-docker-trivy
title: Buscar vulnerabilidades en una imagen Docker con Trivy
description: Analiza una imagen Docker con un solo comando de Trivy, ordena los resultados sin alarmarte y bloquea los fallos críticos en tu CI.
date: 2027-02-04
---

Tu código está al día. Pero la imagen que lo transporta contiene también un sistema, bibliotecas y herramientas que no has elegido. Trivy, una herramienta libre, compara todo eso con las vulnerabilidades conocidas.

## Un primer análisis, sin instalar nada

```bash
docker run --rm \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -v trivy-cache:/root/.cache \
  aquasec/trivy image postgres:17
```

La primera vez descarga la base de vulnerabilidades; las siguientes van más rápido gracias al volumen `trivy-cache`. Ten en cuenta que el acceso al socket de Docker da mucho poder: para un uso habitual, fija la versión de Trivy en lugar de usar `latest`.

## ¿Demasiados resultados? Es normal

Una imagen corriente puede mostrar decenas de líneas. Quédate solo con las que piden una acción:

```bash
docker run --rm \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -v trivy-cache:/root/.cache \
  aquasec/trivy image --severity HIGH,CRITICAL --ignore-unfixed postgres:17
```

`--ignore-unfixed` oculta las vulnerabilidades sin corrección publicada. Hoy no puedes hacer nada con ellas, salvo cambiar de imagen.

## Por dónde empezar

1. **Crítica, corregible, en un servicio abierto a Internet**: esta semana, o incluso hoy.
2. **Crítica, corregible, en un servicio interno**: en la próxima actualización.
3. **En una herramienta que nunca se ejecuta**, como un paquete del sistema que tu aplicación no usa: tenla vigilada.

Una puntuación mide la gravedad del fallo, no el peligro para ti. Un fallo en un lector de imágenes no te afecta igual si tus visitantes suben fotos o no.

## Corregir, de lo más sencillo a lo menos

- **Reconstruye la imagen** con una base al día: `docker build --pull`. Muchas veces basta.
- **Actualiza tus dependencias**, si el fallo viene de tu `package.json` o equivalente.
- **Elige una base más pequeña**, como una variante `slim` o `alpine`. Menos paquetes, menos fallos.

## Bloquear en la CI

Con `--exit-code 1`, Trivy hace fallar el job:

```bash
trivy image --severity CRITICAL --ignore-unfixed --exit-code 1 ghcr.io/mi-organizacion/mi-sitio:latest
```

Empieza por los fallos críticos y corregibles. Un control que bloquea por todo acaba desactivado en una semana. Para aceptar un caso concreto, apunta su identificador en un archivo `.trivyignore`, con el motivo.

## El límite de analizar solo en el build

Una imagen limpia en enero puede ser vulnerable en marzo sin haber cambiado ni un byte: lo que cambia es la lista de fallos conocidos. Por eso también hay que analizar **lo que está en marcha**, con regularidad.

## Con Vercio

Vercio ejecuta Trivy después de cada despliegue y luego cada día, sobre las imágenes en servicio. Recibes un mensaje si aparece un fallo crítico corregible, puedes aceptar un riesgo por un tiempo limitado y negarte a desplegar una imagen afectada si activas la opción. Para postgres o redis, también indica cuándo hay [una imagen reconstruida](page:blog/latest-tag). [Ver cómo se actualizan las imágenes](page:docs/updating).

Documentación: [trivy.dev](https://trivy.dev/).
