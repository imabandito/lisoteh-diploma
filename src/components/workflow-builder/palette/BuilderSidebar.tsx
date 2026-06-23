import type { DragEvent } from 'react'

import { cn } from '@/lib/utils'
import { KIND_STYLES } from '../kindStyles'
import {
  PALETTE_ITEMS,
  PALETTE_MIME_TYPE,
  type PaletteItem,
} from './paletteItems'

function handleDragStart(
  event: DragEvent<HTMLDivElement>,
  item: PaletteItem,
) {
  event.dataTransfer.setData(PALETTE_MIME_TYPE, JSON.stringify(item))
  event.dataTransfer.effectAllowed = 'move'
}

export function BuilderSidebar() {
  return (
    <aside className="flex w-64 shrink-0 flex-col gap-4 border-r bg-card/30 p-4">
      <header>
        <h2 className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground">
          Node palette
        </h2>
        <p className="mt-1 text-xs text-muted-foreground">
          Drag any block onto the canvas.
        </p>
      </header>

      <ul className="flex flex-col gap-2">
        {PALETTE_ITEMS.map((item) => {
          const style = KIND_STYLES[item.id]
          const Icon = style.Icon
          return (
            <li key={item.id}>
              <div
                role="button"
                tabIndex={0}
                draggable
                onDragStart={(e) => handleDragStart(e, item)}
                className="group flex cursor-grab items-start gap-3 rounded-lg border border-border/60 bg-background p-3 text-sm shadow-sm transition hover:border-foreground/20 hover:shadow-md active:cursor-grabbing"
              >
                <div
                  className={cn(
                    'grid size-9 shrink-0 place-items-center rounded-lg',
                    style.iconClass,
                  )}
                >
                  <Icon className="size-4" />
                </div>
                <div className="flex min-w-0 flex-col leading-snug">
                  <span className="truncate font-medium">{item.label}</span>
                  <span className="truncate text-xs text-muted-foreground">
                    {item.description}
                  </span>
                </div>
              </div>
            </li>
          )
        })}
      </ul>
    </aside>
  )
}
