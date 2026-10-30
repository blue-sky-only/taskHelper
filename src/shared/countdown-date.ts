export type CountdownDateState = {
  kind: 'upcoming' | 'today' | 'elapsed'
  days: number
  nextDate: string
}

const DAY_MS = 24 * 60 * 60 * 1000

function parseCalendarDate(value: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null
  const [year, month, day] = value.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day
    ? date
    : null
}

function formatCalendarDate(value: Date): string {
  return `${value.getUTCFullYear().toString().padStart(4, '0')}-${(value.getUTCMonth() + 1)
    .toString()
    .padStart(2, '0')}-${value.getUTCDate().toString().padStart(2, '0')}`
}

function yearlyDate(target: Date, year: number): Date {
  const month = target.getUTCMonth()
  const day = target.getUTCDate()
  if (month === 1 && day === 29 && new Date(Date.UTC(year, 1, 29)).getUTCDate() !== 29) {
    return new Date(Date.UTC(year, 1, 28))
  }
  return new Date(Date.UTC(year, month, day))
}

export function getCountdownDateState(
  targetDate: string,
  yearly: boolean,
  today: string
): CountdownDateState {
  const target = parseCalendarDate(targetDate)
  const current = parseCalendarDate(today)
  if (!target || !current) throw new Error('日期必须使用有效的 YYYY-MM-DD 格式。')

  const actualTarget = yearly ? yearlyDate(target, current.getUTCFullYear()) : target
  const nextTarget = yearly && actualTarget.getTime() < current.getTime()
    ? yearlyDate(target, current.getUTCFullYear() + 1)
    : actualTarget
  const difference = Math.round((nextTarget.getTime() - current.getTime()) / DAY_MS)

  if (yearly) {
    return { kind: difference === 0 ? 'today' : 'upcoming', days: difference, nextDate: formatCalendarDate(nextTarget) }
  }
  return {
    kind: difference > 0 ? 'upcoming' : difference === 0 ? 'today' : 'elapsed',
    days: Math.abs(difference),
    nextDate: targetDate
  }
}
