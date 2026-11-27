import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Habit, HabitCheckIn, HabitColor, HabitIcon, HabitInput, HabitStats, HabitTimeSlot, TaskHelperApi } from '../../shared/api'
import { Icon } from './components/Icon'

type Props = { api: TaskHelperApi }
const weekdays = ['日', '一', '二', '三', '四', '五', '六']
const slots: Array<{ value: HabitTimeSlot; label: string }> = [
  { value: 'morning', label: '早晨' }, { value: 'afternoon', label: '下午' },
  { value: 'evening', label: '晚上' }, { value: 'other', label: '其他' }
]
const icons: HabitIcon[] = ['📚', '🏃', '🧘', '💧', '✍️', '🎨', '💪', '🌱', '🎵', '💤', '☀️', '⭐']
const colors: HabitColor[] = ['#368A82', '#C64C4C', '#A85F18', '#5864B3', '#76549A', '#2E7293', '#4E7D4A']

function dayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function shiftDate(date: Date, days: number): Date {
  const next = new Date(date)
  next.setDate(next.getDate() + days)
  return next
}

function weekStart(date: Date): Date {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  start.setDate(start.getDate() - start.getDay())
  return start
}

function weekDates(date: Date): Date[] {
  return Array.from({ length: 7 }, (_, index) => shiftDate(weekStart(date), index))
}

function formatWeek(date: Date): string {
  return new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long' }).format(date)
}

function formatFullDate(date: Date): string {
  return new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' }).format(date)
}

function defaultInput(): HabitInput {
  return { name: '', icon: '📚', color: '#368A82', daysOfWeek: [0, 1, 2, 3, 4, 5, 6], timeSlot: 'evening' }
}

