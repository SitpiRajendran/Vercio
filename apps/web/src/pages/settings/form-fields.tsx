import type { ReactNode } from 'react'
import { FieldContext } from '@/components/ui/field-context'
import { Label } from '@/components/ui/label'

export function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string
  label: string
  hint?: ReactNode
  error?: string | null
  children: ReactNode
}) {
  const messageId = `${id}-message`
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <FieldContext
        value={{ messageId: error || hint ? messageId : undefined, invalid: Boolean(error) }}
      >
        {children}
      </FieldContext>
      {error ? (
        <p id={messageId} role="alert" className="text-destructive text-xs">
          {error}
        </p>
      ) : (
        hint && (
          <p id={messageId} className="text-muted-foreground text-xs">
            {hint}
          </p>
        )
      )}
    </div>
  )
}
