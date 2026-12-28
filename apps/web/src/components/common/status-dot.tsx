import { CircleX, LoaderCircle, TriangleAlert } from 'lucide-react'
import type { Tone } from '@/lib/overview'
import { cn } from '@/lib/utils'

export const TONE_LABELS: Record<Tone, string> = {
  ok: 'Tout fonctionne',
  warning: 'À surveiller',
  error: 'En erreur',
  stopped: 'Arrêté',
  busy: 'Déploiement en cours',
}

export function StatusDot({
  tone,
  labelled = false,
  className,
}: {
  tone: Tone
  labelled?: boolean
  className?: string
}) {
  const a11y = labelled
    ? { role: 'img', 'aria-label': TONE_LABELS[tone] }
    : { 'aria-hidden': true as const }
  const box = cn('flex size-3.5 shrink-0 items-center justify-center', className)
  switch (tone) {
    case 'error':
      return (
        <span {...a11y} className={cn(box, 'text-destructive')}>
          <CircleX className="size-3.5" strokeWidth={2.5} />
        </span>
      )
    case 'warning':
      return (
        <span {...a11y} className={cn(box, 'text-warning')}>
          <TriangleAlert className="size-3.5" strokeWidth={2.5} />
        </span>
      )
    case 'busy':
      return (
        <span {...a11y} className={cn(box, 'text-chart')}>
          <LoaderCircle className="size-3.5 animate-spin" strokeWidth={2.5} />
        </span>
      )
    case 'stopped':
      return (
        <span {...a11y} className={box}>
          <span className="border-muted-foreground size-2.5 rounded-full border-2" />
        </span>
      )
    case 'ok':
      return (
        <span {...a11y} className={box}>
          <span className="bg-success-mark size-2.5 rounded-full" />
        </span>
      )
  }
}
