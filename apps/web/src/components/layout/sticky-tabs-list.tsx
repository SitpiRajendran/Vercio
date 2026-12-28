import { useLayoutEffect, useRef, type ComponentProps } from 'react'
import { TabsList } from '@/components/ui/tabs'
import { cn } from '@/lib/utils'

/** Hauteur de la barre d'onglets collée : les menus collants en dessous s'y calent. */
const HEIGHT_VAR = '--sticky-tabs-height'

/**
 * Onglets d'une page (sous-menu), toujours visibles en haut de la zone qui défile. À placer
 * dans le conteneur `p-4 md:px-10 md:py-6` de la page : la barre s'étend sur toute sa largeur.
 */
export function StickyTabsList({ className, ...props }: ComponentProps<typeof TabsList>) {
  const ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const element = ref.current
    if (!element) return
    const root = document.documentElement
    const update = () => root.style.setProperty(HEIGHT_VAR, `${element.offsetHeight}px`)
    update()
    const observer = new ResizeObserver(update)
    observer.observe(element)
    const list = element.firstElementChild
    const centerActive = () => {
      const active = element.querySelector<HTMLElement>('[data-state=active]')
      if (active) {
        element.scrollLeft = active.offsetLeft - (element.clientWidth - active.offsetWidth) / 2
      }
    }
    const listObserver = new ResizeObserver(centerActive)
    if (list) listObserver.observe(list)
    return () => {
      observer.disconnect()
      listObserver.disconnect()
      root.style.removeProperty(HEIGHT_VAR)
    }
  }, [])
  return (
    <div
      ref={ref}
      className="bg-background sticky top-0 z-20 -mx-4 -mt-4 overflow-x-auto border-b px-4 py-2.5 md:-mx-10 md:-mt-6 md:overflow-visible md:px-10"
    >
      <TabsList
        className={cn('w-max justify-start md:w-auto md:flex-wrap', className)}
        {...props}
      />
    </div>
  )
}
