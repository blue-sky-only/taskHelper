import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

interface DateTimePickerProps {
  name: string
  label: string
  value?: string
  defaultValue?: string
  onChange?: (value: string) => void
  required?: boolean
}

function localValue(date: Date): string {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 16)
}

function parts(value: string): { year: number; month: number; day: number; hour: number; minute: number } {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value)
  if (match) {
    return {
      year: Number(match[1]),
      month: Number(match[2]) - 1,
      day: Number(match[3]),
      hour: Number(match[4]),
      minute: Number(match[5])
    }
  }
  const now = new Date()
  return {
    year: now.getFullYear(), month: now.getMonth(), day: now.getDate(),
    hour: now.getHours(), minute: now.getMinutes()
  }
}

function valueFrom(partsValue: ReturnType<typeof parts>): string {
  return `${partsValue.year}-${String(partsValue.month + 1).padStart(2, '0')}-${String(partsValue.day).padStart(2, '0')}T${String(partsValue.hour).padStart(2, '0')}:${String(partsValue.minute).padStart(2, '0')}`
}

const TIME_WHEEL_ROW_HEIGHT = 28
const TIME_WHEEL_SCROLL_THRESHOLD = 36
const TIME_WHEEL_STEP_INTERVAL = 120
const TIME_WHEEL_IDLE_RESET = 180

interface TimeWheelProps {
  label: string
  value: number
  maximum: number
  onChange: (value: number) => void
}

function TimeWheel({ label, value, maximum, onChange }: TimeWheelProps): React.JSX.Element {
  const wheelRef = useRef<HTMLDivElement>(null)
  const scrollRemainderRef = useRef(0)
  const scrollDirectionRef = useRef(0)
  const lastScrollStepAtRef = useRef<number | null>(null)
  const idleResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const formattedValue = String(value).padStart(2, '0')

  useEffect(() => {
    if (wheelRef.current) wheelRef.current.scrollTop = value * TIME_WHEEL_ROW_HEIGHT
  }, [value])

  useEffect(() => () => {
    if (idleResetTimerRef.current) clearTimeout(idleResetTimerRef.current)
  }, [])

  function move(amount: number): void {
    onChange(Math.max(0, Math.min(maximum, value + amount)))
  }

  return (
    <div
      ref={wheelRef}
      className="date-time-wheel"
      role="spinbutton"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={maximum}
      aria-valuenow={value}
      aria-valuetext={formattedValue}
      tabIndex={0}
      onKeyDown={(event) => {
        if (event.key === 'ArrowUp' || event.key === 'ArrowDown') {
          event.preventDefault()
          move(event.key === 'ArrowUp' ? -1 : 1)
        }
      }}
      onWheel={(event) => {
        event.preventDefault()
        if (event.deltaY === 0) return

        const direction = Math.sign(event.deltaY)
        const delta = Math.abs(event.deltaY) * (
          event.deltaMode === WheelEvent.DOM_DELTA_LINE
            ? TIME_WHEEL_ROW_HEIGHT
            : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
              ? (wheelRef.current?.clientHeight || TIME_WHEEL_ROW_HEIGHT * 5)
              : 1
        )

        if (idleResetTimerRef.current) clearTimeout(idleResetTimerRef.current)
        idleResetTimerRef.current = setTimeout(() => {
          scrollRemainderRef.current = 0
          scrollDirectionRef.current = 0
          idleResetTimerRef.current = null
        }, TIME_WHEEL_IDLE_RESET)

        if (scrollDirectionRef.current !== 0 && scrollDirectionRef.current !== direction) {
          scrollRemainderRef.current = 0
        }
        scrollDirectionRef.current = direction

        const isDiscreteScroll = event.deltaMode !== WheelEvent.DOM_DELTA_PIXEL || delta >= TIME_WHEEL_SCROLL_THRESHOLD
        if (isDiscreteScroll) {
          scrollRemainderRef.current = 0
          const now = Date.now()
          if (lastScrollStepAtRef.current !== null && now - lastScrollStepAtRef.current < TIME_WHEEL_STEP_INTERVAL) return
          lastScrollStepAtRef.current = now
          move(direction)
          return
        }

        scrollRemainderRef.current += delta
        if (scrollRemainderRef.current < TIME_WHEEL_SCROLL_THRESHOLD) return

        const now = Date.now()
        if (lastScrollStepAtRef.current !== null && now - lastScrollStepAtRef.current < TIME_WHEEL_STEP_INTERVAL) return
        scrollRemainderRef.current = 0
        lastScrollStepAtRef.current = now
        move(direction)
      }}
      onScroll={(event) => {
        const centeredValue = Math.round(event.currentTarget.scrollTop / TIME_WHEEL_ROW_HEIGHT)
        if (centeredValue !== value) onChange(Math.max(0, Math.min(maximum, centeredValue)))
      }}
    >
      <div className="date-time-wheel-options" aria-hidden="true">
        {Array.from({ length: maximum + 1 }, (_, option) => (
          <div
            key={option}
            className={`date-time-wheel-option${option === value ? ' is-selected' : ''}`}
          >
            {String(option).padStart(2, '0')}
          </div>
        ))}
      </div>
    </div>
  )
}

