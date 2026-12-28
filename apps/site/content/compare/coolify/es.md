---
slug: alternativa-coolify
title: ¿Vercio o Coolify?
description: En proyectos Compose, Vercio vuelve atrás solo, copia tus datos antes de cada cambio y comprueba cada semana que se pueden restaurar.
updated: 2026-12-26
---

**En resumen.** Vercio está hecho para los proyectos Docker Compose que no te puedes permitir romper. Se conecta a tu CI y a tu proxy, vuelve solo a la versión sana y prueba de verdad tus copias de seguridad.

## Lo que Vercio añade a tus proyectos Compose

- **Vuelta automática.** ¿Un contenedor no arranca? La última versión sana vuelve sola. Coolify precisa que sus [actualizaciones progresivas](https://coolify.io/docs/applications/deployments/rolling-updates) y sus [vueltas atrás](https://coolify.io/docs/applications/deployments/rollbacks) no cubren Docker Compose.
- **Una vuelta atrás completa.** Imágenes y archivo Compose vuelven juntos, tal como estaban. Tú eliges si conservas las variables actuales o recuperas las de entonces. Tus datos también vuelven, si lo pides: las bases se copian justo antes de cada despliegue.
- **Copias comprobadas.** Cada semana, Vercio restaura tus bases en un contenedor desechable y cuenta las filas. Sabes cuánto tarda una restauración antes de necesitarla.
- **Bases y volúmenes restaurados desde la interfaz**, cifrados si quieres y con control de integridad.
- **Actualizaciones sin cortes** para los servicios Compose que lo permiten.
- **Tu instalación sigue siendo tuya.** Tu CI construye, tu nginx, Traefik o Caddy conserva sus certificados. Si Vercio se detiene, tus sitios siguen en marcha.

{{table:coolify}}

## Cuándo te irá mejor Coolify

Coolify es una plataforma más amplia: construye las imágenes, gestiona los certificados, controla varios servidores y ofrece un catálogo de aplicaciones. Si empiezas de cero, sin CI ni proxy, es una buena opción.

## ¿Se puede pasar de uno a otro?

Sí, si tus proyectos usan Compose. Conserva el archivo, publica tus imágenes en un registry desde tu CI y crea después el proyecto en Vercio. La guía [Añadir una aplicación](page:docs/new-app) detalla cada paso. Haz antes una copia de seguridad de tus volúmenes.

{{sources:coolify}}
