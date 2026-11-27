import { cleanup, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { FocusSession, FocusSnapshot, FocusStats, FocusTaskTarget, TaskHelperApi } from '../../shared/api'
import FocusPage from './FocusPage'

afterEach(cleanup)

function makeFocusApi(overrides: Partial<TaskHelperApi['focus']> = {}): TaskHelperApi {
  const target: FocusTaskTarget = {
    type: 'temporaryItem', id: 'item-1', title: '写项目方案', groupName: '工作'
  }
  const state: FocusSnapshot = {
    settings: { focusMinutes: 25, breakMinutes: 5 }, active: null
  }
  const stats: FocusStats = { todayPomodoros: 1, todayMinutes: 25, totalPomodoros: 8, totalMinutes: 195 }
  const session: FocusSession = {
    id: 'session-1', startedAt: '2026-10-30T08:00:00.000Z', endedAt: '2026-10-30T08:25:00.000Z',
    durationSeconds: 1500, completed: true, target
  }
  return {
    focus: {
      getState: vi.fn(async () => ({ ok: true as const, data: state })),
      getTargets: vi.fn(async () => ({ ok: true as const, data: [target] })),
      start: vi.fn(async () => ({ ok: true as const, data: state })),
      startBreak: vi.fn(async () => ({ ok: true as const, data: state })),
      pause: vi.fn(async () => ({ ok: true as const, data: state })),
      resume: vi.fn(async () => ({ ok: true as const, data: state })),
      finish: vi.fn(async () => ({ ok: true as const, data: { state, session } })),
      setDurations: vi.fn(async () => ({ ok: true as const, data: state.settings })),
      listSessions: vi.fn(async () => ({ ok: true as const, data: [session] })),
      getStats: vi.fn(async () => ({ ok: true as const, data: stats })),
      ...overrides
    }
  } as unknown as TaskHelperApi
}

describe('番茄专注页面', () => {
  it('显示任务选择、25/5 默认时长和专注统计', async () => {
    render(<FocusPage api={makeFocusApi()} />)
    expect(await screen.findByRole('heading', { name: '专注' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /写项目方案/ })).toBeTruthy()
    expect(screen.getByText('25 分钟')).toBeTruthy()
    expect(screen.getByText('今日番茄')).toBeTruthy()
    expect(within(screen.getByText('累计专注时长').closest('article')!).getByText('195')).toBeTruthy()
  })

  it('选择任务后启动计时，并提供暂停和继续操作', async () => {
    const user = userEvent.setup()
    const api = makeFocusApi()
    render(<FocusPage api={api} />)
    await user.click(await screen.findByRole('button', { name: /写项目方案/ }))
    await user.click(screen.getByRole('button', { name: '开始专注' }))
    await waitFor(() => expect(api.focus.start).toHaveBeenCalledWith({
      target: { type: 'temporaryItem', id: 'item-1' }
    }))
  })

  it('暂停中的计时提供继续和提前结束操作', async () => {
    const active: FocusSnapshot = {
      settings: { focusMinutes: 25, breakMinutes: 5 },
      active: {
        id: 'session-active', phase: 'focus', status: 'paused',
        startedAt: '2026-10-30T08:00:00.000Z', durationMs: 1_500_000, elapsedMs: 300_000,
        remainingMs: 1_200_000, target: null
      }
    }
    const api = makeFocusApi({
      getState: vi.fn(async () => ({ ok: true as const, data: active })),
      resume: vi.fn(async () => ({ ok: true as const, data: active }))
    })
    const user = userEvent.setup()
    render(<FocusPage api={api} />)
    await user.click(await screen.findByRole('button', { name: '继续' }))
    await waitFor(() => expect(api.focus.resume).toHaveBeenCalled())
    expect(screen.getByRole('button', { name: '结束专注' })).toBeTruthy()
  })

  it('轮询刷新不会覆盖用户正在输入的专注时长', async () => {
    const api = makeFocusApi()
    const user = userEvent.setup()
    render(<FocusPage api={api} />)
    const input = (await screen.findByLabelText('专注分钟数')) as HTMLInputElement
    await user.clear(input)
    await user.type(input, '3')

    // 等待一次轮询刷新发生，用户输入的时长不应被服务端的设置值覆盖。
    await waitFor(() => expect(api.focus.getState).toHaveBeenCalledTimes(2), { timeout: 5000 })

    expect(input.value).toBe('3')
  })

  it('保存时长时提交用户输入的数值', async () => {
    const api = makeFocusApi()
    const user = userEvent.setup()
    render(<FocusPage api={api} />)
    const input = (await screen.findByLabelText('专注分钟数')) as HTMLInputElement
    await user.clear(input)
    await user.type(input, '30')
    // 先确认一次轮询刷新没有覆盖输入，再保存。
    await waitFor(() => expect(api.focus.getState).toHaveBeenCalledTimes(2), { timeout: 5000 })

    await user.click(screen.getByRole('button', { name: '保存时长' }))

    await waitFor(() =>
      expect(api.focus.setDurations).toHaveBeenCalledWith({ focusMinutes: 30, breakMinutes: 5 })
    )
  })
})
