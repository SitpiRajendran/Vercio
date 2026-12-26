import { useMutation, useQueryClient } from '@tanstack/react-query'
import { BellOff, ChevronDown } from 'lucide-react'
import { toast } from 'sonner'
import { IMAGE_SNOOZE_DURATIONS, type ImageSnoozeDuration, type ImageUpdate } from '@vercio/shared'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { api } from '@/lib/api'
import { formatDate } from '@/lib/format'
import { cn } from '@/lib/utils'

/** Sourdine des versions plus récentes d'une image (1 semaine à 1 an), ou sa levée. */
export function useImageSnooze() {
  const client = useQueryClient()
  return useMutation({
    mutationFn: ({ item, duration }: { item: ImageUpdate; duration: ImageSnoozeDuration | null }) =>
      api.system.snoozeImage({
        environmentId: item.environmentId,
        image: item.image,
        duration,
      }),
    onSuccess: (updated, { duration }) => {
      void client.invalidateQueries({ queryKey: ['update-check', updated.environmentId] })
      void client.invalidateQueries({ queryKey: ['system', 'image-updates'] })
      toast.success(
        duration
          ? `${updated.image} : versions récentes en sourdine jusqu’au ${formatDate(updated.newerSnoozedUntil!)}`
          : `${updated.image} : versions récentes de nouveau signalées`,
      )
    },
    onError: (error) => toast.error(error.message),
  })
}

/**
 * Texte « postgres:16 → 18 disponible », qui ouvre le menu de mise en sourdine. Une image en
 * sourdine propose de réactiver l'information.
 */
export function ImageSnoozeMenu({
  item,
  children,
  className,
}: {
  item: ImageUpdate
  children: React.ReactNode
  className?: string
}) {
  const snooze = useImageSnooze()
  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        className={cn(
          'hover:text-foreground inline-flex min-h-6 items-center gap-0.5 text-left rounded-sm underline-offset-4 hover:underline disabled:opacity-50',
          className,
        )}
        disabled={snooze.isPending}
        title="Version plus récente : changez le tag dans le fichier Compose (pour une base de données, lisez d’abord sa procédure de migration)"
      >
        {children}
        <ChevronDown className="size-3" aria-hidden />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        {item.newerSnoozedUntil ? (
          <>
            <DropdownMenuLabel className="text-muted-foreground text-xs font-normal">
              En sourdine jusqu’au {formatDate(item.newerSnoozedUntil)}
            </DropdownMenuLabel>
            <DropdownMenuItem onSelect={() => snooze.mutate({ item, duration: null })}>
              Signaler de nouveau
            </DropdownMenuItem>
          </>
        ) : (
          <>
            <DropdownMenuLabel className="flex items-center gap-1.5 text-xs">
              <BellOff className="size-3.5" />
              Mettre en sourdine
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            {(Object.keys(IMAGE_SNOOZE_DURATIONS) as ImageSnoozeDuration[]).map((duration) => (
              <DropdownMenuItem key={duration} onSelect={() => snooze.mutate({ item, duration })}>
                {IMAGE_SNOOZE_DURATIONS[duration].label}
              </DropdownMenuItem>
            ))}
          </>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function newerLabel(item: ImageUpdate): string {
  return [item.newer.minor, item.newer.major].filter(Boolean).join(' ou ')
}
