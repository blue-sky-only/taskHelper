import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { Habit, HabitStats, TaskHelperApi } from '../../shared/api'
import HabitsPage from './HabitsPage'

afterEach(cleanup)

function makeApi(overrides: Partial<TaskHelperApi['habits']> = {}): TaskHelperApi {
  const habit: Habit = {
    id: 'habit-1', name: '每日阅读', icon: '📚', color: '#368A82',
    daysOfWeek: [0, 1, 2, 3, 4, 5, 6], timeSlot: 'evening', archivedAt: null,
    sortOrder: 0, createdAt: '2026-10-01T00:00:00.000Z', updatedAt: '2026-10-01T00:00:00.000Z'
  }
  const stats: HabitStats = { currentStreak: 4, bestStreak: 12, totalCheckIns: 20, recentCheckIns: [] }
  return {
    habits: {
      list: vi.fn(async () => ({ ok: true as const, data: [habit] })),
      create: vi.fn(async () => ({ ok: true as const, data: habit })),
      update: vi.fn(async () => ({ ok: true as const, data: habit })),
      archive: vi.fn(async () => ({ ok: true as const, data: { ...habit, archivedAt: '2026-10-30T00:00:00.000Z' } })),
      restore: vi.fn(async () => ({ ok: true as const, data: habit })),
      delete: vi.fn(async () => ({ ok: true as const, data: undefined })),
      reorder: vi.fn(async () => ({ ok: true as const, data: undefined })),
      listCheckIns: vi.fn(async () => ({ ok: true as const, data: [] })),
      toggleCheckIn: vi.fn(async () => ({ ok: true as const, data: { id: 'check-1', habitId: habit.id, date: '2026-10-30', createdAt: '2026-10-30T08:00:00.000Z' } })),
      getStats: vi.fn(async () => ({ ok: true as const, data: stats })),
      ...overrides
    }
  } as unknown as TaskHelperApi
}

