---
slug: alternativa-coolify
title: ¿Vercio o Coolify?
description: Coolify construye tus imágenes y gestiona el HTTPS. Vercio conserva tu CI y tu proxy, y devuelve tus proyectos Compose a la última versión sana.
updated: 2026-12-26
---

**En resumen.** Elige Coolify si empiezas de cero y quieres una plataforma que lo haga todo. Elige Vercio si ya tienes una CI, un proxy inverso y archivos Compose, y quieres desplegarlos sin miedo.

{{table:coolify}}

## Elige Coolify si…

- quieres que la herramienta construya tus imágenes desde Git;
- no tienes proxy inverso y quieres certificados automáticos;
- gestionas varios servidores desde una sola pantalla;
- buscas un catálogo de aplicaciones listas para usar.

## Elige Vercio si…

- tu CI de GitLab o GitHub ya construye tus imágenes;
- tus proyectos son archivos Compose y quieres una vuelta atrás automática cuando falla un despliegue. La documentación de Coolify precisa que sus actualizaciones progresivas no cubren las aplicaciones Docker Compose;
- quieres conservar tu nginx, tu Traefik o tu Caddy tal como está;
- te va bien una interfaz en francés. Por ahora es el único idioma.

## ¿Se puede pasar de uno a otro?

Sí, si tus proyectos usan Compose. Conserva el archivo, publica tus imágenes en un registry desde tu CI y crea después el proyecto en Vercio. La guía [Añadir una aplicación](page:docs/new-app) detalla cada paso. Haz antes una copia de seguridad de tus volúmenes.

{{sources:coolify}}
