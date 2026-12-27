import type { DatabaseEngine } from '@vercio/shared'

/** Moteur d'après l'image (`postgres:16`, `bitnami/postgresql`, `mariadb:11`, `mongo:7`…). */
export function databaseEngine(image: string): DatabaseEngine | null {
  const repository = image.split('@')[0]!.replace(/:[^/:]+$/, '')
  const name = repository.split('/').at(-1)!.toLowerCase()
  if (/^(postgres|postgresql|postgis|timescaledb(-ha)?|pgvector)$/.test(name)) return 'postgres'
  if (/^mariadb$/.test(name)) return 'mariadb'
  if (/^(mysql|mysql-server|percona-server|percona)$/.test(name)) return 'mysql'
  if (/^(mongo|mongodb|mongodb-community-server)$/.test(name)) return 'mongo'
  return null
}

/** Extension du fichier exporté (déjà compressé par Vercio ou par l'outil). */
export const DUMP_EXTENSION: Record<DatabaseEngine, string> = {
  postgres: 'sql.gz',
  mysql: 'sql.gz',
  mariadb: 'sql.gz',
  mongo: 'archive.gz',
}

/**
 * Scripts lancés dans le conteneur de la base (`sh -c`) : les identifiants viennent de ses
 * propres variables (images officielles et Bitnami), jamais de Vercio.
 */
const POSTGRES_AUTH =
  'export PGUSER="${POSTGRES_USER:-${POSTGRESQL_USERNAME:-postgres}}"; ' +
  'export PGPASSWORD="${POSTGRES_PASSWORD:-${POSTGRESQL_PASSWORD:-$POSTGRESQL_POSTGRES_PASSWORD}}"; ' +
  'for i in $(seq 1 60); do pg_isready -q && break; sleep 1; done; '

const MYSQL_AUTH =
  'ROOT="${MARIADB_ROOT_PASSWORD:-${MYSQL_ROOT_PASSWORD:-}}"; ' +
  'if [ -n "$ROOT" ] || [ -z "${MARIADB_USER:-${MYSQL_USER:-}}" ]; then ' +
  'export MYSQL_PWD="$ROOT"; USR=root; ' +
  'else export MYSQL_PWD="${MARIADB_PASSWORD:-${MYSQL_PASSWORD:-}}"; USR="${MARIADB_USER:-$MYSQL_USER}"; ' +
  'DB="${MARIADB_DATABASE:-${MYSQL_DATABASE:-}}"; fi; '

const MONGO_AUTH =
  'AUTH=""; if [ -n "${MONGO_INITDB_ROOT_USERNAME:-}" ]; then ' +
  'AUTH="--username=$MONGO_INITDB_ROOT_USERNAME --password=$MONGO_INITDB_ROOT_PASSWORD --authenticationDatabase=admin"; fi; '

const COUNT_LINE = 'VERCIO_COUNT'
const SUM_LINES = `{ T=0; R=0; while read -r N; do T=$((T+1)); R=$((R+N)); done; echo "${COUNT_LINE} $T $R"; }`

const POSTGRES_TABLES =
  "from pg_class c join pg_namespace n on n.oid = c.relnamespace where c.relkind = 'r' " +
  "and n.nspname !~ '^pg_' and n.nspname <> 'information_schema'"
const MYSQL_TABLES =
  "from information_schema.tables where table_type = 'BASE TABLE' and table_schema not in " +
  "('mysql', 'sys', 'performance_schema', 'information_schema')"
const MYSQL_QUOTE = 'char(96 using utf8mb4)'

export function countScript(engine: DatabaseEngine, { rows }: { rows: boolean }): string {
  switch (engine) {
    case 'postgres': {
      const query = rows
        ? `select format('select count(*) from %I.%I;', n.nspname, c.relname) ${POSTGRES_TABLES}`
        : `select 0 ${POSTGRES_TABLES}`
      return (
        `${POSTGRES_AUTH}psql -XAtq -d postgres -c "select datname from pg_database where datallowconn and not datistemplate" | ` +
        `while read -r D; do psql -XAtq -d "$D" -c "${query}"${rows ? ' | psql -XAtq -d "$D"' : ' </dev/null'}; done | ${SUM_LINES}`
      )
    }
    case 'mysql':
    case 'mariadb': {
      const table = `${MYSQL_QUOTE}, table_schema, ${MYSQL_QUOTE}, '.', ${MYSQL_QUOTE}, table_name, ${MYSQL_QUOTE}`
      const query = rows
        ? `select concat('select count(*) from ', ${table}, ';') ${MYSQL_TABLES}`
        : `select 0 ${MYSQL_TABLES}`
      return (
        `${MYSQL_AUTH}CLI="$(command -v mariadb || command -v mysql)"; "$CLI" -u"$USR" -N -B -e "${query}" | ` +
        `${rows ? '"$CLI" -u"$USR" -N -B | ' : ''}${SUM_LINES}`
      )
    }
    case 'mongo':
      return (
        `${MONGO_AUTH}SH="$(command -v mongosh || command -v mongo)"; exec "$SH" $AUTH --quiet --eval '` +
        'let t = 0, r = 0; db.adminCommand({ listDatabases: 1 }).databases.forEach(function (d) { ' +
        'if (["admin", "config", "local"].includes(d.name)) return; const s = db.getSiblingDB(d.name); ' +
        's.getCollectionInfos({ type: "collection" }).forEach(function (c) { if (c.name.startsWith("system.")) return; ' +
        `t++; ${rows ? 'r += Number(s.getCollection(c.name).countDocuments({})); ' : ''}}) }); ` +
        `print("${COUNT_LINE} " + t + " " + r)'`
      )
  }
}

