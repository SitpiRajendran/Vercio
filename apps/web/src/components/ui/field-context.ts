import { createContext, useContext } from 'react'

export const FieldContext = createContext<{ messageId?: string; invalid?: boolean }>({})

export function useFieldProps() {
  const { messageId, invalid } = useContext(FieldContext)
  return {
    ...(messageId ? { 'aria-describedby': messageId } : {}),
    ...(invalid ? { 'aria-invalid': true } : {}),
  }
}
