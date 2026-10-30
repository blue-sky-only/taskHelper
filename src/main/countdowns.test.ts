import Database from 'better-sqlite3'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createAppDatabase } from './database'
import { createCountdownService } from './countdowns'

describe('倒数日事件', () => {
  let database: Database.Database
  let countdowns: ReturnType<typeof createCountdownService>

  beforeEach(() => {
    database = createAppDatabase(':memory:')
    countdowns = createCountdownService(database)
  })

  afterEach(() => database.close())

  it('创建事件并按顺序返回，新增事件追加在末尾', () => {
    const first = countdowns.create({
      title: '生日',
      targetDate: '2026-12-01',
      yearly: true,
      note: '家人生日',
      style: 'ocean'
    })
    const second = countdowns.create({
      title: '旅行',
      targetDate: '2027-01-01',
      yearly: false,
      note: '',
      style: 'sunrise'
    })

    expect(first).toMatchObject({ ok: true, data: { title: '生日', yearly: true, style: 'ocean' } })
    expect(second).toMatchObject({ ok: true, data: { title: '旅行', sortOrder: 1 } })
    expect(countdowns.list()).toMatchObject({ ok: true, data: [{ title: '生日' }, { title: '旅行' }] })
  })

  it('拒绝空名称、非法日期和未知卡片样式', () => {
    expect(countdowns.create({ title: ' ', targetDate: '2026-10-30', yearly: false, style: 'ocean' })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' }
    })
    expect(countdowns.create({ title: '事件', targetDate: '2026-02-30', yearly: false, style: 'ocean' })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' }
    })
    expect(countdowns.create({ title: '事件', targetDate: '2026-10-30', yearly: false, style: 'unknown' as never })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' }
    })
  })

  it('编辑事件并校验完整排序列表', () => {
    const first = countdowns.create({ title: '一', targetDate: '2026-12-01', yearly: false, style: 'ocean' })
    const second = countdowns.create({ title: '二', targetDate: '2026-12-02', yearly: false, style: 'sunrise' })
    if (!first.ok || !second.ok) throw new Error('测试事件应创建成功')

    expect(countdowns.update({ id: first.data.id, title: '生日', targetDate: '2026-12-03', yearly: true, note: '备注', style: 'forest' }))
      .toMatchObject({ ok: true, data: { title: '生日', targetDate: '2026-12-03', yearly: true } })
    expect(countdowns.reorder({ orderedIds: [second.data.id, first.data.id] })).toEqual({ ok: true, data: undefined })
    expect(countdowns.list()).toMatchObject({ ok: true, data: [{ id: second.data.id }, { id: first.data.id }] })
    expect(countdowns.reorder({ orderedIds: [first.data.id] })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' }
    })
  })

  it('删除事件后从列表移除', () => {
    const created = countdowns.create({ title: '旅行', targetDate: '2026-12-01', yearly: false, style: 'ocean' })
    if (!created.ok) throw new Error('测试事件应创建成功')
    expect(countdowns.delete({ id: created.data.id })).toEqual({ ok: true, data: undefined })
    expect(countdowns.list()).toEqual({ ok: true, data: [] })
  })

  it('关闭并重新打开数据库后保留事件和排序', () => {
    const directory = mkdtempSync(join(tmpdir(), 'taskhelper-countdowns-'))
    const filename = join(directory, 'taskhelper.sqlite')
    try {
      const firstDatabase = createAppDatabase(filename)
      const firstService = createCountdownService(firstDatabase)
      const first = firstService.create({ title: '生日', targetDate: '2026-12-01', yearly: true, style: 'ocean' })
      const second = firstService.create({ title: '旅行', targetDate: '2027-01-01', yearly: false, style: 'plum' })
      if (!first.ok || !second.ok) throw new Error('倒数日应创建成功')
      firstService.reorder({ orderedIds: [second.data.id, first.data.id] })
      firstDatabase.close()

      const secondDatabase = createAppDatabase(filename)
      expect(createCountdownService(secondDatabase).list()).toMatchObject({
        ok: true,
        data: [{ id: second.data.id }, { id: first.data.id }]
      })
      secondDatabase.close()
    } finally {
      rmSync(directory, { recursive: true, force: true })
    }
  })
})