export function parseCount(lines: string[]): { tables: number; rows: number } | null {
  const match = lines
    .map((line) => new RegExp(`${COUNT_LINE} (\\d+) (\\d+)$`).exec(line))
    .find(Boolean)
  return match ? { tables: Number(match[1]), rows: Number(match[2]) } : null
}

/**
 * Le serveur provisoire lancé par les images officielles pendant leur initialisation répond sur
 * le socket local puis s'arrête : seule l'écoute TCP annonce le serveur définitif.
 */
export function readyScript(engine: DatabaseEngine): string {
  const until = (command: string) =>
    `for i in $(seq 1 120); do ${command} >/dev/null 2>&1 && exit 0; sleep 1; done; exit 1`
  switch (engine) {
    case 'postgres':
      return until('pg_isready -q -h 127.0.0.1')
    case 'mysql':
    case 'mariadb':
      return `ADM="$(command -v mariadb-admin || command -v mysqladmin)"; ${until('"$ADM" ping -h 127.0.0.1 --protocol=tcp --silent')}`
    case 'mongo':
      return `SH="$(command -v mongosh || command -v mongo)"; ${until('"$SH" --quiet --eval "db.runCommand({ping:1})"')}`
  }
}

/** Avec `pg_dumpall --clean`, le rôle courant ne peut pas être recréé : erreurs attendues. */
export function importErrors(lines: string[]): string[] {
  return lines.filter(
    (line) =>
      /ERROR|error/.test(line) &&
      !/current user cannot be dropped|role "[^"]+" already exists/.test(line),
  )
}

const CREDENTIALS = /^(POSTGRES|POSTGRESQL|MYSQL|MARIADB)_/
const UNUSABLE_CREDENTIALS = /_FILE$|REPLICATION|MASTER|SLAVE/

export function disposableEnv(engine: DatabaseEngine, source: string[]): Record<string, string> {
  if (engine === 'mongo') return {}
  const env = Object.fromEntries(
    source
      .map((entry) => [entry.slice(0, entry.indexOf('=')), entry.slice(entry.indexOf('=') + 1)])
      .filter(([key]) => CREDENTIALS.test(key!) && !UNUSABLE_CREDENTIALS.test(key!)),
  ) as Record<string, string>
  if (engine === 'postgres') {
    if (!env.POSTGRES_PASSWORD) env.POSTGRES_HOST_AUTH_METHOD = 'trust'
  } else if (!Object.keys(env).some((key) => /ROOT_PASSWORD|EMPTY_PASSWORD/.test(key))) {
    env.MYSQL_ALLOW_EMPTY_PASSWORD = 'yes'
    env.MARIADB_ALLOW_EMPTY_ROOT_PASSWORD = 'yes'
  }
  return env
}

/** Écrit l'export sur la sortie standard. */
export function dumpScript(engine: DatabaseEngine): string {
  switch (engine) {
    case 'postgres':
      return `${POSTGRES_AUTH}exec pg_dumpall --clean --if-exists`
    case 'mysql':
    case 'mariadb':
      // Avec un utilisateur sans droits root : sa base seulement.
      return (
        `${MYSQL_AUTH}DUMP="$(command -v mariadb-dump || command -v mysqldump)"; ` +
        'if [ -n "${DB:-}" ]; then exec "$DUMP" -u"$USR" --single-transaction --routines --triggers --databases "$DB"; ' +
        'else exec "$DUMP" -u"$USR" --single-transaction --routines --triggers --events --all-databases --add-drop-database; fi'
      )
    case 'mongo':
      return `${MONGO_AUTH}exec mongodump $AUTH --archive --gzip --quiet`
  }
}

/** Lit l'export sur l'entrée standard et remplace les données. */
export function restoreScript(engine: DatabaseEngine): string {
  switch (engine) {
    case 'postgres':
      // Erreurs non bloquantes (ex. rôle courant non supprimable) : comme `pg_dumpall --clean`.
      return `${POSTGRES_AUTH}exec psql -X -q -d postgres -v ON_ERROR_STOP=0`
    case 'mysql':
    case 'mariadb':
      return (
        `${MYSQL_AUTH}CLI="$(command -v mariadb || command -v mysql)"; ` +
        'for i in $(seq 1 60); do "$CLI" -u"$USR" -e "select 1" >/dev/null 2>&1 && break; sleep 1; done; ' +
        // MySQL 8 refuse la suppression de sa base système, que mysqldump écrit pourtant.
        `LC_ALL=C sed '\\#^/[*]!40000 DROP DATABASE IF EXISTS \`mysql\`#d' | "$CLI" -u"$USR"`
      )
    case 'mongo':
      return (
        `${MONGO_AUTH}SH="$(command -v mongosh || command -v mongo)"; ` +
        'for i in $(seq 1 60); do "$SH" $AUTH --quiet --eval "db.runCommand({ping:1})" >/dev/null 2>&1 && break; sleep 1; done; ' +
        `exec mongorestore $AUTH --archive --gzip --drop --quiet`
      )
  }
}