describe('习惯打卡页面', () => {
  it('按每天计划打卡的习惯显示日期进度、完整日期和无计划状态', async () => {
    const today = new Date()
    const weekStart = new Date(today.getFullYear(), today.getMonth(), today.getDate() - today.getDay())
    const dates = Array.from({ length: 3 }, (_, index) => {
      const date = new Date(weekStart)
      date.setDate(date.getDate() + index)
      return date
    })
    const dateKey = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
    const makeHabit = (id: string, name: string, daysOfWeek: number[]): Habit => ({
      id, name, icon: '📚', color: '#368A82', daysOfWeek, timeSlot: 'evening', archivedAt: null,
      sortOrder: 0, createdAt: '2026-10-01T00:00:00.000Z', updatedAt: '2026-10-01T00:00:00.000Z'
    })
    const first = makeHabit('habit-first', '每日阅读', [dates[0].getDay(), dates[1].getDay()])
    const second = makeHabit('habit-second', '每日散步', [dates[0].getDay()])
    const api = makeApi({
      list: vi.fn(async () => ({ ok: true as const, data: [first, second] })),
      listCheckIns: vi.fn(async () => ({ ok: true as const, data: [
        { id: 'check-first-0', habitId: first.id, date: dateKey(dates[0]), createdAt: '2026-10-30T08:00:00.000Z' },
        { id: 'check-first-1', habitId: first.id, date: dateKey(dates[1]), createdAt: '2026-10-30T08:00:00.000Z' }
      ] }))
    })

    render(<HabitsPage api={api} />)

    const dateButtons = screen.getByRole('region', { name: '本周日期' }).querySelectorAll<HTMLButtonElement>('.habit-week-day')
    await waitFor(() => expect(screen.getByRole('progressbar', { name: /已完成 1 \/ 2/ })).toBeTruthy())
    const partialProgress = screen.getByRole('progressbar', { name: /已完成 1 \/ 2/ })
    expect(partialProgress.getAttribute('aria-valuenow')).toBe('1')
    expect(partialProgress.getAttribute('aria-valuemax')).toBe('2')
    expect(partialProgress.getAttribute('style')).toContain('50%')
    expect(dateButtons[0].getAttribute('aria-label')).toContain(`${dates[0].getFullYear()}年${dates[0].getMonth() + 1}月${dates[0].getDate()}日`)
    expect(dateButtons[0].querySelector('.habit-week-tooltip')?.textContent).toContain('已完成 1 / 2')
    expect(dateButtons[1].getAttribute('aria-label')).toMatch(/全部完成/)
    expect(dateButtons[1].querySelector('.habit-week-progress.complete')).toBeTruthy()
    expect(dateButtons[2].getAttribute('aria-label')).toContain('当天无计划习惯')
    expect(dateButtons[2].querySelector('.habit-week-progress.complete')).toBeNull()
    expect(screen.queryAllByRole('progressbar')).toHaveLength(1)
  })

  it('归档视图只按当前展示的归档习惯汇总日期进度', async () => {
    const today = new Date()
    const weekStart = new Date(today.getFullYear(), today.getMonth(), today.getDate() - today.getDay())
    const date = new Date(weekStart)
    const dateKey = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
    const makeHabit = (id: string, name: string, archivedAt: string | null): Habit => ({
      id, name, icon: '📚', color: '#368A82', daysOfWeek: [date.getDay()], timeSlot: 'evening', archivedAt,
      sortOrder: 0, createdAt: '2026-10-01T00:00:00.000Z', updatedAt: '2026-10-01T00:00:00.000Z'
    })
    const active = makeHabit('habit-active', '进行中习惯', null)
    const archived = makeHabit('habit-archived', '已归档习惯', '2026-10-30T00:00:00.000Z')
    const api = makeApi({
      list: vi.fn(async ({ includeArchived } = {}) => ({ ok: true as const, data: includeArchived ? [active, archived] : [active] })),
      listCheckIns: vi.fn(async () => ({ ok: true as const, data: [
        { id: 'check-active', habitId: active.id, date: dateKey, createdAt: '2026-10-30T08:00:00.000Z' }
      ] }))
    })
    const user = userEvent.setup()

    render(<HabitsPage api={api} />)
    const dateButtons = screen.getByRole('region', { name: '本周日期' }).querySelectorAll<HTMLButtonElement>('.habit-week-day')
    await waitFor(() => expect(dateButtons[0].getAttribute('aria-label')).toMatch(/已完成 1 \/ 1，全部完成/))
    await user.click(screen.getByRole('button', { name: '已归档' }))

    await waitFor(() => expect(screen.getByRole('progressbar', { name: /已完成 0 \/ 1/ })).toBeTruthy())
    expect(screen.queryByRole('progressbar', { name: /已完成 1 \/ 2/ })).toBeNull()
  })

  it('新建习惯表单在模态遮罩中打开并支持点击背景关闭', async () => {
    const user = userEvent.setup()
    render(<HabitsPage api={makeApi()} />)

    await user.click(await screen.findByRole('button', { name: '＋ 新建习惯' }))

    const dialog = screen.getByRole('dialog', { name: '新建习惯' })
    const backdrop = dialog.parentElement
    expect(backdrop?.getAttribute('role')).toBe('presentation')
    expect(backdrop?.classList.contains('modal-backdrop')).toBe(true)

    if (backdrop) fireEvent.mouseDown(backdrop)
    expect(screen.queryByRole('dialog', { name: '新建习惯' })).toBeNull()
  })

  it('编辑习惯表单也使用全局模态遮罩', async () => {
    const user = userEvent.setup()
    const { container } = render(<HabitsPage api={makeApi()} />)

    await user.click(await screen.findByRole('button', { name: '编辑习惯：每日阅读' }))

    const dialog = screen.getByRole('dialog', { name: '编辑习惯' })
    expect(dialog.parentElement?.classList.contains('modal-backdrop')).toBe(true)
    expect(container.querySelector('.dialog-backdrop')).toBeNull()
  })

  it('显示七日导航、按时段分组的习惯卡及连续统计', async () => {
    render(<HabitsPage api={makeApi()} />)
    expect(await screen.findByRole('heading', { name: '习惯' })).toBeTruthy()
    expect(screen.getByRole('region', { name: '本周日期' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: /晚上/ })).toBeTruthy()
    expect(screen.getAllByText('每日阅读').length).toBeGreaterThan(0)
    expect(await screen.findByText('当前连续')).toBeTruthy()
    expect(screen.getByText('最佳连续')).toBeTruthy()
  })

  it('点击习惯卡今天的打卡点，提交本地日期并刷新记录', async () => {
    const api = makeApi()
    const user = userEvent.setup()
    render(<HabitsPage api={api} />)
    await user.click(await screen.findByRole('button', { name: '打卡：每日阅读' }))
    await waitFor(() => expect(api.habits.toggleCheckIn).toHaveBeenCalledWith({
      habitId: 'habit-1', date: expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/)
    }))
  })

  it('创建习惯时保存星期计划、时段、图标和颜色', async () => {
    const api = makeApi()
    const user = userEvent.setup()
    render(<HabitsPage api={api} />)
    await user.click(await screen.findByRole('button', { name: /新建习惯/ }))
    await user.type(screen.getByRole('textbox', { name: '习惯名称' }), '每天写作')
    await user.click(screen.getByRole('button', { name: '保存习惯' }))
    await waitFor(() => expect(api.habits.create).toHaveBeenCalledWith(expect.objectContaining({
      name: '每天写作', daysOfWeek: [0, 1, 2, 3, 4, 5, 6], timeSlot: 'evening'
    })))
  })

  it('从已归档视图恢复习惯后回到进行中列表', async () => {
    const api = makeApi()
    const activeHabit: Habit = {
      id: 'habit-restore', name: '晨间拉伸', icon: '🧘', color: '#368A82', daysOfWeek: [1, 2, 3, 4, 5],
      timeSlot: 'morning', archivedAt: null, sortOrder: 0,
      createdAt: '2026-10-01T00:00:00.000Z', updatedAt: '2026-10-01T00:00:00.000Z'
    }
    let archived = false
    api.habits.list = vi.fn(async ({ includeArchived } = {}) => ({
      ok: true as const,
      data: includeArchived ? [{ ...activeHabit, archivedAt: archived ? '2026-10-30T00:00:00.000Z' : null }]
        : archived ? [] : [activeHabit]
    }))
    api.habits.archive = vi.fn(async () => { archived = true; return { ok: true as const, data: { ...activeHabit, archivedAt: '2026-10-30T00:00:00.000Z' } } })
    api.habits.restore = vi.fn(async () => { archived = false; return { ok: true as const, data: activeHabit } })
    const user = userEvent.setup()
    render(<HabitsPage api={api} />)
    await user.click(await screen.findByRole('button', { name: '归档习惯：晨间拉伸' }))
    await user.click(screen.getByRole('button', { name: '确认归档' }))
    await user.click(await screen.findByRole('button', { name: '已归档' }))
    await user.click(await screen.findByRole('button', { name: '恢复' }))
    expect(await screen.findByRole('button', { name: '已归档' })).toBeTruthy()
    expect(screen.getAllByText('晨间拉伸').length).toBeGreaterThan(0)
  })

  it('拖放习惯卡片后将新顺序保存到主进程', async () => {
    const api = makeApi()
    const first: Habit = {
      id: 'habit-1', name: '每日阅读', icon: '📚', color: '#368A82', daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      timeSlot: 'evening', archivedAt: null, sortOrder: 0,
      createdAt: '2026-10-01T00:00:00.000Z', updatedAt: '2026-10-01T00:00:00.000Z'
    }
    const second: Habit = {
      id: 'habit-2', name: '每日散步', icon: '🏃', color: '#5864B3', daysOfWeek: [0, 1, 2, 3, 4, 5, 6],
      timeSlot: 'evening', archivedAt: null, sortOrder: 1,
      createdAt: '2026-10-02T00:00:00.000Z', updatedAt: '2026-10-02T00:00:00.000Z'
    }
    api.habits.list = vi.fn(async () => ({ ok: true as const, data: [first, second] }))
    const { container } = render(<HabitsPage api={api} />)
    await screen.findByText('每日散步')
    const cards = container.querySelectorAll<HTMLElement>('.habit-card')
    const dataTransfer = { setData: vi.fn(), getData: vi.fn() }
    fireEvent.dragStart(cards[0], { dataTransfer })
    fireEvent.dragOver(cards[1], { dataTransfer })
    fireEvent.drop(cards[1], { dataTransfer })
    await waitFor(() => expect(api.habits.reorder).toHaveBeenCalledWith({ orderedIds: ['habit-2', 'habit-1'] }))
  })

  it('跨过午夜后今天标记随之更新', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-24T23:59:00'))
    try {
      const api = makeApi()
      const { container } = render(<HabitsPage api={api} />)
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0)
      })

      const todayCell = (): HTMLElement | null =>
        container.querySelector<HTMLElement>('.habit-week-day.today')
      expect(todayCell()).toBeTruthy()
      expect(todayCell()?.querySelector('strong')?.textContent).toBe('24')
      expect(
        container.querySelector('.habit-week-day.selected')?.querySelector('strong')?.textContent
      ).toBe('24')

      vi.setSystemTime(new Date('2026-12-25T00:01:00'))
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2 * 60 * 1000)
      })

      expect(todayCell()?.querySelector('strong')?.textContent).toBe('25')
      expect(
        container.querySelector('.habit-week-day.selected')?.querySelector('strong')?.textContent
      ).toBe('25')
    } finally {
      vi.useRealTimers()
    }
  })
})
