import type Database from 'better-sqlite3'
import { isAbsolute } from 'node:path'
import type { AppSettings } from '../shared/api'
import type { ErrorCode, Result } from './groups'

export interface SettingsService {
  get(): Result<AppSettings>
  setLaunchAtLogin(input: { enabled: boolean }): Result<AppSettings>
  setLastSelectedGroup(input: { groupId: string | null }): Result<AppSettings>
  setAttachmentRootDirectory(input: { path: string | null }): Result<AppSettings>
}

function failure<T>(code: ErrorCode, message: string): Result<T> {
  return { ok: false, error: { code, message } }
}

export function createSettingsService(database: Database.Database): SettingsService {
  return {
    get(): Result<AppSettings> {
      const row = database
        .prepare("SELECT value FROM settings WHERE key = 'launchAtLogin'")
        .get() as { value: string } | undefined
      const selectedGroup = database
        .prepare("SELECT value FROM settings WHERE key = 'lastSelectedGroupId'")
        .get() as { value: string } | undefined
      const attachmentRoot = database
        .prepare("SELECT value FROM settings WHERE key = 'attachmentRootDirectory'")
        .get() as { value: string } | undefined
      const groupExists = selectedGroup
        ? database.prepare('SELECT 1 FROM groups WHERE id = ?').get(selectedGroup.value)
        : false
      return {
        ok: true,
        data: {
          launchAtLogin: row?.value === 'true',
          lastSelectedGroupId: groupExists ? (selectedGroup?.value ?? null) : null,
          attachmentRootDirectory:
            attachmentRoot && isAbsolute(attachmentRoot.value) ? attachmentRoot.value : null
        }
      }
    },

    setLaunchAtLogin(input): Result<AppSettings> {
      if (typeof input?.enabled !== 'boolean')
        return failure('VALIDATION', '请选择是否在登录时启动。')
      database
        .prepare(
          `
        INSERT INTO settings (key, value) VALUES ('launchAtLogin', ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `
        )
        .run(String(input.enabled))
      return this.get()
    },

    setLastSelectedGroup(input): Result<AppSettings> {
      if (input?.groupId !== null && typeof input?.groupId !== 'string') {
        return failure('VALIDATION', '请选择有效的分组。')
      }
      if (
        input.groupId !== null &&
        !database.prepare('SELECT 1 FROM groups WHERE id = ?').get(input.groupId)
      ) {
        return failure('NOT_FOUND', '找不到这个分组。')
      }
      if (input.groupId === null) {
        database.prepare("DELETE FROM settings WHERE key = 'lastSelectedGroupId'").run()
      } else {
        database
          .prepare(
            `
          INSERT INTO settings (key, value) VALUES ('lastSelectedGroupId', ?)
          ON CONFLICT(key) DO UPDATE SET value = excluded.value
        `
          )
          .run(input.groupId)
      }
      return this.get()
    },

    setAttachmentRootDirectory(input): Result<AppSettings> {
      if (
        input?.path !== null &&
        (typeof input?.path !== 'string' || !input.path.trim() || !isAbsolute(input.path))
      ) {
        return failure('VALIDATION', '请选择有效的附件根目录。')
      }
      if (input.path === null) {
        database.prepare("DELETE FROM settings WHERE key = 'attachmentRootDirectory'").run()
      } else {
        database
          .prepare(
            `INSERT INTO settings (key, value) VALUES ('attachmentRootDirectory', ?)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value`
          )
          .run(input.path)
      }
      return this.get()
    }
  }
}
