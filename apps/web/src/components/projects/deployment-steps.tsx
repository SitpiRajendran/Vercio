import type { DeploymentLogLine, DeploymentStatus } from '@vercio/shared'
import { cn } from '@/lib/utils'
import { isFinal } from './deployment-status'

const STEPS = ['Préparation', 'Téléchargement', 'Démarrage et contrôle', 'En ligne']

function currentStep(logs: DeploymentLogLine[]): number {
  if (logs.some((log) => /^▶ (Démarrage|Mise à jour sans coupure)/.test(log.line))) return 2
  if (logs.some((log) => /^▶ Téléchargement/.test(log.line))) return 1
  return 0
}

export function DeploymentSteps({
  logs,
  status,
}: {
  logs: DeploymentLogLine[]
  status: DeploymentStatus
}) {
  const succeeded = status === 'succeeded'
  const failed = isFinal(status) && !succeeded
  const current = succeeded ? STEPS.length : currentStep(logs)
  return (
    <ol className="grid grid-cols-4 gap-1.5 text-xs">
      {STEPS.map((step, index) => {
        const active = index === current
        return (
          <li
            key={step}
            aria-current={active && !failed ? 'step' : undefined}
            className={cn(
              active ? 'font-semibold' : 'text-muted-foreground',
              active && failed && 'text-destructive',
            )}
          >
            <span className="bg-muted mb-2 block h-2.5 overflow-hidden rounded-full">
              {index <= current && (
                <span
                  className={cn(
                    'block h-full rounded-full',
                    active && failed ? 'bg-destructive' : 'bg-lagoon',
                    active && !failed && 'animate-fill',
                  )}
                />
              )}
            </span>
            {step}
            {active && failed && <span className="sr-only"> : échec</span>}
          </li>
        )
      })}
    </ol>
  )
}
