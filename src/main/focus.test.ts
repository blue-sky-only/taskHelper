import Database from 'better-sqlite3'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAppDatabase } from './database'
import { createGroupService } from './groups'
import { createTemporaryItemService } from './temporary-items'
import { createFocusService } from './focus'

describe('番茄专注计时', () => {
  let database: Database.Database
  let now: Date
  let service: ReturnType<typeof createFocusService>

  beforeEach(() => {
    database = createAppDatabase(':memory:')
    now = new Date('2026-10-30T08:00:00.000Z')
    service = createFocusService(database, {
      now: () => new Date(now),
      schedule: vi.fn(() => Symbol('timer')),
      cancel: vi.fn()
    })
  })

  afterEach(() => {
    service.dispose()
    database.close()
  })

  it('提供 25/5 默认时长并拒绝超出范围的设置', () => {
    expect(service.getState()).toMatchObject({
      ok: true,
      data: { settings: { focusMinutes: 25, breakMinutes: 5 }, active: null }
    })
    expect(service.setDurations({ focusMinutes: 181, breakMinutes: 5 })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' }
    })
    expect(service.setDurations({ focusMinutes: 25, breakMinutes: 61 })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' }
    })
  })

  it('暂停后不累计时间，继续后按实际专注时长自然完成', () => {
    service.setDurations({ focusMinutes: 1, breakMinutes: 5 })
    expect(service.start({})).toMatchObject({ ok: true, data: { active: { phase: 'focus', status: 'running' } } })
    now = new Date(now.getTime() + 20_000)
    expect(service.pause()).toMatchObject({ ok: true, data: { active: { status: 'paused', elapsedMs: 20_000 } } })
    now = new Date(now.getTime() + 10 * 60_000)
    expect(service.getState()).toMatchObject({ ok: true, data: { active: { status: 'paused', elapsedMs: 20_000 } } })
    service.resume()
    now = new Date(now.getTime() + 40_000)
    expect(service.getState()).toMatchObject({ ok: true, data: { active: null } })
    expect(service.listSessions({})).toMatchObject({ ok: true, data: [{ durationSeconds: 60, completed: true }] })
  })

  it('提前结束只保存至少一分钟的专注时长，不计为完成番茄', () => {
    service.setDurations({ focusMinutes: 2, breakMinutes: 5 })
    service.start({})
    now = new Date(now.getTime() + 59_000)
    expect(service.finish()).toMatchObject({ ok: true, data: { session: null } })
    service.start({})
    now = new Date(now.getTime() + 60_000)
    expect(service.finish()).toMatchObject({
      ok: true,
      data: { session: { durationSeconds: 60, completed: false } }
    })
  })

  it('到期后完成一次并允许开始短休息', () => {
    service.setDurations({ focusMinutes: 1, breakMinutes: 5 })
    service.start({})
    now = new Date(now.getTime() + 60_000)
    const state = service.getState()
    expect(state).toMatchObject({ ok: true, data: { active: null } })
    expect(service.startBreak()).toMatchObject({ ok: true, data: { active: { phase: 'break', durationMs: 300_000 } } })
    service.finish()
    expect(service.listSessions({})).toMatchObject({ ok: true, data: [{ completed: true }] })
  })

  it('为专注目标保存名称快照，并提供三类未完成任务供选择', () => {
    const group = createGroupService(database).create({ name: '工作' })
    if (!group.ok) throw new Error('分组应创建成功')
    const item = createTemporaryItemService(database).create({
      groupId: group.data.id,
      title: '撰写方案',
      dueAt: '2026-10-31T08:00:00.000Z',
      reminderAt: null
    })
    if (!item.ok) throw new Error('事项应创建成功')
    expect(service.getTargets()).toMatchObject({ ok: true, data: [{ id: item.data.id, type: 'temporaryItem' }] })
    service.start({ target: { type: 'temporaryItem', id: item.data.id } })
    createTemporaryItemService(database).delete({ id: item.data.id })
    now = new Date(now.getTime() + 60_000)
    service.finish()
    expect(service.listSessions({})).toMatchObject({
      ok: true,
      data: [{ target: { title: '撰写方案', type: 'temporaryItem' }, completed: false }]
    })
  })

  it('专注任务选择器同时列出附件任务和子任务', () => {
    const group = createGroupService(database).create({ name: '资料' })
    if (!group.ok) throw new Error('分组应创建成功')
    database.prepare(`INSERT INTO attachment_tasks
      (id, group_id, title, introduction, content, due_at, reminder_at, completed_at, archived_at, folder_path, created_at, updated_at)
      VALUES ('attachment-1', ?, '整理资料', '', '', '2026-10-31T08:00:00.000Z', NULL, NULL, NULL, '/tmp/focus-task', ?, ?)`).run(
      group.data.id, now.toISOString(), now.toISOString()
    )
    database.prepare(`INSERT INTO attachment_subtasks
      (id, task_id, title, due_at, reminder_at, completed_at, created_at, updated_at)
      VALUES ('subtask-1', 'attachment-1', '归档票据', '2026-10-31T09:00:00.000Z', NULL, NULL, ?, ?)`).run(
      now.toISOString(), now.toISOString()
    )

    expect(service.getTargets()).toMatchObject({ ok: true, data: [
      { id: 'attachment-1', type: 'attachmentTask', title: '整理资料' },
      { id: 'subtask-1', type: 'subtask', title: '归档票据', parentTaskTitle: '整理资料' }
    ] })
    expect(service.start({ target: { type: 'subtask', id: 'subtask-1' } })).toMatchObject({
      ok: true, data: { active: { target: { title: '归档票据', parentTaskTitle: '整理资料' } } }
    })
  })

  it('即使专注页面没有轮询，主进程计时到期也会自动写入完成记录', () => {
    let onExpiry: (() => void) | undefined
    const backgroundService = createFocusService(database, {
      now: () => new Date(now),
      schedule: (callback) => { onExpiry = callback; return Symbol('timer') },
      cancel: () => undefined
    })
    backgroundService.setDurations({ focusMinutes: 1, breakMinutes: 5 })
    backgroundService.start({})
    now = new Date(now.getTime() + 60_000)
    onExpiry?.()
    expect(backgroundService.listSessions({})).toMatchObject({
      ok: true, data: [{ durationSeconds: 60, completed: true }]
    })
    backgroundService.dispose()
  })

  it('统计自然完成番茄数，并将提前结束时长计入总专注时长', () => {
    service.setDurations({ focusMinutes: 2, breakMinutes: 5 })
    service.start({})
    now = new Date(now.getTime() + 60_000)
    service.getState()
    service.start({})
    now = new Date(now.getTime() + 60_000)
    service.finish()
    expect(service.getStats({ asOfDate: '2026-10-30' })).toMatchObject({
      ok: true,
      data: { todayPomodoros: 1, todayMinutes: 2, totalPomodoros: 1, totalMinutes: 2 }
    })
  })

  it('按本机日期筛选午夜后开始的会话', () => {
    service.setDurations({ focusMinutes: 2, breakMinutes: 5 })
    now = new Date('2026-10-29T16:30:00.000Z')
    service.start({})
    now = new Date('2026-10-29T16:31:00.000Z')
    service.finish()

    expect(service.listSessions({ startDate: '2026-10-30', endDate: '2026-10-30' }))
      .toMatchObject({ ok: true, data: [{ startedAt: '2026-10-29T16:30:00.000Z' }] })
  })

  it('重启后保留暂停状态，不将关机时间计入专注时长', () => {
    const directory = mkdtempSync(join(tmpdir(), 'taskhelper-focus-paused-'))
    const filename = join(directory, 'taskhelper.sqlite')
    const firstDatabase = createAppDatabase(filename)
    const firstService = createFocusService(firstDatabase, {
      now: () => new Date(now), schedule: vi.fn(() => Symbol('timer')), cancel: vi.fn()
    })
    firstService.setDurations({ focusMinutes: 1, breakMinutes: 5 })
    firstService.start({})
    now = new Date(now.getTime() + 20_000)
    firstService.pause()
    firstService.dispose()
    firstDatabase.close()

    now = new Date(now.getTime() + 10 * 60_000)
    const reopened = createAppDatabase(filename)
    const recovered = createFocusService(reopened, {
      now: () => new Date(now), schedule: vi.fn(() => Symbol('timer')), cancel: vi.fn()
    })
    expect(recovered.getState()).toMatchObject({
      ok: true, data: { active: { status: 'paused', elapsedMs: 20_000, remainingMs: 40_000 } }
    })
    recovered.dispose()
    reopened.close()
    rmSync(directory, { recursive: true, force: true })
  })

  it('重启后恢复运行中的计时，并在错过结束时间后只结算一次', () => {
    const directory = mkdtempSync(join(tmpdir(), 'taskhelper-focus-'))
    const filename = join(directory, 'taskhelper.sqlite')
    const firstDatabase = createAppDatabase(filename)
    const firstService = createFocusService(firstDatabase, {
      now: () => new Date(now), schedule: vi.fn(() => Symbol('timer')), cancel: vi.fn()
    })
    firstService.setDurations({ focusMinutes: 1, breakMinutes: 5 })
    firstService.start({})
    firstService.dispose()
    firstDatabase.close()

    now = new Date(now.getTime() + 61_000)
    const reopened = createAppDatabase(filename)
    const recovered = createFocusService(reopened, {
      now: () => new Date(now), schedule: vi.fn(() => Symbol('timer')), cancel: vi.fn()
    })
    expect(recovered.getState()).toMatchObject({ ok: true, data: { active: null } })
    expect(recovered.listSessions({})).toMatchObject({ ok: true, data: [{ completed: true }] })
    expect(recovered.getState()).toMatchObject({ ok: true, data: { active: null } })
    expect(recovered.listSessions({})).toMatchObject({ ok: true, data: [{ completed: true }] })
    recovered.dispose()
    reopened.close()
    rmSync(directory, { recursive: true, force: true })
  })
})