export default function HabitsPage({ api }: Props): React.JSX.Element {
  // 今天需要随日期推进刷新，跨过午夜后今天标记与可打卡状态都要跟着更新。
  const [today, setToday] = useState(() => new Date())
  const previousTodayKey = useRef(dayKey(today))
  const [selectedDate, setSelectedDate] = useState(() => new Date())
  const [habits, setHabits] = useState<Habit[]>([])
  const [checkIns, setCheckIns] = useState<HabitCheckIn[]>([])
  const [selectedHabitId, setSelectedHabitId] = useState<string | null>(null)
  const [stats, setStats] = useState<HabitStats | null>(null)
  const [statsHabitId, setStatsHabitId] = useState<string | null>(null)
  const [includeArchived, setIncludeArchived] = useState(false)
  const [showArchived, setShowArchived] = useState(false)
  const [dialog, setDialog] = useState<'create' | 'edit' | 'delete' | null>(null)
  const [editingHabit, setEditingHabit] = useState<Habit | null>(null)
  const [form, setForm] = useState<HabitInput>(defaultInput)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [draggedHabitId, setDraggedHabitId] = useState<string | null>(null)
  const dates = useMemo(() => weekDates(selectedDate), [selectedDate])
  const visibleHabits = habits.filter((habit) => showArchived ? Boolean(habit.archivedAt) : !habit.archivedAt)
  const selectedHabit = visibleHabits.find(({ id }) => id === selectedHabitId) ?? visibleHabits[0] ?? null

  const refresh = useCallback(async () => {
    const start = weekStart(selectedDate)
    const end = shiftDate(start, 7)
    const [habitResult, checkInResult] = await Promise.all([
      api.habits.list({ includeArchived }),
      api.habits.listCheckIns({ startDate: dayKey(start), endDate: dayKey(end) })
    ])
    if (habitResult.ok) {
      setHabits(habitResult.data)
      setSelectedHabitId((current) => habitResult.data.some(({ id }) => id === current) ? current : habitResult.data[0]?.id ?? null)
    } else setError(habitResult.error.message)
    if (checkInResult.ok) setCheckIns(checkInResult.data)
    else setError(checkInResult.error.message)
  }, [api, includeArchived, selectedDate])

  useEffect(() => {
    void Promise.resolve().then(() => refresh())
  }, [refresh])

  useEffect(() => {
    // 在本地时间跨过零点时推进今天，避免打开页面后跨夜仍停留在昨天。
    const current = Date.now()
    const nextMidnight = new Date(current)
    nextMidnight.setHours(24, 0, 0, 0)
    const timeout = window.setTimeout(
      () => setToday(new Date()),
      Math.min(Math.max(nextMidnight.getTime() - current + 1, 1), 2_147_483_647)
    )
    return () => window.clearTimeout(timeout)
  }, [today])

  useEffect(() => {
    const previousKey = previousTodayKey.current
    const nextKey = dayKey(today)
    previousTodayKey.current = nextKey
    if (previousKey === nextKey) return
    // 选中日期一直停在今天时，跨过午夜后跟随到新的今天；用户自己选过其它日期则保持不变。
    setSelectedDate((current) => (dayKey(current) === previousKey ? new Date() : current))
  }, [today])

  useEffect(() => {
    if (!selectedHabit) {
      return
    }
    let disposed = false
    void api.habits.getStats({ habitId: selectedHabit.id, asOfDate: dayKey(selectedDate) }).then((result) => {
      if (disposed) return
      if (result.ok) {
        setStats(result.data)
        setStatsHabitId(selectedHabit.id)
      }
      else setError(result.error.message)
    })
    return () => { disposed = true }
  }, [api, selectedDate, selectedHabit])

  function hasCheckIn(habitId: string, date: Date): boolean {
    return checkIns.some((checkIn) => checkIn.habitId === habitId && checkIn.date === dayKey(date))
  }

  async function toggleCheckIn(habit: Habit, date: Date): Promise<void> {
    const key = dayKey(date)
    const result = await api.habits.toggleCheckIn({ habitId: habit.id, date: key })
    if (!result.ok) {
      setError(result.error.message)
      return
    }
    setError('')
    setMessage(result.data ? `已记录「${habit.name}」打卡。` : `已撤销「${habit.name}」打卡。`)
    await refresh()
  }

  function openCreate(): void {
    setEditingHabit(null)
    setForm(defaultInput())
    setDialog('create')
    setError('')
  }

  function openEdit(habit: Habit): void {
    setEditingHabit(habit)
    setForm({ name: habit.name, icon: habit.icon, color: habit.color, daysOfWeek: [...habit.daysOfWeek], timeSlot: habit.timeSlot })
    setDialog('edit')
    setError('')
  }

  async function saveHabit(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    const result = editingHabit
      ? await api.habits.update({ ...form, id: editingHabit.id })
      : await api.habits.create(form)
    if (!result.ok) {
      setError(result.error.message)
      return
    }
    setDialog(null)
    setError('')
    setMessage(editingHabit ? '习惯已更新。' : '习惯已创建。')
    setSelectedHabitId(result.data.id)
    await refresh()
  }

  async function archiveHabit(habit: Habit): Promise<void> {
    const result = includeArchived && habit.archivedAt
      ? await api.habits.restore({ id: habit.id })
      : await api.habits.archive({ id: habit.id })
    if (!result.ok) {
      setError(result.error.message)
      return
    }
    setDialog(null)
    if (habit.archivedAt) {
      setIncludeArchived(false)
      setShowArchived(false)
    }
    setMessage(result.data.archivedAt ? '习惯已归档，历史打卡已保留。' : '习惯已恢复。')
    await refresh()
  }

  async function deleteHabit(): Promise<void> {
    if (!editingHabit) return
    const result = await api.habits.delete({ id: editingHabit.id })
    if (!result.ok) {
      setError(result.error.message)
      return
    }
    setDialog(null)
    setMessage('习惯及其打卡历史已删除。')
    await refresh()
  }

  async function reorderHabit(habit: Habit, offset: -1 | 1): Promise<void> {
    const sameSlot = habits.filter((candidate) => candidate.timeSlot === habit.timeSlot)
    const index = sameSlot.findIndex(({ id }) => id === habit.id)
    const other = sameSlot[index + offset]
    if (!other) return
    const reorderedSlot = [...sameSlot]
    ;[reorderedSlot[index], reorderedSlot[index + offset]] = [reorderedSlot[index + offset], reorderedSlot[index]]
    await saveHabitOrder(reorderedSlot, sameSlot)
  }

  async function saveHabitOrder(reorderedSlot: Habit[], originalSlot: Habit[]): Promise<void> {
    const activeHabits = habits.filter(({ archivedAt }) => !archivedAt)
    const orderedIds = activeHabits.map(({ id }) => id).filter((id) => !originalSlot.some((candidate) => candidate.id === id))
    const slotPosition = activeHabits.findIndex(({ id }) => id === originalSlot[0].id)
    orderedIds.splice(slotPosition, 0, ...reorderedSlot.map(({ id }) => id))
    const result = await api.habits.reorder({ orderedIds })
    if (!result.ok) setError(result.error.message)
    else await refresh()
  }

  function dropHabit(target: Habit, event: React.DragEvent<HTMLElement>): void {
    event.preventDefault()
    const dragged = habits.find(({ id }) => id === draggedHabitId)
    setDraggedHabitId(null)
    if (!dragged || dragged.id === target.id || dragged.timeSlot !== target.timeSlot) return
    const sameSlot = habits.filter(({ timeSlot, archivedAt }) => timeSlot === dragged.timeSlot && !archivedAt)
    const draggedIndex = sameSlot.findIndex(({ id }) => id === dragged.id)
    const targetOriginalIndex = sameSlot.findIndex(({ id }) => id === target.id)
    const reorderedSlot = sameSlot.filter(({ id }) => id !== dragged.id)
    const targetIndex = reorderedSlot.findIndex(({ id }) => id === target.id)
    const insertionIndex = targetIndex < 0 ? reorderedSlot.length : targetIndex + (draggedIndex < targetOriginalIndex ? 1 : 0)
    reorderedSlot.splice(insertionIndex, 0, dragged)
    void saveHabitOrder(reorderedSlot, sameSlot)
  }

  const grouped = slots.map((slot) => ({ ...slot, habits: visibleHabits.filter((habit) => habit.timeSlot === slot.value) }))
  const selectedStats = selectedHabit?.id === statsHabitId ? stats : null

  return (
    <section className="global-page habits-page">
      <header className="page-header habits-header">
        <div className="page-heading">
          <h1>习惯</h1>
          <p className="page-subtitle">习惯养成</p>
        </div>
        <div className="habits-header-actions">
          <button className="secondary-button" onClick={() => { setIncludeArchived((value) => !value); setShowArchived((value) => !value) }}>
            {showArchived ? '进行中' : '已归档'}
          </button>
          <button className="primary-button" onClick={openCreate}>＋ 新建习惯</button>
        </div>
      </header>

      <section className="habit-week" aria-label="本周日期" role="region">
        <div className="habit-week-heading">
          <button className="icon-button" aria-label="上一周" onClick={() => setSelectedDate((date) => shiftDate(date, -7))}>‹</button>
          <h2>{formatWeek(weekStart(selectedDate))}</h2>
          <button className="icon-button" aria-label="下一周" onClick={() => setSelectedDate((date) => shiftDate(date, 7))}>›</button>
          <button className="secondary-button" onClick={() => setSelectedDate(new Date())}>今天</button>
        </div>
        <div className="habit-week-days">
          {dates.map((date) => {
            const key = dayKey(date)
            const selected = key === dayKey(selectedDate)
            const isToday = key === dayKey(today)
            const plannedHabits = visibleHabits.filter((habit) => habit.daysOfWeek.includes(date.getDay()))
            const completedCount = plannedHabits.filter((habit) => hasCheckIn(habit.id, date)).length
            const plannedCount = plannedHabits.length
            const progressText = plannedCount === 0
              ? '当天无计划习惯'
              : `已完成 ${completedCount} / ${plannedCount}${completedCount === plannedCount ? '，全部完成' : ''}`
            const accessibleLabel = `${weekdays[date.getDay()]} ${formatFullDate(date)}${isToday ? '，今天' : ''}，${progressText}`
            return (
              <button key={key} className={`habit-week-day${selected ? ' selected' : ''}${isToday ? ' today' : ''}`} aria-pressed={selected}
                aria-label={accessibleLabel}
                onClick={() => setSelectedDate(date)}>
                <span>周{weekdays[date.getDay()]}</span>
                <strong>{date.getDate()}</strong>
                {plannedCount === 0 ? (
                  <span className="habit-week-progress no-plan" aria-hidden="true" />
                ) : completedCount === plannedCount ? (
                  <span className="habit-week-progress complete" aria-hidden="true">✓</span>
                ) : (
                  <span className="habit-week-progress" role="progressbar" aria-label={`${formatFullDate(date)}已完成 ${completedCount} / ${plannedCount}`}
                    aria-valuemin={0} aria-valuemax={plannedCount} aria-valuenow={completedCount}
                    style={{ '--habit-progress': `${(completedCount / plannedCount) * 100}%` } as React.CSSProperties} />
                )}
                <span className="habit-week-mark" aria-hidden="true">●</span>
                <span className="habit-week-tooltip" aria-hidden="true">
                  <strong>{formatFullDate(date)}</strong>
                  <span>{progressText}</span>
                </span>
              </button>
            )
          })}
        </div>
      </section>

      {message && <p className="form-success" role="status">{message}</p>}
      {error && <p className="form-error" role="alert">{error}</p>}

      <div className="habits-layout">
        <section className="habit-list" aria-label="习惯列表">
          {habits.length === 0 ? (
            <div className="empty-state">
              <span className="empty-state-icon">✓</span>
              <h2>{showArchived ? '还没有归档习惯' : '从一个小习惯开始'}</h2>
              <p>{showArchived ? '归档的习惯会保留历史打卡记录。' : '选择一件想坚持的小事，记录每一次完成。'}</p>
              {!showArchived && <button className="primary-button" onClick={openCreate}>新建第一个习惯</button>}
            </div>
          ) : grouped.filter((group) => group.habits.length > 0).map((group) => (
            <section className="habit-time-group" key={group.value}>
              <h2>{group.label}<span>{group.habits.length}</span></h2>
              {group.habits.map((habit, index) => (
                <article className={`habit-card${selectedHabit?.id === habit.id ? ' selected' : ''}${habit.archivedAt ? ' archived' : ''}${draggedHabitId === habit.id ? ' dragging' : ''}`} key={habit.id}
                  draggable={!habit.archivedAt} onDragStart={(event) => { setDraggedHabitId(habit.id); event.dataTransfer.setData('text/plain', habit.id) }}
                  onDragOver={(event) => event.preventDefault()} onDrop={(event) => dropHabit(habit, event)} onDragEnd={() => setDraggedHabitId(null)}>
                  <button className="habit-card-main" onClick={() => setSelectedHabitId(habit.id)} aria-pressed={selectedHabit?.id === habit.id}>
                    <span className="habit-icon" style={{ backgroundColor: `${habit.color}20`, color: habit.color }}>{habit.icon}</span>
                    <span className="habit-card-copy"><strong>{habit.name}</strong><small>🔥 {selectedStats && selectedHabit?.id === habit.id ? selectedStats.currentStreak : '—'} 天连续</small></span>
                  </button>
                  <div className="habit-week-checks" aria-label={`${habit.name}本周打卡`}>
                    {dates.map((date) => {
                      const key = dayKey(date)
                      const checked = hasCheckIn(habit.id, date)
                      const planned = habit.daysOfWeek.includes(date.getDay())
                      const future = key > dayKey(today)
                      const isSelected = key === dayKey(selectedDate)
                      return (
                        <button key={key} className={`habit-check-dot${checked ? ' checked' : ''}${!planned ? ' unplanned' : ''}${future ? ' future' : ''}`}
                          aria-label={`${checked ? '撤销打卡' : '打卡'}：${habit.name}${isSelected ? '' : ` ${date.getMonth() + 1}月${date.getDate()}日`}`}
                          aria-pressed={checked} disabled={future || !planned || Boolean(habit.archivedAt)}
                          title={`${date.getMonth() + 1}月${date.getDate()}日${!planned ? '（休息日）' : checked ? '（已打卡）' : ''}`}
                          onClick={() => void toggleCheckIn(habit, date)}>
                          <span>{checked ? '✓' : ''}</span>
                        </button>
                      )
                    })}
                  </div>
                  <div className="habit-card-actions">
                    <button className="order-button" aria-label={`上移习惯：${habit.name}`} disabled={index === 0 || Boolean(habit.archivedAt)} onClick={() => void reorderHabit(habit, -1)}><Icon name="up" /></button>
                    <button className="order-button" aria-label={`下移习惯：${habit.name}`} disabled={index === group.habits.length - 1 || Boolean(habit.archivedAt)} onClick={() => void reorderHabit(habit, 1)}><Icon name="down" /></button>
                    {habit.archivedAt
                      ? <button className="secondary-button" onClick={() => void archiveHabit(habit)}>恢复</button>
                      : <><button className="order-button order-button-text" aria-label={`编辑习惯：${habit.name}`} onClick={() => openEdit(habit)}>编辑</button><button className="order-button order-button-text" aria-label={`归档习惯：${habit.name}`} onClick={() => { setEditingHabit(habit); setDialog('delete') }}>归档</button></>}
                  </div>
                </article>
              ))}
            </section>
          ))}
        </section>

        <aside className="habit-detail" aria-label="习惯详情">
          {selectedHabit ? <>
            <div className="habit-detail-heading"><span className="habit-icon" style={{ backgroundColor: `${selectedHabit.color}20`, color: selectedHabit.color }}>{selectedHabit.icon}</span><div><h2>{selectedHabit.name}</h2><p>{selectedHabit.daysOfWeek.length === 7 ? '每天' : `每周${selectedHabit.daysOfWeek.map((day) => weekdays[day]).join('、')}`}</p></div></div>
            <div className="habit-stat-grid">
              <article><span>当前连续</span><strong>{selectedStats?.currentStreak ?? 0}<small> 天</small></strong></article>
              <article><span>最佳连续</span><strong>{selectedStats?.bestStreak ?? 0}<small> 天</small></strong></article>
              <article><span>累计打卡</span><strong>{selectedStats?.totalCheckIns ?? 0}<small> 天</small></strong></article>
            </div>
            <section className="habit-recent"><h3>最近 30 天</h3>{selectedStats?.recentCheckIns.length
              ? <div className="habit-recent-grid">{selectedStats.recentCheckIns.map((date) => <span key={date} title={date} aria-label={`已打卡：${date}`}>✓</span>)}</div>
              : <p>最近 30 天还没有打卡记录。</p>}</section>
          </> : <div className="empty-state compact"><h2>选择或创建一个习惯</h2><p>完成后可在这里查看连续天数与历史记录。</p></div>}
        </aside>
      </div>

      {dialog && (
        <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDialog(null) }}>
          <section className="dialog habit-dialog" role="dialog" aria-modal="true" aria-labelledby="habit-dialog-title">
            {dialog === 'delete' ? <>
              <h2 id="habit-dialog-title">归档这个习惯？</h2>
              <p>归档后会从进行中列表隐藏，既有打卡记录会保留，可随时恢复。</p>
              <div className="dialog-actions"><button className="secondary-button" onClick={() => setDialog(null)}>取消</button><button className="destructive-button" onClick={() => void deleteHabit()}>永久删除及历史</button><button className="primary-button" onClick={() => editingHabit && void archiveHabit(editingHabit)}>确认归档</button></div>
            </> : <form onSubmit={(event) => void saveHabit(event)}>
              <h2 id="habit-dialog-title">{dialog === 'edit' ? '编辑习惯' : '新建习惯'}</h2>
              <label>习惯名称<input autoFocus aria-label="习惯名称" value={form.name} maxLength={80} onChange={(event) => setForm({ ...form, name: event.target.value })} required /></label>
              <fieldset><legend>图标</legend><div className="habit-icon-options">{icons.map((icon) => <button type="button" key={icon} className={form.icon === icon ? 'selected' : ''} aria-label={`图标 ${icon}`} aria-pressed={form.icon === icon} onClick={() => setForm({ ...form, icon })}>{icon}</button>)}</div></fieldset>
              <fieldset><legend>颜色</legend><div className="habit-color-options">{colors.map((color) => <button type="button" key={color} style={{ backgroundColor: color }} className={form.color === color ? 'selected' : ''} aria-label={`颜色 ${color}`} aria-pressed={form.color === color} onClick={() => setForm({ ...form, color })} />)}</div></fieldset>
              <fieldset><legend>每周计划</legend><div className="habit-day-options">{weekdays.map((day, index) => <button type="button" key={day} className={form.daysOfWeek.includes(index) ? 'selected' : ''} aria-pressed={form.daysOfWeek.includes(index)} onClick={() => setForm({ ...form, daysOfWeek: form.daysOfWeek.includes(index) ? form.daysOfWeek.filter((value) => value !== index) : [...form.daysOfWeek, index].sort() })}>周{day}</button>)}</div></fieldset>
              <label>时段<select aria-label="习惯时段" value={form.timeSlot} onChange={(event) => setForm({ ...form, timeSlot: event.target.value as HabitTimeSlot })}>{slots.map((slot) => <option key={slot.value} value={slot.value}>{slot.label}</option>)}</select></label>
              {error && <p className="form-error" role="alert">{error}</p>}
              <div className="dialog-actions"><button type="button" className="secondary-button" onClick={() => setDialog(null)}>取消</button><button type="submit" className="primary-button">保存习惯</button></div>
            </form>}
          </section>
        </div>
      )}
    </section>
  )
}
