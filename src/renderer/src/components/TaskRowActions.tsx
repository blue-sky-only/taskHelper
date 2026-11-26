import { useId, useLayoutEffect, useRef, useState, type DragEvent, type KeyboardEvent } from 'react'
import { createPortal } from 'react-dom'
import { Icon, type IconName } from './Icon'

interface TaskAction {
  label: string
  icon: IconName
  onSelect: () => void
  disabled?: boolean
  danger?: boolean
}

interface TaskRowActionsProps {
  typeLabel: string
  title: string
  onDragStart: (event: DragEvent<HTMLButtonElement>) => void
  onMove: (direction: -1 | 1) => void
  canMoveUp: boolean
  canMoveDown: boolean
  actions: TaskAction[]
}

export default function TaskRowActions({
  typeLabel,
  title,
  onDragStart,
  onMove,
  canMoveUp,
  canMoveDown,
  actions
}: TaskRowActionsProps): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const menuId = useId()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const menuActions: TaskAction[] = [
    { label: '上移', icon: 'up', disabled: !canMoveUp, onSelect: () => onMove(-1) },
    { label: '下移', icon: 'down', disabled: !canMoveDown, onSelect: () => onMove(1) },
    ...actions
  ]

  useLayoutEffect(() => {
    const menu = menuRef.current
    const trigger = triggerRef.current
    if (!open || !menu || !trigger) return

    const anchor = trigger.getBoundingClientRect()
    const gap = 4
    const margin = 8
    const openBelow = anchor.bottom + gap + menu.offsetHeight <= window.innerHeight - margin
    const top = openBelow ? anchor.bottom + gap : anchor.top - gap - menu.offsetHeight
    const right = Math.min(anchor.right, window.innerWidth - margin)
    menu.style.top = `${Math.max(margin, top)}px`
    menu.style.left = `${Math.max(margin, right - menu.offsetWidth)}px`
    menu.querySelector<HTMLButtonElement>('button:not(:disabled)')?.focus({ preventScroll: true })

    const dismissOutside = (event: PointerEvent): void => {
      const target = event.target as Node
      if (!trigger.contains(target) && !menu.contains(target)) setOpen(false)
    }
    const dismissOnViewportChange = (event: Event): void => {
      if (event.target === menu) return
      trigger.focus({ preventScroll: true })
      setOpen(false)
    }
    document.addEventListener('pointerdown', dismissOutside)
    window.addEventListener('scroll', dismissOnViewportChange, true)
    window.addEventListener('resize', dismissOnViewportChange)
    return () => {
      document.removeEventListener('pointerdown', dismissOutside)
      window.removeEventListener('scroll', dismissOnViewportChange, true)
      window.removeEventListener('resize', dismissOnViewportChange)
    }
  }, [open])

  function closeMenu(): void {
    triggerRef.current?.focus({ preventScroll: true })
    setOpen(false)
  }

  function handleMenuKeyDown(event: KeyboardEvent<HTMLDivElement>): void {
    if (event.key === 'Escape' || event.key === 'Tab') {
      if (event.key === 'Escape') {
        event.preventDefault()
        event.stopPropagation()
      }
      closeMenu()
      return
    }

    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return
    event.preventDefault()
    const buttons = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')
    )
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement)
    const last = buttons.length - 1
    let next = 0
    if (event.key === 'End') next = last
    if (event.key === 'ArrowDown') next = current === last ? 0 : current + 1
    if (event.key === 'ArrowUp') next = current <= 0 ? last : current - 1
    buttons[next]?.focus()
  }

  return (
    <div className="item-actions">
      <button
        type="button"
        className="order-drag-handle"
        draggable
        aria-label={`拖动${typeLabel}：${title}`}
        onDragStart={onDragStart}
      >
        <Icon name="grip" />
      </button>
      <button
        type="button"
        ref={triggerRef}
        className="order-button task-menu-trigger"
        aria-label={`更多${typeLabel}操作：${title}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => setOpen(!open)}
      >
        <Icon name="moreVertical" />
      </button>
      {open &&
        createPortal(
          <div
            id={menuId}
            ref={menuRef}
            role="menu"
            aria-label={`${typeLabel}操作：${title}`}
            className="task-actions-menu"
            onKeyDown={handleMenuKeyDown}
          >
            {menuActions.map(({ label, icon, onSelect, disabled, danger }) => (
              <button
                type="button"
                key={label}
                role="menuitem"
                tabIndex={-1}
                disabled={disabled}
                className={danger ? 'danger-text' : undefined}
                onClick={() => {
                  closeMenu()
                  onSelect()
                }}
              >
                <Icon name={icon} />
                {label}
              </button>
            ))}
          </div>,
          document.body
        )}
    </div>
  )
}
