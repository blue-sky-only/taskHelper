import { useState } from 'react'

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

export default function DateTimePicker({
  name,
  label,
  value: controlledValue,
  defaultValue = '',
  onChange,
  required = false
}: DateTimePickerProps): React.JSX.Element {
  const [open, setOpen] = useState(false)
  const [committedValue, setCommittedValue] = useState(controlledValue ?? defaultValue)
  const value = controlledValue ?? committedValue
  const [draft, setDraft] = useState(value || localValue(new Date()))
  const draftParts = parts(draft)
  const visibleMonth = new Date(draftParts.year, draftParts.month, 1)
  const monthLabel = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long' }).format(visibleMonth)
  const firstDay = new Date(draftParts.year, draftParts.month, 1).getDay()
  const daysInMonth = new Date(draftParts.year, draftParts.month + 1, 0).getDate()
  const calendarDays = Array.from({ length: 42 }, (_, index) => {
    const day = index - firstDay + 1
    return day < 1 || day > daysInMonth ? null : day
  })
  const activeDate = valueFrom(draftParts).slice(0, 10)

  function openPicker(): void {
    setDraft(value || localValue(new Date()))
    setOpen(true)
  }

  function moveMonth(amount: number): void {
    const nextMonth = new Date(draftParts.year, draftParts.month + amount, 1)
    const nextDay = Math.min(draftParts.day, new Date(nextMonth.getFullYear(), nextMonth.getMonth() + 1, 0).getDate())
    setDraft(valueFrom({ ...draftParts, year: nextMonth.getFullYear(), month: nextMonth.getMonth(), day: nextDay }))
  }

  function chooseDay(day: number): void {
    setDraft(valueFrom({ ...draftParts, day }))
  }

  return (
    <div className="date-time-picker">
      <input
        name={name}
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
      {open && (
        <section className="date-time-popover" role="region" aria-label={`选择${label}`}>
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
                const dayValue = `${draftParts.year}-${String(draftParts.month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
                const dateLabel = `${draftParts.year}年${draftParts.month + 1}月${day}日`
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
              <button type="button" onClick={() => setDraft(localValue(new Date()))}>今天</button>
            </div>
          </div>
          <div className="date-time-controls">
            <div className="date-time-time-field">
              <select
                aria-label="小时"
                value={String(draftParts.hour).padStart(2, '0')}
                onChange={(event) => setDraft(valueFrom({ ...draftParts, hour: Number(event.target.value) }))}
              >
                {Array.from({ length: 24 }, (_, hour) => <option key={hour} value={String(hour).padStart(2, '0')}>{String(hour).padStart(2, '0')}</option>)}
              </select>
            </div>
            <span aria-hidden="true">:</span>
            <div className="date-time-time-field">
              <select
                aria-label="分钟"
                value={String(draftParts.minute).padStart(2, '0')}
                onChange={(event) => setDraft(valueFrom({ ...draftParts, minute: Number(event.target.value) }))}
              >
                {Array.from({ length: 60 }, (_, minute) => <option key={minute} value={String(minute).padStart(2, '0')}>{String(minute).padStart(2, '0')}</option>)}
              </select>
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
        </section>
      )}
    </div>
  )
}
