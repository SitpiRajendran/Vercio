import * as React from 'react'
import { cn } from '@/lib/utils'
import { useFieldProps } from './field-context'

function Textarea({ className, ...props }: React.ComponentProps<'textarea'>) {
  const field = useFieldProps()
  return (
    <textarea
      {...field}
      data-slot="textarea"
      className={cn(
        'flex field-sizing-content min-h-16 w-full rounded-lg border border-input bg-background px-4 py-2 text-base transition-[color,box-shadow] placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-destructive/20 md:text-sm dark:aria-invalid:ring-destructive/40',
        className,
      )}
      {...props}
    />
  )
}

export { Textarea }
