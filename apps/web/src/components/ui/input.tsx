import * as React from 'react'
import { cn } from '@/lib/utils'
import { useFieldProps } from './field-context'

function Input({ className, type, ...props }: React.ComponentProps<'input'>) {
  const field = useFieldProps()
  return (
    <input
      {...field}
      type={type}
      data-slot="input"
      className={cn(
        'h-10 w-full min-w-0 rounded-full border border-input bg-background px-4 py-1 text-base transition-[color,box-shadow] file:inline-flex file:h-7 file:border-0 file:bg-transparent file:text-sm file:font-medium file:text-foreground placeholder:text-muted-foreground disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm',

        'aria-invalid:border-destructive aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40',
        className,
      )}
      {...props}
    />
  )
}

export { Input }