export default function DateTimePicker({
  name,
  label,
  value: controlledValue,
  defaultValue = '',
  onChange,
  required = false
}: DateTimePickerProps): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [popoverPosition, setPopoverPosition] = useState<React.CSSProperties | null>(null)
  const triggerRef = useRef<HTMLInputElement>(null)
  const popoverRef = useRef<HTMLElement>(null)
  const [committedValue, setCommittedValue] = useState(controlledValue ?? defaultValue)
  const value = controlledValue ?? committedValue
  const [draft, setDraft] = useState(value || localValue(new Date()))
  const draftParts = parts(draft)
  const [visibleMonth, setVisibleMonth] = useState(() => {
    const initialParts = parts(value || localValue(new Date()))
    return new Date(initialParts.year, initialParts.month, 1)
  })
  const visibleYear = visibleMonth.getFullYear()
  const visibleMonthIndex = visibleMonth.getMonth()
  const monthLabel = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long' }).format(visibleMonth)
  const firstDay = new Date(visibleYear, visibleMonthIndex, 1).getDay()
  const daysInMonth = new Date(visibleYear, visibleMonthIndex + 1, 0).getDate()
  const calendarDays = Array.from({ length: 42 }, (_, index) => {
    const day = index - firstDay + 1
    return day < 1 || day > daysInMonth ? null : day
  })
  const activeDate = valueFrom(draftParts).slice(0, 10)

  function openPicker(): void {
    if (open) return
    const nextDraft = value || localValue(new Date())
    const nextParts = parts(nextDraft)
    setDraft(nextDraft)
    setVisibleMonth(new Date(nextParts.year, nextParts.month, 1))
    setOpen(true)
  }

  useLayoutEffect(() => {
    if (!open) return

    function positionPopover(): void {
      const trigger = triggerRef.current
      const popover = popoverRef.current
      if (!trigger || !popover) return

      const bounds = trigger.getBoundingClientRect()
      const viewportPadding = 12
      const panelWidth = Math.min(452, window.innerWidth - viewportPadding * 2)
      const panelHeight = Math.min(popover.offsetHeight || 400, window.innerHeight - viewportPadding * 2)
      const left = Math.max(
        viewportPadding,
        Math.min(bounds.left, window.innerWidth - panelWidth - viewportPadding)
      )
      const below = bounds.bottom + 8
      const top = below + panelHeight <= window.innerHeight - viewportPadding
        ? below
        : Math.max(viewportPadding, bounds.top - panelHeight - 8)

      setPopoverPosition({ position: 'fixed', left, top })
    }

    positionPopover()
    window.addEventListener('resize', positionPopover)
    window.addEventListener('scroll', positionPopover, true)
    return () => {
      window.removeEventListener('resize', positionPopover)
      window.removeEventListener('scroll', positionPopover, true)
    }
  }, [open])

  function moveMonth(amount: number): void {
    setVisibleMonth(new Date(visibleYear, visibleMonthIndex + amount, 1))
  }

  function chooseDay(day: number): void {
    setDraft(valueFrom({ ...draftParts, year: visibleYear, month: visibleMonthIndex, day }))
  }

  return (
    <div className="date-time-picker">
      <input
        name={name}
        ref={triggerRef}
        className="date-time-trigger"
        type="text"
        aria-label={label}
        value={value}
        placeholder="选择日期和时间（如 2026-11-12T17:17）"
        pattern="\d{4}-\d{2}-\d{2}T\d{2}:\d{2}"
        required={required}
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={openPicker}
        onChange={(event) => {
          setCommittedValue(event.target.value)
          setOpen(false)
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter' || event.key === ' ') {
            event.preventDefault()
            openPicker()
          }
        }}
      />
      {open && createPortal(
        <section
          ref={popoverRef}
          className="date-time-popover"
          role="region"
          aria-label={`选择${label}`}
          style={{ ...popoverPosition, visibility: popoverPosition ? 'visible' : 'hidden' }}
        >
          <div className="date-time-calendar">
            <header className="date-time-month">
              <button type="button" aria-label="上个月" onClick={() => moveMonth(-1)}>‹</button>
              <strong>{monthLabel}</strong>
              <button type="button" aria-label="下个月" onClick={() => moveMonth(1)}>›</button>
            </header>
            <div className="date-time-weekdays" aria-hidden="true">
              {['日', '一', '二', '三', '四', '五', '六'].map((day) => <span key={day}>{day}</span>)}
            </div>
            <div className="date-time-days">
              {calendarDays.map((day, index) => {
                if (day === null) return <span className="date-time-day-empty" key={`empty-${index}`} />
                const dayValue = `${visibleYear}-${String(visibleMonthIndex + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
                const dateLabel = `${visibleYear}年${visibleMonthIndex + 1}月${day}日`
                return (
                  <button
                    key={dayValue}
                    type="button"
                    aria-label={dateLabel}
                    aria-pressed={activeDate === dayValue}
                    className={activeDate === dayValue ? 'is-selected' : undefined}
                    onClick={() => chooseDay(day)}
                  >
                    {day}
                  </button>
                )
              })}
            </div>
            <div className="date-time-quick-actions">
              <button type="button" onClick={() => setDraft('')}>清除</button>
              <button
                type="button"
                onClick={() => {
                  const today = localValue(new Date())
                  const todayParts = parts(today)
                  setDraft(today)
                  setVisibleMonth(new Date(todayParts.year, todayParts.month, 1))
                }}
              >
                今天
              </button>
            </div>
          </div>
          <div className="date-time-controls">
            <div className="date-time-wheel-group">
              <span className="date-time-wheel-label">小时</span>
              <TimeWheel
                label="小时"
                value={draftParts.hour}
                maximum={23}
                onChange={(hour) => setDraft(valueFrom({ ...draftParts, hour }))}
              />
            </div>
            <span className="date-time-time-separator" aria-hidden="true">:</span>
            <div className="date-time-wheel-group">
              <span className="date-time-wheel-label">分钟</span>
              <TimeWheel
                label="分钟"
                value={draftParts.minute}
                maximum={59}
                onChange={(minute) => setDraft(valueFrom({ ...draftParts, minute }))}
              />
            </div>
          </div>
          <footer className="date-time-actions">
            <button type="button" className="quiet-button" onClick={() => setOpen(false)}>取消</button>
            <button
              type="button"
              className="primary-button"
              onClick={() => {
                onChange?.(draft)
                setCommittedValue(draft)
                setOpen(false)
              }}
            >
              确定
            </button>
          </footer>
        </section>,
        document.body
      )}
    </div>
  )
}
