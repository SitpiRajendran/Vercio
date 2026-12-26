---
slug: desplegar-sin-ssh
title: Desplegar por SSH funciona muy bien, hasta que un día deja de hacerlo
description: git pull y docker compose up bastan durante mucho tiempo. Cinco señales de que tu script de despliegue ha cumplido su ciclo, y qué usar en su lugar.
date: 2026-12-26
---

```bash
ssh servidor 'cd mi-sitio && docker compose pull && docker compose up -d'
```

Esta línea ha puesto en línea innumerables sitios, y no tiene nada de vergonzoso. Si tienes un solo proyecto y nadie más lo toca, quédate con ella. Estos son los momentos en que empieza a salir cara.

## Cinco señales de que toca cambiar

1. **Nadie sabe qué versión está en marcha.** El tag dice `latest`, el servidor lleva tres semanas de retraso y hay que abrir un terminal para saberlo.
2. **Volver atrás exige buscar en el historial del shell.** En plena caída, por supuesto.
3. **Tu clave SSH anda por la CI.** Quien modifica el pipeline puede hacer lo que quiera en el servidor.
4. **Alguien del equipo quiere reiniciar un servicio** y tienes que darle acceso completo.
5. **Las copias de seguridad están en un cron** que nadie ha mirado desde hace un año.

## ¿Por qué no Kubernetes?

Porque tienes un servidor, no una flota. Kubernetes responde a preguntas que todavía no te haces, y trae otras nuevas.

## El punto medio

Conserva tu archivo Compose y tu CI. Añade solo lo que falta entre los dos: un historial, un control de salud, una vuelta atrás, permisos por persona.

Ese es el lugar de Vercio. Tu CI construye la imagen, Vercio la despliega, espera a que esté sana y recupera la anterior si hace falta. No necesita tu clave SSH: se ejecuta en el servidor y la CI le envía un webhook. Si la CI no puede llegar a él, Vercio vigila el registry por sí mismo.

¿Y si detienes Vercio? Tus sitios siguen funcionando. Tus archivos Compose siguen siendo tuyos.

[Instalar Vercio](page:docs/install) requiere un script y unas pocas líneas de configuración para tu proxy.
