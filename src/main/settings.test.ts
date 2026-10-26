import Database from 'better-sqlite3'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createAppDatabase } from './database'
import { createGroupService } from './groups'
import { createSettingsService } from './settings'

describe('应用设置', () => {
  let database: Database.Database
  let settings: ReturnType<typeof createSettingsService>

  beforeEach(() => {
    database = createAppDatabase(':memory:')
    settings = createSettingsService(database)
  })

  afterEach(() => database.close())

  it('首次读取时默认关闭登录启动', () => {
    expect(settings.get()).toEqual({
      ok: true,
      data: { launchAtLogin: false, lastSelectedGroupId: null, attachmentRootDirectory: null }
    })
  })

  it('保存登录启动选项并在再次读取时保留', () => {
    expect(settings.setLaunchAtLogin({ enabled: true })).toEqual({
      ok: true,
      data: { launchAtLogin: true, lastSelectedGroupId: null, attachmentRootDirectory: null }
    })
    expect(settings.get()).toEqual({
      ok: true,
      data: { launchAtLogin: true, lastSelectedGroupId: null, attachmentRootDirectory: null }
    })
  })

  it('记住最后打开的分组，并在读取设置时返回', () => {
    const group = createGroupService(database).create({ name: '常用分组' })
    if (!group.ok) throw new Error('有效分组应创建成功')

    expect(settings.setLastSelectedGroup({ groupId: group.data.id })).toMatchObject({
      ok: true,
      data: { lastSelectedGroupId: group.data.id }
    })
    expect(settings.get()).toMatchObject({ ok: true, data: { lastSelectedGroupId: group.data.id } })
  })

  it('拒绝记住不存在的分组', () => {
    expect(settings.setLastSelectedGroup({ groupId: 'missing' })).toMatchObject({
      ok: false,
      error: { code: 'NOT_FOUND' }
    })
  })

  it('保存附件根目录并在后续读取中保留', () => {
    expect(settings.setAttachmentRootDirectory({ path: '/tmp/任务资料' })).toMatchObject({
      ok: true,
      data: { attachmentRootDirectory: '/tmp/任务资料' }
    })
    expect(settings.get()).toMatchObject({
      ok: true,
      data: { attachmentRootDirectory: '/tmp/任务资料' }
    })
  })

  it('拒绝无效的附件根目录路径', () => {
    expect(settings.setAttachmentRootDirectory({ path: 'relative/folder' })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' }
    })
  })
})
