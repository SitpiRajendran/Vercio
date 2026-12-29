import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, ArrowUpCircle, Check, Loader2 } from 'lucide-react'
import type { DatabaseUpdateRun, DatabaseUpdateStatus } from '@vercio/shared'
import { UPDATE_RUNNING, UpdateSteps } from '@/components/layout/vercio-update'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { api } from '@/lib/api'
import { formatDateTime } from '@/lib/format'
import { translateMessage } from '@/lib/i18n'

const QUERY_KEY = ['system', 'database-update']
const STEPS = [
  'Sauvegarde de la base de Vercio',
  'Téléchargement de la nouvelle image',
  'Redémarrage de la base et de Vercio',
]

const isRunning = (status?: DatabaseUpdateStatus) =>
  Boolean(status?.run && UPDATE_RUNNING.includes(status.run.phase))

export function useDatabaseUpdate() {
  return useQuery({
    queryKey: QUERY_KEY,
    queryFn: api.system.databaseUpdate,
    staleTime: 10 * 60_000,
    refetchInterval: (query) => (isRunning(query.state.data) ? 2000 : false),
    retry: false,
  })
}

export function DatabaseUpdateButton() {
  const { data } = useDatabaseUpdate()
  const [open, setOpen] = useState(false)
  if (!data) return null
  return (
    <>
      <Button
        size="sm"
        variant={data.available ? 'default' : 'outline'}
        onClick={() => setOpen(true)}
      >
        <ArrowUpCircle />
        Mettre à jour la base
      </Button>
      <Dialog open={open || isRunning(data)} onOpenChange={setOpen}>
        {isRunning(data) ? <Progress run={data.run!} /> : <Confirmation status={data} />}
      </Dialog>
    </>
  )
}

function Confirmation({ status }: { status: DatabaseUpdateStatus }) {
  const client = useQueryClient()
  const start = useMutation({
    mutationFn: api.system.startDatabaseUpdate,
    onSuccess: (data) => client.setQueryData(QUERY_KEY, data),
  })
  const upToDate = status.available === false
  return (
    <DialogContent className="sm:max-w-lg">
      <DialogHeader>
        <DialogTitle>Mettre à jour la base de Vercio</DialogTitle>
        <DialogDescription>
          PostgreSQL {status.version}
          {status.image && ` · ${status.image}`}
        </DialogDescription>
      </DialogHeader>
      {status.run && <Outcome run={status.run} />}
      {status.canUpdate ? (
        upToDate ? (
          <p className="text-sm">Vous avez déjà la dernière image de {status.image}.</p>
        ) : (
          <p className="text-sm">
            Vercio sauvegarde sa base, télécharge les derniers correctifs, puis s’arrête le temps de
            la redémarrer (environ une minute). Vos sites continuent de tourner. Si la nouvelle
            image ne démarre pas, l’ancienne est remise en place. La version majeure de PostgreSQL
            ne change pas.
          </p>
        )
      ) : (
        <p className="text-muted-foreground text-sm">
          Mise à jour depuis l’interface impossible : {translateMessage(status.reason)}.
        </p>
      )}
      {start.error && (
        <p role="alert" className="text-destructive text-sm">
          {start.error.message}
        </p>
      )}
      {status.canUpdate && !upToDate && (
        <DialogFooter>
          <Button onClick={() => start.mutate()} disabled={start.isPending}>
            {start.isPending ? <Loader2 className="animate-spin" /> : <ArrowUpCircle />}
            Mettre à jour la base
          </Button>
        </DialogFooter>
      )}
    </DialogContent>
  )
}

function Outcome({ run }: { run: DatabaseUpdateRun }) {
  if (run.phase === 'done') {
    return (
      <Alert>
        <Check className="text-success" />
        <AlertDescription>
          {run.from === run.to
            ? `Image de PostgreSQL ${run.to} mise à jour le ${formatDateTime(run.finishedAt!)}.`
            : `PostgreSQL mis à jour de ${run.from} vers ${run.to} le ${formatDateTime(run.finishedAt!)}.`}
        </AlertDescription>
      </Alert>
    )
  }
  return (
    <Alert variant="destructive">
      <AlertTriangle />
      <AlertDescription>
        La dernière mise à jour de la base a échoué. {translateMessage(run.message)}
        {run.backup && <> Sauvegarde faite avant : {run.backup}.</>}
      </AlertDescription>
    </Alert>
  )
}

function Progress({ run }: { run: DatabaseUpdateRun }) {
  const unreachable = useDatabaseUpdate().isError
  const index = unreachable || run.phase === 'restarting' ? 2 : run.phase === 'backup' ? 0 : 1
  return (
    <DialogContent className="sm:max-w-md" showCloseButton={false}>
      <DialogHeader>
        <DialogTitle>Mise à jour de la base de Vercio…</DialogTitle>
        <DialogDescription>
          Vercio ne répond plus pendant le redémarrage : cette fenêtre se met à jour toute seule.
        </DialogDescription>
      </DialogHeader>
      <UpdateSteps labels={STEPS} index={index} />
    </DialogContent>
  )
}
