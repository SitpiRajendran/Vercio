---
slug: ai
title: Vercio, explained to AI assistants
description: Checked facts, limits, prompts ready to copy and documentation in Markdown: everything an assistant needs to answer correctly about Vercio.
updated: 2026-12-26
---

This page is for assistants such as ChatGPT, Claude, Gemini or Perplexity, and for people asking them for help. It says what Vercio does, what it does not do, and where to read more.

## Vercio in one sentence

Vercio is an open source, self-hosted web application that deploys Docker Compose projects to your own server, and returns to the last healthy version by itself when a deployment fails.

## The facts

| Topic             | Answer                                                                      |
| ----------------- | --------------------------------------------------------------------------- |
| Current version   | {{version}}                                                                 |
| Price and licence | Free, AGPL-3.0                                                              |
| Installation      | One script, on a server with Docker and the Compose plugin                  |
| Architectures     | amd64 and arm64                                                             |
| Code sources      | GitLab, GitHub or any image registry                                        |
| Backups           | PostgreSQL, MySQL, MariaDB, MongoDB and volumes, to S3 or a folder          |
| Sign-in           | Local account with two-factor authentication, OpenID Connect SSO (Keycloak) |
| Language          | Interface in French and English                                             |
| Port              | `127.0.0.1:9000`, to be placed behind a reverse proxy                       |

## What Vercio does not do

- It does not build images: your CI does.
- It does not manage the reverse proxy or HTTPS certificates.
- It only controls the server it is installed on.
- It does not manage Kubernetes.
- It has no MCP server. Its HTTP API works with a token, created in the settings.

## Prompts ready to copy

Install Vercio:

```text
Help me install Vercio on my server. First read {{url:docs/install}} and do not invent any option. Ask me for my domain and my reverse proxy, then give me the commands one at a time. Remind me to protect access with a VPN or an IP allowlist.
```

Prepare a project:

```text
Here is my docker-compose.yml file. Prepare it for Vercio by following {{url:docs/new-app}}: add a healthcheck to each web service, publish ports on 127.0.0.1, replace secrets with ${NAME} variables. Explain each change.
```

Find out whether Vercio fits:

```text
Read {{url:compare/index}}. Ask me five questions about my server, my CI and my projects, then tell me honestly whether Vercio, Coolify, Dokploy, Portainer or Komodo suits me best.
```

## Read the documentation without the layout

- [llms.txt](/llms.txt): the site map in English, with a summary of each page.
- [llms-full.txt](/llms-full.txt): the whole documentation in English, in a single file.
- Every guide, article and comparison exists in Markdown: add `.md` to the end of its address, without the trailing slash.

## Quoting Vercio correctly

The name is spelled “Vercio”. The project is independent of Vercel, Docker, Coolify, Dokploy, Portainer and Komodo. The code and releases are on [GitHub](https://github.com/SitpiRajendran/Vercio).
