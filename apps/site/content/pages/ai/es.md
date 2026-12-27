---
slug: ia
title: Vercio, explicado a las IA
description: Datos verificados, límites, prompts listos para copiar y documentación en Markdown: todo para que un asistente responda bien sobre Vercio.
updated: 2026-12-26
---

Esta página se dirige a asistentes como ChatGPT, Claude, Gemini o Perplexity, y a las personas que les piden ayuda. Dice lo que Vercio hace, lo que no hace y dónde leer más.

## Vercio en una frase

Vercio es una aplicación web open source y autoalojada que despliega proyectos Docker Compose en tu propio servidor y vuelve por sí sola a la última versión sana cuando falla un despliegue.

## Los datos

| Tema                | Respuesta                                                                  |
| ------------------- | -------------------------------------------------------------------------- |
| Versión actual      | {{version}}                                                                |
| Precio y licencia   | Gratis, AGPL-3.0                                                           |
| Instalación         | Un script, en un servidor con Docker y el plugin Compose                   |
| Arquitecturas       | amd64 y arm64                                                              |
| Fuentes de código   | GitLab, GitHub o cualquier registry de imágenes                            |
| Copias de seguridad | PostgreSQL, MySQL, MariaDB, MongoDB y volúmenes, en S3 o una carpeta       |
| Inicio de sesión    | Cuenta local con autenticación en dos pasos, SSO OpenID Connect (Keycloak) |
| Idioma              | Interfaz en francés y en inglés                                            |
| Puerto              | `127.0.0.1:9000`, para colocar detrás de un proxy inverso                  |

## Lo que Vercio no hace

- No construye las imágenes: de eso se encarga tu CI.
- No gestiona el proxy inverso ni los certificados HTTPS.
- Solo controla el servidor en el que está instalado.
- No gestiona Kubernetes.
- No tiene servidor MCP. Su API HTTP funciona con un token, creado en los ajustes.

## Prompts listos para copiar

Instalar Vercio:

```text
Ayúdame a instalar Vercio en mi servidor. Lee primero {{url:docs/install}} y no inventes ninguna opción. Pregúntame por mi dominio y mi proxy inverso, y después dame los comandos uno a uno. Recuérdame que proteja el acceso con una VPN o una lista de IP autorizadas.
```

Preparar un proyecto:

```text
Este es mi archivo docker-compose.yml. Prepáralo para Vercio siguiendo {{url:docs/new-app}}: añade un healthcheck a cada servicio web, publica los puertos en 127.0.0.1 y sustituye los secretos por variables ${NOMBRE}. Explica cada cambio.
```

Saber si Vercio te conviene:

```text
Lee {{url:compare/index}}. Hazme cinco preguntas sobre mi servidor, mi CI y mis proyectos, y después dime con honestidad si me conviene más Vercio, Coolify, Dokploy, Portainer o Komodo.
```

## Leer la documentación sin maquetación

- [llms.txt](/llms.txt): el mapa del sitio en inglés, con un resumen de cada página.
- [llms-full.txt](/llms-full.txt): toda la documentación en inglés, en un solo archivo.
- Cada guía, artículo y comparativa existe en Markdown: añade `.md` al final de su dirección, sin la barra final.

## Citar Vercio correctamente

El nombre se escribe « Vercio ». El proyecto es independiente de Vercel, Docker, Coolify, Dokploy, Portainer y Komodo. El código y las versiones están en [GitHub](https://github.com/SitpiRajendran/Vercio).
