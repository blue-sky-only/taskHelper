import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createAppDatabase } from './database'
import { createGroupService } from './groups'
import { createTemporaryItemService } from './temporary-items'

describe('本机 SQLite 持久化', () => {
  let directory: string | undefined

  afterEach(() => {
    if (directory) rmSync(directory, { recursive: true, force: true })
    directory = undefined
  })

  it('关闭并重新打开数据库后保留分组与临时事项', () => {
    directory = mkdtempSync(join(tmpdir(), 'taskhelper-'))
    const filename = join(directory, 'taskhelper.sqlite')
    const firstRun = createAppDatabase(filename)
    const group = createGroupService(firstRun).create({ name: '本机资料' })
    if (!group.ok) throw new Error('有效分组应创建成功')
    const item = createTemporaryItemService(firstRun).create({
      groupId: group.data.id,
      title: '重启后继续处理',
      dueAt: '2026-10-29T09:00:00.000Z',
      reminderAt: null
    })
    if (!item.ok) throw new Error('有效事项应创建成功')
    firstRun.close()

    const secondRun = createAppDatabase(filename)
    expect(createGroupService(secondRun).list()).toMatchObject({
      ok: true,
      data: [{ id: group.data.id, name: '本机资料' }]
    })
    expect(createTemporaryItemService(secondRun).list({ groupId: group.data.id })).toMatchObject({
      ok: true,
      data: [{ id: item.data.id, title: '重启后继续处理' }]
    })
    secondRun.close()
  })
})
