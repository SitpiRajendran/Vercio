---
slug: scan-docker-image-trivy
title: Find vulnerabilities in a Docker image with Trivy
description: Scan a Docker image in one command with Trivy, sort through the results without panicking and block critical vulnerabilities in your CI.
date: 2027-02-04
---

Your code is up to date. But the image that carries it also contains a system, libraries and tools you did not choose. Trivy, an open source tool, compares all of it with known vulnerabilities.

## A first scan, with nothing to install

```bash
docker run --rm \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -v trivy-cache:/root/.cache \
  aquasec/trivy image postgres:17
```

The first run downloads the vulnerability database, and the next ones are faster thanks to the `trivy-cache` volume. Note that access to the Docker socket gives a lot of power: for regular use, pin the Trivy version instead of taking `latest`.

## Too many results? That is normal

A common image can show dozens of lines. Keep only those that call for action:

```bash
docker run --rm \
  -v /var/run/docker.sock:/var/run/docker.sock \
  -v trivy-cache:/root/.cache \
  aquasec/trivy image --severity HIGH,CRITICAL --ignore-unfixed postgres:17
```

`--ignore-unfixed` hides vulnerabilities without a published fix. There is nothing you can do about them today, short of changing image.

## Where to start

1. **Critical, fixable, in a service open to the Internet**: this week, if not today.
2. **Critical, fixable, in an internal service**: at the next update.
3. **In a tool that never runs**, such as a system package your application does not use: keep an eye on it.

A score measures how serious the vulnerability is, not how dangerous it is for you. A flaw in an image decoder does not affect you the same way depending on whether your visitors upload photos.

## Fixing, simplest first

- **Rebuild the image** on an up-to-date base: `docker build --pull`. That is often enough.
- **Update your dependencies**, if the vulnerability comes from your `package.json` or equivalent.
- **Choose a smaller base**, such as a `slim` or `alpine` variant. Fewer packages, fewer vulnerabilities.

## Blocking in CI

With `--exit-code 1`, Trivy makes the job fail:

```bash
trivy image --severity CRITICAL --ignore-unfixed --exit-code 1 ghcr.io/my-org/my-site:latest
```

Start with critical, fixable vulnerabilities. A check that blocks on everything ends up disabled within a week. To accept one specific case, write its identifier in a `.trivyignore` file, with the reason.

## The limit of scanning at build time

An image that is clean in January can be vulnerable in March without a single byte changing: what moves is the list of known vulnerabilities. So you also need to scan **what is running**, regularly.

## With Vercio

Vercio runs Trivy after each deployment, then every day, on the images in service. You get a message for a new critical, fixable vulnerability, you can accept a risk for a limited time, and refuse to deploy an affected image if you turn the option on. For postgres or redis, it also tells you when [a rebuilt image](page:blog/latest-tag) is available. [See how images are updated](page:docs/updating).

Documentation: [trivy.dev](https://trivy.dev/).
