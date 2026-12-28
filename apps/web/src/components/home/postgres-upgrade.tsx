import { useState, type ComponentProps, type ReactNode } from 'react'
import { Link } from '@tanstack/react-router'
import { parseVersionTag, type ImageUpdate } from '@vercio/shared'
import { CodeBlock } from '@/components/common/copy-field'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import type { Todo } from '@/lib/dashboard'
import { useOverview } from '@/lib/overview'

const DUMP = 'dump.sql'
const DATABASE_USER = '"${POSTGRES_USER:-postgres}"'
/** À partir de PostgreSQL 18, l'image officielle range ses données un dossier plus haut. */
const FIRST_MAJOR_WITH_PARENT_VOLUME = 18

type VersionTodo = Extract<Todo, { kind: 'version' }>

export function PostgresUpgradeButton({
  todo,
  ...button
}: { todo: VersionTodo } & ComponentProps<typeof Button>) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <Button {...button} onClick={() => setOpen(true)} />
      <Dialog open={open} onOpenChange={setOpen}>
        {open && <PostgresUpgrade todo={todo} />}
      </Dialog>
    </>
  )
}

function useContainerName(item: ImageUpdate): string {
  const overview = useOverview()
  const container = overview.data?.projects
    .flatMap((project) => project.environments)
    .find((env) => env.id === item.environmentId)
    ?.containers.find((candidate) => item.services.includes(candidate.service))
  return container?.name ?? item.services[0]!
}

function PostgresUpgrade({ todo: { version, images } }: { todo: VersionTodo }) {
  const item = images[0]!
  const container = useContainerName(item)
  const major = parseVersionTag(version.tag)?.numbers[0] ?? 0
  const folder =
    major >= FIRST_MAJOR_WITH_PARENT_VOLUME ? '/var/lib/postgresql' : '/var/lib/postgresql/data'
  const volume = `postgres-${major}`
  const service = item.services[0]!
  const compose = [
    'services:',
    `  ${service}:`,
    `    image: ${item.image.slice(0, item.image.lastIndexOf(':'))}:${version.tag}`,
    '    volumes:',
    `      - ${volume}:${folder}`,
    '',
    'volumes:',
    `  ${volume}:`,
  ].join('\n')

  return (
    <DialogContent className="max-h-[90svh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader className="text-left">
        <DialogTitle>Passer à {version.label}</DialogTitle>
        <DialogDescription>
          PostgreSQL ne lit pas les fichiers d’une autre version majeure : on exporte les données,
          puis on les recharge dans un volume neuf. L’ancien volume reste intact pour revenir en
          arrière. Prévoyez une coupure.
        </DialogDescription>
      </DialogHeader>
      <ol className="space-y-5 text-sm">
        <Step number={1} title="Arrêter les services qui écrivent dans la base">
          <p>
            Depuis la page de{' '}
            <Link
              to="/projets/$slug"
              params={{ slug: item.projectSlug }}
              search={{ env: item.environmentSlug }}
              className="text-brand underline underline-offset-4"
            >
              {item.projectName}
            </Link>{' '}
            et des autres projets qui l’utilisent. La base, elle, reste en marche.
          </p>
        </Step>
        <Step number={2} title="Exporter les données, sur le serveur">
          <CodeBlock
            wrap
            code={`docker exec ${container} sh -c 'pg_dumpall -U ${DATABASE_USER}' > ${DUMP}\ntail -n 3 ${DUMP}`}
          />
          <p>
            La fin du fichier doit contenir <code>PostgreSQL database cluster dump complete</code>.
            Sinon, arrêtez-vous là.
          </p>
        </Step>
        <Step
          number={3}
          title="Changer l’image et le volume dans le fichier Compose, puis déployer"
        >
          <CodeBlock code={compose} />
          <p>Laissez l’ancien volume dans la liste : c’est votre retour en arrière.</p>
        </Step>
        <Step number={4} title="Recharger les données">
          <CodeBlock
            wrap
            code={`docker exec -i ${container} sh -c 'psql -U ${DATABASE_USER} -d postgres' < ${DUMP}\ndocker exec ${container} sh -c 'vacuumdb -U ${DATABASE_USER} --all --analyze-only'`}
          />
          <p>
            Un rôle ou une base « already exists » est normal : l’image vient de les créer. Toute
            autre erreur mérite d’être lue.
          </p>
        </Step>
        <Step number={5} title="Redémarrer les services et vérifier">
          <p>En cas de problème, remettez l’ancienne image et l’ancien volume, puis déployez.</p>
        </Step>
      </ol>
      {images.length > 1 && (
        <p className="text-muted-foreground text-sm">
          À refaire pour chaque base : {images.map((image) => image.projectName).join(', ')}.
        </p>
      )}
    </DialogContent>
  )
}

function Step({ number, title, children }: { number: number; title: string; children: ReactNode }) {
  return (
    <li className="grid grid-cols-[1.75rem_minmax(0,1fr)] gap-x-3">
      <span
        aria-hidden
        className="bg-accent text-accent-foreground font-display flex size-7 items-center justify-center rounded-full font-semibold"
      >
        {number}
      </span>
      <div className="min-w-0 space-y-2">
        <h3 className="pt-0.5 text-lg font-semibold">{title}</h3>
        {children}
      </div>
    </li>
  )
}
