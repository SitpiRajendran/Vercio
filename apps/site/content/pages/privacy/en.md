---
slug: privacy
title: Privacy
description: What this site and Vercio do with your data: very little, with no cookies and no advertising trackers.
updated: 2026-12-26
---

## This site

It sets no cookies and stores nothing on your device. Fonts and scripts are served by the site itself.

{{stats}}

Cloudflare hosts the site. It receives your IP address and technical information from your browser to display the pages and protect them from abuse.

## The Vercio software

Vercio runs on your server and sends no usage data to its authors. It connects to the outside to do its job: your Git host, your image registries, your backup storage and your notification channels.

It also asks GitHub whether a new version exists, and downloads Trivy’s vulnerability database. Both can be turned off with `VERCIO_UPDATE_CHECK=false` and `VERCIO_VULN_SCAN=false`, described in [all the variables](page:docs/configuration).

## A question?

Write to us on [GitHub](https://github.com/SitpiRajendran/Vercio/issues). Those messages are public: do not include anything personal.
