# Guía de administración

Ajustes, cuentas, SSO, copias de seguridad y recuperación. Para una primera instalación, empieza por el [README](../../README.md#get-started). Para saber cómo funciona Vercio por dentro, resolver problemas y añadir una aplicación paso a paso, consulta la [guía de explotación](exploitation.md).

> La interfaz está disponible en francés y en inglés: cada persona elige en el menú de su cuenta. Los nombres de los menús se indican a continuación en francés, con su significado.

- [Configuración](#configuración)
- [Uso diario](#uso-diario)
- [Cuentas y roles](#cuentas-y-roles), [SSO con Keycloak](#configurar-el-sso-con-keycloak)
- [Copias de seguridad](#copias-de-seguridad), [restaurar Vercio a mano](#restaurar-vercio-a-mano-si-ya-no-arranca)
- [Acceso de emergencia](#acceso-de-emergencia)
- [Actualizar Vercio](#actualizar-vercio)

## Configuración

Los ajustes de instalación están en el archivo `.env`, junto a `docker-compose.yml`. Después de un cambio: `docker compose up -d`. Todo lo demás (proveedores Git, registries, SSO, notificaciones, copias de seguridad) se configura en la página **Paramètres** (Ajustes).

| Variable                                              | Función                                                                                                 |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `PUBLIC_URL`                                          | Dirección pública de Vercio, por ejemplo `https://vercio.example.com`                                   |
| `VERCIO_SECRET_KEY`                                   | Clave que cifra los secretos guardados. **Guarda una copia fuera del servidor.**                        |
| `DB_PASSWORD`                                         | Contraseña de la base de datos propia de Vercio                                                         |
| `VERCIO_SETUP_CODE`                                   | Código que se pide al crear la primera cuenta de administrador                                          |
| `TZ`                                                  | Zona horaria de las copias de seguridad programadas (`Europe/Paris` por defecto)                        |
| `TRUST_PROXY`                                         | Número de proxies inversos delante de Vercio (`1` por defecto)                                          |
| `VERCIO_ADMIN_USERNAME`, `VERCIO_ADMIN_PASSWORD`      | Crean el primer administrador al arrancar, sin la página de instalación                                 |
| `OIDC_ISSUER`, `OIDC_CLIENT_ID`, `OIDC_CLIENT_SECRET` | Inicio de sesión con SSO (opcional; también se puede configurar en la página de ajustes, ver más abajo) |
| `OIDC_PROVIDER_NAME`                                  | Nombre que aparece en el botón de inicio de sesión con SSO (`Keycloak` por defecto)                     |
| `OIDC_ROLES_CLAIMS`                                   | Dónde se leen los roles en el token de SSO (ver más abajo)                                              |
| `VERCIO_LOCAL_AUTH`                                   | `false` para permitir solo el SSO                                                                       |
| `VERCIO_TAG`                                          | Versión de la imagen que se ejecuta (`latest` por defecto)                                              |
| `VERCIO_UPDATE_CHECK`                                 | `false` para dejar de consultar en GitHub si hay versiones nuevas                                       |
| `VERCIO_VULN_SCAN`                                    | `false` para desactivar el análisis de vulnerabilidades de las imágenes en ejecución (Trivy)            |
| `VERCIO_TRIVY_DB_REPOSITORY`                          | Réplica interna de la base de vulnerabilidades de Trivy, para servidores sin internet                   |
| `VERCIO_PORT`                                         | Puerto local en el que escucha Vercio (`9000` por defecto)                                              |

## Uso diario

1. **Paramètres → Code et images** (Ajustes → Código e imágenes): conecta GitLab o GitHub con un token. El registry de imágenes correspondiente se añade automáticamente.
2. **Nouveau projet** (Nuevo proyecto): elige el repositorio y el archivo Compose, o pégalo. Vercio encuentra las imágenes que construye tu CI.
3. **Déployer** (Desplegar) muestra primero lo que va a cambiar y después despliega la versión elegida. El registro del despliegue se muestra en directo y, después, los logs de los contenedores.
4. Para las actualizaciones automáticas, añade el webhook que aparece en la pestaña **Webhooks** del proyecto (Vercio puede crearlo por ti en GitLab o GitHub). Si GitLab o GitHub no pueden llegar a Vercio (detrás de una VPN, en una red interna), activa en su lugar **Surveillance du registry** (vigilancia del registry) en la misma pestaña: Vercio comprueba por sí mismo las imágenes seguidas cada 2 a 60 minutos y despliega las nuevas, con las mismas reglas que un webhook.
5. Las imágenes que Vercio no construye (postgres, redis, adminer…) se comparan con su registry cada 6 horas: cuando el mismo tag recibe una imagen nueva (correcciones de seguridad), el proyecto muestra **Nouvelle image** (Nueva imagen) y **Déployer** (Desplegar) la descarga. Las versiones más recientes (postgres 16 → 18) aparecen en la página **Mises à jour** (Actualizaciones), junto con la versión de Docker Engine del host. Cuando Docker procede de los paquetes oficiales de Docker (apt o dnf, con systemd), **Mettre à jour Docker** (Actualizar Docker) lo actualiza desde ahí: las versiones anteriores se reinstalan automáticamente si Docker o Vercio no vuelven a arrancar, y **Revenir à Docker X** (Volver a Docker X) permite volver atrás más adelante, cuando quieras.
6. **Sécurité** (Seguridad, pestaña del proyecto): Trivy analiza cada imagen en ejecución después de cada despliegue y todos los días con la base de vulnerabilidades del día (paquetes del sistema y dependencias de la aplicación: npm, pip, Go, Java…). Cada imagen indica con claridad lo que se sabe: ninguna vulnerabilidad conocida, la lista con las versiones corregidas, _código no visible_ (un front compilado servido por nginx: solo se analiza su sistema) o _análisis imposible_ con el motivo. Las vulnerabilidades se agrupan por paquete, y **Tout corriger** (Corregir todo) da el comando de actualización y un prompt para un asistente de IA, que se usan en el repositorio del proyecto. Los riesgos se pueden aceptar por vulnerabilidad durante 1 a 12 meses, las vulnerabilidades críticas que tienen corrección se notifican y un entorno puede negarse a desplegar una imagen que contenga alguna. Trivy se ejecuta en su propio contenedor de corta duración (`aquasec/trivy`, fijado por digest) y descarga su base de mirror.gcr.io o ghcr.io.
7. **Paramètres → Accueil** (Ajustes → Inicio): elige qué muestra la banda de la página de inicio y en qué lugar. Cuatro posiciones, 16 estadísticas (vulnerabilidades críticas, proyectos en línea, averías, último despliegue, proyectos sin ninguna copia de seguridad, procesador, memoria…), con vista previa. La elección vale para todos los usuarios.

## Cuentas y roles

Los administradores crean las cuentas en **Paramètres → Utilisateurs** (Ajustes → Usuarios). Cada persona configura la autenticación en dos pasos en su primer inicio de sesión y recibe 10 códigos de recuperación de un solo uso. Las aplicaciones de autenticación adicionales y los nuevos códigos de recuperación se gestionan desde el menú de la cuenta (« Double authentification », autenticación en dos pasos).

| Rol               | Puede…                                                |
| ----------------- | ----------------------------------------------------- |
| `vercio-admin`    | hacerlo todo, incluidos los ajustes y las cuentas     |
| `vercio-deployer` | desplegar, reiniciar, editar variables, leer los logs |
| `vercio-viewer`   | leer                                                  |

### Configurar el SSO con Keycloak

Las cuentas locales y el SSO funcionan a la vez: la página de inicio de sesión ofrece ambos.

1. En tu realm, crea un cliente OpenID Connect confidencial `vercio` solo con _Standard flow_:
   - _Valid redirect URIs_: `https://vercio.example.com/api/auth/oidc/callback`
   - _Valid post logout redirect URIs_: `https://vercio.example.com/connexion`
   - _Backchannel logout URL_: `https://vercio.example.com/api/auth/oidc/backchannel-logout` (con _Backchannel logout session required_)
   - _Advanced → Proof Key for Code Exchange_: `S256`
2. En la pestaña _Roles_ del cliente, crea `vercio-admin`, `vercio-deployer` y `vercio-viewer`, y asígnalos a tus usuarios o grupos. Sin uno de estos roles, se rechaza el inicio de sesión.
3. En Vercio, abre Paramètres (Ajustes) → « Connexion SSO » (inicio de sesión con SSO), introduce la dirección del realm (por ejemplo `https://keycloak.example.com/realms/my-realm`), el ID de cliente y el secreto, haz clic en « Tester » (Probar) y después en « Enregistrer » (Guardar). Se aplica de inmediato, sin reiniciar; la página también muestra las direcciones que debes copiar en Keycloak.

   Como alternativa, define `OIDC_ISSUER`, `OIDC_CLIENT_ID` y `OIDC_CLIENT_SECRET` en `.env` y ejecuta `docker compose up -d`. Las variables de `.env` tienen prioridad: la página de ajustes las muestra entonces en solo lectura. Las cuentas locales solo se pueden desactivar (`VERCIO_LOCAL_AUTH=false`) desde `.env`, así que un error en la página de ajustes nunca te deja sin acceso.

Los roles se vuelven a leer en cada inicio de sesión. Vercio los busca en los roles del cliente, los roles del realm y los grupos de primer nivel (un grupo `/vercio-admin` otorga el rol `vercio-admin`; un subgrupo como `/team/vercio-admin` no). `OIDC_ROLES_CLAIMS` cambia el lugar de donde se leen. Si Keycloak usa un certificado de una autoridad interna, añádelo con un `docker-compose.override.yml` junto a `docker-compose.yml`:

```yaml
services:
  vercio:
    environment:
      NODE_EXTRA_CA_CERTS: /etc/vercio/ca.pem
    volumes:
      - ./ca.pem:/etc/vercio/ca.pem:ro
```

### Tokens de API

Un administrador crea un token en **Paramètres → API** (Ajustes → API), con un rol (`vercio-deployer` o `vercio-viewer`) y una caducidad. Solo se muestra una vez. Un token no accede ni a los ajustes de administrador ni a las cuentas, y deja de funcionar si se desactiva la cuenta que lo creó.

```sh
curl -H "Authorization: Bearer $VERCIO_TOKEN" https://vercio.example.com/api/projects
```

Esta lista da el identificador de cada proyecto y de sus entornos. Para desplegar y luego seguir el resultado (`status`):

```sh
curl -X POST -H "Authorization: Bearer $VERCIO_TOKEN" \
  https://vercio.example.com/api/projects/PROYECTO/environments/ENTORNO/deployments
curl -H "Authorization: Bearer $VERCIO_TOKEN" https://vercio.example.com/api/deployments/DESPLIEGUE
```

Este comando despliega la configuración guardada. Para volver a desplegar la versión en servicio tal cual, añade `-H 'Content-Type: application/json' -d '{"version":"current"}'` al primer comando.

## Copias de seguridad

Añade un destino en **Paramètres → Sauvegardes** (Ajustes → Copias de seguridad), un bucket S3 o una carpeta, y configura después cada proyecto en su pestaña **Sauvegardes** (Copias de seguridad). En la misma página de ajustes, activa también la copia de seguridad del propio Vercio.

Cuando se elimina un proyecto o un entorno, sus copias de seguridad permanecen en el destino. Aparecen al final de esa página, en « Sauvegardes sans projet » (Copias de seguridad sin proyecto): un administrador puede descargarlas, ya descifradas, o eliminarlas.

Si cifras las copias de seguridad, anota la frase de cifrado en otro lugar: sin ella no se pueden leer. Para descifrar un archivo sin Vercio:

```sh
docker run --rm -i -v "$PWD:/w" ghcr.io/sitpirajendran/vercio \
  node dist/cli.js decrypt-backup /w/db.sql.gz.enc /w/db.sql.gz
```

### Copia antes del despliegue y prueba de restauración

Dos opciones de la pestaña **Sauvegardes** (Copias de seguridad) de un proyecto, activadas por defecto en una configuración nueva:

- **Avant chaque déploiement** (Antes de cada despliegue): las bases en marcha se copian justo antes de cambiar de versión. Si esta copia falla, el despliegue se cancela y no se reemplaza nada. Para volver a una versión anterior, **Revenir à ce commit** (Volver a este commit) recupera sus imágenes y su archivo Compose. Las variables actuales se conservan; si han cambiado desde entonces, **Revenir avec les anciennes variables** (Volver con las variables antiguas) recupera también las antiguas. Un administrador también puede marcar **Remettre aussi les données de cette version** (Restaurar también los datos de esta versión): se copia el estado actual y luego se reemplazan las bases. Lo escrito desde entonces desaparece de las bases. Los volúmenes no cambian.
- **Tester la restauration chaque semaine** (Probar la restauración cada semana): tras una copia programada, cada base se restaura en un contenedor desechable, sin red, con la misma imagen. Vercio cuenta las tablas y las filas y muestra la duración. Los archivos de volúmenes se leen por completo, sin restaurarse. Un fallo envía la notificación de copia fallida. Reserva espacio para una copia de tus bases durante la prueba.

### Restaurar Vercio a mano (si ya no arranca)

Descarga la copia de seguridad de Vercio (el archivo ya está descifrado) y, con la misma `VERCIO_SECRET_KEY` en `.env`:

```sh
docker compose stop vercio
(echo 'DROP SCHEMA IF EXISTS drizzle CASCADE; DROP SCHEMA public CASCADE; CREATE SCHEMA public;'; gunzip -c vercio-AAAA-MM-DD-vercio.sql.gz) \
  | docker compose exec -T db psql -v ON_ERROR_STOP=1 --single-transaction -U vercio vercio
docker compose start vercio
```

La primera línea vacía la base de datos para que la copia se restaure con exactitud, aunque la haya creado una versión anterior; Vercio la actualiza al arrancar. Todo ocurre en una sola transacción: si la importación falla, la base de datos queda como estaba.

## Acceso de emergencia

Al activar la autenticación en dos pasos, Vercio entrega 10 códigos de recuperación de un solo uso: guárdalos en un gestor de contraseñas o en papel. En la página de inicio de sesión, « Utiliser un code de secours » (Usar un código de recuperación) acepta uno en lugar del código de la aplicación de autenticación. Puedes generar códigos nuevos desde el menú de la cuenta (« Double authentification », autenticación en dos pasos).

Si un administrador pierde el teléfono, la contraseña y los códigos de recuperación, otro administrador puede restablecerlos. Si no, desde el servidor (quien puede ejecutar esto ya controla el servidor, así que no añade ningún riesgo):

```sh
docker compose exec vercio node dist/cli.js reset-totp <usuario>
docker compose exec vercio node dist/cli.js reset-password <usuario>
```

Si se rechazan todos los códigos de autenticación, comprueba primero el reloj del servidor: los códigos solo son válidos durante unos 30 segundos, así que un reloj desviado un minuto hace que se rechacen todos. Cuando la búsqueda de actualizaciones está activada, Vercio mide la diferencia con el reloj de GitHub, la compensa para los códigos de autenticación y la muestra en Paramètres (Ajustes) → « Pour les nerds » (Para los nerds). `timedatectl` debe mostrar `System clock synchronized: yes`; si no, activa NTP (`sudo timedatectl set-ntp true`) y asegúrate de que el puerto UDP 123 de salida está permitido. Después de demasiados códigos rechazados, la cuenta se bloquea durante 15 minutos; `docker compose restart vercio` levanta el bloqueo.

## Actualizar Vercio

Cuando se publica una versión nueva, Vercio la muestra en la parte inferior de la barra lateral. Un administrador puede actualizar desde ahí con un clic: Vercio hace primero una copia de seguridad de su base de datos (en el destino de copias de Vercio si hay uno configurado; si no, en su carpeta de datos), se reinicia con la versión nueva y vuelve a la anterior si la nueva no arranca. Tus sitios siguen funcionando durante la actualización.

PostgreSQL, la base de datos del propio Vercio, recibe sus correcciones aparte: Paramètres (Ajustes) → « Pour les nerds » (Para los nerds) → « Mettre à jour la base » (Actualizar la base). Vercio hace una copia de seguridad de su base, descarga la última imagen de la misma etiqueta (`postgres:17`) y se detiene alrededor de un minuto mientras la base se reinicia. Si la nueva imagen no funciona, se vuelve a la anterior. La versión mayor nunca cambia de este modo: pasar de la 17 a la 18 se sigue haciendo a mano, con una exportación y una importación. El botón requiere que la base esté en el mismo proyecto Compose que Vercio, como en el `docker-compose.yml` incluido, con la imagen oficial `postgres`.

Para actualizar a mano:

```sh
docker compose pull && docker compose up -d
```

Las imágenes se publican en `ghcr.io/sitpirajendran/vercio` (amd64 y arm64). Para quedarte en una versión concreta, define por ejemplo `VERCIO_TAG=v0.2.8` en `.env`. Los cambios de cada versión figuran en el [registro de cambios](../../CHANGELOG.md) y en la [página de versiones](https://github.com/SitpiRajendran/Vercio/releases).
