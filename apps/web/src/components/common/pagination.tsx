import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Button } from '@/components/ui/button'

export function Pagination({
  page,
  pageSize,
  total,
  onChange,
}: {
  page: number
  pageSize: number
  total: number
  onChange: (page: number) => void
}) {
  if (total <= pageSize) return null
  const first = page * pageSize
  const last = Math.min(first + pageSize, total)
  return (
    <nav aria-label="Pagination" className="flex items-center justify-end gap-2 text-sm">
      <span aria-live="polite" className="text-muted-foreground tabular-nums">
        {`${first + 1} à ${last} sur ${total}`}
      </span>
      <Button
        size="icon"
        variant="ghost"
        aria-label="Page précédente"
        disabled={page === 0}
        onClick={() => onChange(page - 1)}
      >
        <ChevronLeft />
      </Button>
      <Button
        size="icon"
        variant="ghost"
        aria-label="Page suivante"
        disabled={last === total}
        onClick={() => onChange(page + 1)}
      >
        <ChevronRight />
      </Button>
    </nav>
  )
}
