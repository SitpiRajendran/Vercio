import { CircleX } from 'lucide-react'
import { BACKUP_HISTORY_DAYS, type BackupHistory } from '@vercio/shared'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { backupDays, type BackupDay } from '@/lib/dashboard'
import { formatBytes, formatDate, formatRelative } from '@/lib/format'
import { cn } from '@/lib/utils'

const SMALLEST_BAR = 14

function outcome({ succeeded, failed, sizeBytes }: BackupDay): string {
  if (!succeeded && !failed) return 'Aucune sauvegarde'
  if (!failed) return `${formatBytes(sizeBytes)}, tout est sauvegardé`
  const total = succeeded + failed
  return failed > 1
    ? `${failed} sauvegardes sur ${total} ont échoué`
    : `Une sauvegarde sur ${total} a échoué`
}

export function BackupChart({ history }: { history: BackupHistory }) {
  const days = backupDays(history.runs)
  const largest = Math.max(1, ...days.map((day) => day.sizeBytes))
  const last = history.runs.findLast((run) => run.status === 'succeeded')
  const verified = history.lastVerification
  return (
    <section
      aria-labelledby="titre-sauvegardes"
      className="bg-card flex flex-col rounded-3xl p-4 md:p-5"
    >
      <h2 id="titre-sauvegardes" className="text-lg font-semibold">
        {`Sauvegardes, ${BACKUP_HISTORY_DAYS} derniers jours`}
      </h2>
      <ol className="mt-3 flex min-h-32 flex-1 items-stretch gap-1 sm:gap-1.5">
        {days.map((day) => (
          <DayBar key={day.date.toDateString()} day={day} share={day.sizeBytes / largest} />
        ))}
      </ol>
      <p className="text-muted-foreground mt-3 text-xs">
        {last
          ? `Dernière réussie ${formatRelative(last.startedAt)}, ${formatBytes(last.sizeBytes)}.`
          : 'Aucune sauvegarde réussie sur cette période.'}
        {verified?.status === 'succeeded' &&
          ` Restauration vérifiée ${formatRelative(verified.startedAt)}.`}
        {verified?.status === 'failed' &&
          ` Essai de restauration en échec ${formatRelative(verified.startedAt)}.`}
      </p>
    </section>
  )
}

function DayBar({ day, share }: { day: BackupDay; share: number }) {
  const empty = !day.succeeded && !day.failed
  const label = `${formatDate(day.date)} : ${outcome(day)}`
  return (
    <li className="flex max-w-9 min-w-0 flex-1">
      <Tooltip>
        <TooltipTrigger
          aria-label={label}
          className="group flex w-full cursor-default! flex-col items-center justify-end gap-1 rounded-lg"
        >
          {day.failed > 0 && <CircleX className="text-destructive size-3.5 shrink-0" aria-hidden />}
          <span
            className={cn(
              'w-full rounded-full transition-opacity group-hover:opacity-80',
              empty ? 'bg-muted h-1.5' : day.failed > 0 ? 'bg-destructive' : 'bg-chart',
            )}
            style={empty ? undefined : { height: `${Math.max(SMALLEST_BAR, share * 100)}%` }}
          />
        </TooltipTrigger>
        <TooltipContent sideOffset={6}>{label}</TooltipContent>
      </Tooltip>
    </li>
  )
}
