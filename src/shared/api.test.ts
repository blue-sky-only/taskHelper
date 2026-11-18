import { describe, expect, it, vi } from 'vitest'
import { createTaskHelperApi } from './api'

describe('preload 提醒事件接口', () => {
  it('通过类型化 API 查询未读数、标记单条已读和清除单条通知', async () => {
    const invoke = vi.fn(async () => ({ ok: true as const, data: undefined }))
    const api = createTaskHelperApi(invoke)

    await api.reminders.getUnreadCount()
    await api.reminders.markNotificationRead({ id: 'notice-1' })
    await api.reminders.dismissNotification({ id: 'notice-2' })

    expect(invoke.mock.calls).toEqual([
      ['reminders:notifications:unread-count'],
      ['reminders:notifications:mark-read', { id: 'notice-1' }],
      ['reminders:notifications:dismiss', { id: 'notice-2' }]
    ])
  })

  it('通过类型化 API 管理专注状态、会话和统计', async () => {
    const invoke = vi.fn(async () => ({ ok: true as const, data: null }))
    const api = createTaskHelperApi(invoke)
    await api.focus.getState()
    await api.focus.getTargets()
    await api.focus.start({ target: { type: 'temporaryItem', id: 'item-1' } })
    await api.focus.pause()
    await api.focus.resume()
    await api.focus.finish()
    await api.focus.setDurations({ focusMinutes: 30, breakMinutes: 8 })
    await api.focus.listSessions({ startDate: '2026-10-01', endDate: '2026-10-31' })
    await api.focus.getStats({ asOfDate: '2026-10-30' })

    expect(invoke.mock.calls.map(([channel]) => channel)).toEqual([
      'focus:get-state', 'focus:get-targets', 'focus:start', 'focus:pause', 'focus:resume',
      'focus:finish', 'focus:set-durations', 'focus:list-sessions', 'focus:get-stats'
    ])
  })

  it('通过类型化 API 管理倒数日并持久化顺序', async () => {
    const invoke = vi.fn(async () => ({ ok: true as const, data: [] }))
    const api = createTaskHelperApi(invoke)

    await api.countdowns.list()
    await api.countdowns.create({
      title: '生日',
      targetDate: '2026-12-01',
      yearly: true,
      note: '',
      style: 'ocean'
    })
    await api.countdowns.reorder({ orderedIds: ['event-2', 'event-1'] })

    expect(invoke.mock.calls).toEqual([
      ['countdowns:list'],
      ['countdowns:create', {
        title: '生日', targetDate: '2026-12-01', yearly: true, note: '', style: 'ocean'
      }],
      ['countdowns:reorder', { orderedIds: ['event-2', 'event-1'] }]
    ])
  })

  it('通过类型化 API 管理习惯计划、打卡和统计', async () => {
    const invoke = vi.fn(async () => ({ ok: true as const, data: null }))
    const api = createTaskHelperApi(invoke)
    const habitInput = { name: '阅读', icon: '📚' as const, color: '#368A82' as const, daysOfWeek: [1, 3, 5], timeSlot: 'evening' as const }

    await api.habits.list()
    await api.habits.create(habitInput)
    await api.habits.update({ ...habitInput, id: 'habit-1' })
    await api.habits.archive({ id: 'habit-1' })
    await api.habits.restore({ id: 'habit-1' })
    await api.habits.reorder({ orderedIds: ['habit-1'] })
    await api.habits.listCheckIns({ startDate: '2026-10-26', endDate: '2026-11-02' })
    await api.habits.toggleCheckIn({ habitId: 'habit-1', date: '2026-10-30' })
    await api.habits.getStats({ habitId: 'habit-1', asOfDate: '2026-10-30' })
    await api.habits.delete({ id: 'habit-1' })

    expect(invoke.mock.calls.map(([channel]) => channel)).toEqual([
      'habits:list', 'habits:create', 'habits:update', 'habits:archive', 'habits:restore',
      'habits:reorder', 'habits:list-check-ins', 'habits:toggle-check-in', 'habits:get-stats', 'habits:delete'
    ])
  })

  it('通过类型化 API 将三个列表的重排请求发给对应 IPC', async () => {
    const invoke = vi.fn(async () => ({ ok: true as const, data: undefined }))
    const api = createTaskHelperApi(invoke)

    await api.groups.reorder({ orderedIds: ['g2', 'g1'] })
    await api.temporaryItems.reorder({ groupId: 'g1', orderedIds: ['i2', 'i1'] })
    await api.attachmentTasks.reorder({ groupId: 'g1', orderedIds: ['a2', 'a1'] })

    expect(invoke.mock.calls).toEqual([
      ['groups:reorder', { orderedIds: ['g2', 'g1'] }],
      ['temporary-items:reorder', { groupId: 'g1', orderedIds: ['i2', 'i1'] }],
      ['attachment-tasks:reorder', { groupId: 'g1', orderedIds: ['a2', 'a1'] }]
    ])
  })

  it('通过类型化 API 查询日历的半开时间范围', async () => {
    const invoke = vi.fn(async () => ({ ok: true as const, data: [] }))
    const api = createTaskHelperApi(invoke)
    const input = { startAt: '2026-10-25T00:00:00.000Z', endAt: '2026-12-06T00:00:00.000Z' }

    await api.calendar.list(input)

    expect(invoke).toHaveBeenCalledWith('calendar:list', input)
  })

  it('通过类型化 API 管理附件任务网络链接资料', async () => {
    const invoke = vi.fn(async () => ({ ok: true as const, data: [] }))
    const api = createTaskHelperApi(invoke)
    const input = { taskId: 'task-1', title: '产品说明', url: 'https://example.com', note: '参考' }
    const update = { id: 'link-1', title: '新版说明', url: 'https://example.com/new', note: '' }

    await api.taskLinks.list({ taskId: input.taskId })
    await api.taskLinks.create(input)
    await api.taskLinks.update(update)
    await api.taskLinks.remove({ id: 'link-1' })
    await api.taskLinks.open({ id: 'link-1' })

    expect(invoke.mock.calls).toEqual([
      ['task-links:list', { taskId: 'task-1' }],
      ['task-links:create', input],
      ['task-links:update', update],
      ['task-links:remove', { id: 'link-1' }],
      ['task-links:open', { id: 'link-1' }]
    ])
  })

  it('将通知列表变化事件交给界面，并返回解绑操作', () => {
    let receive: (() => void) | undefined
    const unsubscribe = vi.fn()
    const api = createTaskHelperApi(
      async () => undefined,
      (listener) => {
        receive = listener
        return unsubscribe
      }
    )
    const onChanged = vi.fn()
    const removeListener = api.reminders.onNotificationsChanged(onChanged)

    receive?.()

    expect(onChanged).toHaveBeenCalledOnce()
    removeListener()
    expect(unsubscribe).toHaveBeenCalledOnce()
  })

  it('通过 preload 将拖入文件解析为本机路径后交给主进程', async () => {
    const invoke = vi.fn(async () => ({
      ok: true as const,
      data: { canceled: false, added: [], failed: [] }
    }))
    const file = new File(['资料'], '设计稿.pdf')
    const api = createTaskHelperApi(invoke, undefined, (input) => `/tmp/${input.name}`)

    await expect(
      api.files.addDroppedToTask({ taskId: 'task-1', files: [file] })
    ).resolves.toMatchObject({
      ok: true,
      data: { canceled: false }
    })
    expect(invoke).toHaveBeenCalledWith('files:add-to-task', {
      taskId: 'task-1',
      paths: ['/tmp/设计稿.pdf']
    })
  })

  it('本机文件路径不可读取时不调用主进程文件接口', async () => {
    const invoke = vi.fn()
    const api = createTaskHelperApi(invoke)

    await expect(
      api.files.addDroppedToTask({ taskId: 'task-1', files: [new File([], '资料.txt')] })
    ).resolves.toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' }
    })
    expect(invoke).not.toHaveBeenCalled()
  })

  it('读取主进程解析的 Finder 剪贴板文件路径', async () => {
    const files = [{ name: 'Finder 资料.md', path: '/tmp/Finder 资料.md' }]
    const invoke = vi.fn(async () => ({ ok: true as const, data: files }))
    const api = createTaskHelperApi(invoke)

    await expect(api.files.readClipboardFiles()).resolves.toEqual({ ok: true, data: files })
    expect(invoke).toHaveBeenCalledWith('files:read-clipboard-files')
  })

  it('把 Finder 剪贴板文件路径交给主进程导入，并拒绝空路径', async () => {
    const invoke = vi.fn(async () => ({
      ok: true as const,
      data: { canceled: false, added: [], failed: [] }
    }))
    const api = createTaskHelperApi(invoke)

    await expect(
      api.files.addPathsToTask({ taskId: 'task-1', paths: ['/tmp/Finder 资料.md'] })
    ).resolves.toMatchObject({ ok: true, data: { canceled: false } })
    expect(invoke).toHaveBeenCalledWith('files:add-to-task', {
      taskId: 'task-1',
      paths: ['/tmp/Finder 资料.md']
    })
    await expect(api.files.addPathsToTask({ taskId: 'task-1', paths: [] })).resolves.toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' }
    })
    expect(invoke).toHaveBeenCalledOnce()
  })
})
