import { useState, type DragEvent } from 'react'

export const REORDER_DRAG_TYPE = 'application/x-taskhelper-order'

type TaskRowKind = 'item' | 'attachment-task'
type DropEdge = 'before' | 'after'

interface TaskRow {
  id: string
  groupId: string
  completedAt: string | null
}

interface DragState {
  kind: TaskRowKind
  source: TaskRow
  target: { id: string; edge: DropEdge } | null
}

function dropEdge(event: DragEvent<HTMLLIElement>): DropEdge {
  const { top, height } = event.currentTarget.getBoundingClientRect()
  return event.clientY < top + height / 2 ? 'before' : 'after'
}

export default function useTaskRowDrag(): {
  dragging: boolean
  start: (kind: TaskRowKind, source: TaskRow) => void
  rowProps: <T extends TaskRow>(
    kind: TaskRowKind,
    row: T,
    rows: T[],
    saveOrder: (next: T[]) => Promise<void>
  ) => {
    'data-task-drag-source': true | undefined
    'data-task-drop-edge': DropEdge | undefined
    onDragOver: (event: DragEvent<HTMLLIElement>) => void
    onDragLeave: (event: DragEvent<HTMLLIElement>) => void
    onDrop: (event: DragEvent<HTMLLIElement>) => void
    onDragEnd: () => void
  }
} {
  const [drag, setDrag] = useState<DragState | null>(null)

  function clearTarget(targetId?: string): void {
    setDrag((current) =>
      current?.target && (targetId === undefined || current.target.id === targetId)
        ? { ...current, target: null }
        : current
    )
  }

  return {
    dragging: drag !== null,
    start: (kind, source) => setDrag({ kind, source, target: null }),
    rowProps: (kind, row, rows, saveOrder) => {
      const sameList = drag?.kind === kind && drag.source.groupId === row.groupId
      const isSource = sameList && drag.source.id === row.id
      const canDrop =
        sameList && !isSource && Boolean(drag.source.completedAt) === Boolean(row.completedAt)

      return {
        'data-task-drag-source': isSource ? true : undefined,
        'data-task-drop-edge':
          sameList && drag.target?.id === row.id ? drag.target.edge : undefined,
        onDragOver: (event) => {
          if (!drag || !event.dataTransfer.types.includes(REORDER_DRAG_TYPE)) return
          if (!canDrop) {
            clearTarget()
            return
          }

          event.preventDefault()
          event.dataTransfer.dropEffect = 'move'
          const edge = dropEdge(event)
          setDrag((current) =>
            !current || (current.target?.id === row.id && current.target.edge === edge)
              ? current
              : { ...current, target: { id: row.id, edge } }
          )
        },
        onDragLeave: (event) => {
          if (
            event.relatedTarget instanceof Node &&
            event.currentTarget.contains(event.relatedTarget)
          )
            return
          if (sameList) clearTarget(row.id)
        },
        onDrop: (event) => {
          if (
            !canDrop ||
            event.dataTransfer.getData(REORDER_DRAG_TYPE) !== kind ||
            event.dataTransfer.getData('text/plain') !== drag.source.id
          )
            return

          event.preventDefault()
          event.stopPropagation()
          setDrag(null)

          const from = rows.findIndex(({ id }) => id === drag.source.id)
          const target = rows.indexOf(row)
          if (from < 0 || Boolean(rows[from].completedAt) !== Boolean(row.completedAt)) return

          // 源行移除后，位于其下方的目标索引会向前移动一位。
          const to = target - Number(from < target) + Number(dropEdge(event) === 'after')
          if (to === from) return
          const next = rows.slice()
          const [moved] = next.splice(from, 1)
          next.splice(to, 0, moved)
          void saveOrder(next)
        },
        onDragEnd: () => setDrag(null)
      }
    }
  }
}
