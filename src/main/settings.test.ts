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
      data: {
        launchAtLogin: false,
        lastSelectedGroupId: null,
        attachmentRootDirectory: null,
        theme: 'system'
      }
    })
  })

  it('保存主题偏好并在再次读取时保留', () => {
    expect(settings.setTheme({ theme: 'dark' })).toMatchObject({
      ok: true,
      data: { theme: 'dark' }
    })
    expect(settings.get()).toMatchObject({ ok: true, data: { theme: 'dark' } })
  })

  it('拒绝不支持的主题名称', () => {
    expect(settings.setTheme({ theme: 'sepia' as 'system' })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' }
    })
  })

  it('保存登录启动选项并在再次读取时保留', () => {
    expect(settings.setLaunchAtLogin({ enabled: true })).toEqual({
      ok: true,
      data: {
        launchAtLogin: true,
        lastSelectedGroupId: null,
        attachmentRootDirectory: null,
        theme: 'system'
      }
    })
    expect(settings.get()).toEqual({
      ok: true,
      data: {
        launchAtLogin: true,
        lastSelectedGroupId: null,
        attachmentRootDirectory: null,
        theme: 'system'
      }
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
})
