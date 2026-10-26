import type Database from 'better-sqlite3'
import { isAbsolute } from 'node:path'
import type { AppSettings, ThemePreference } from '../shared/api'
import type { ErrorCode, Result } from './groups'

export interface SettingsService {
  get(): Result<AppSettings>
  setLaunchAtLogin(input: { enabled: boolean }): Result<AppSettings>
  setLastSelectedGroup(input: { groupId: string | null }): Result<AppSettings>
  setTheme(input: { theme: ThemePreference }): Result<AppSettings>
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
      const theme = database.prepare("SELECT value FROM settings WHERE key = 'theme'").get() as
        { value: string } | undefined
      const groupExists = selectedGroup
        ? database.prepare('SELECT 1 FROM groups WHERE id = ?').get(selectedGroup.value)
        : false
      return {
        ok: true,
        data: {
          launchAtLogin: row?.value === 'true',
          lastSelectedGroupId: groupExists ? (selectedGroup?.value ?? null) : null,
          attachmentRootDirectory:
            attachmentRoot && isAbsolute(attachmentRoot.value) ? attachmentRoot.value : null,
          theme: isThemePreference(theme?.value) ? theme.value : 'system'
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

    setTheme(input): Result<AppSettings> {
      if (!isThemePreference(input?.theme)) {
        return failure('VALIDATION', '请选择跟随系统、浅色或深色外观。')
      }
      database
        .prepare(
          `
        INSERT INTO settings (key, value) VALUES ('theme', ?)
        ON CONFLICT(key) DO UPDATE SET value = excluded.value
      `
        )
        .run(input.theme)
      return this.get()
    }
  }
}

function isThemePreference(value: unknown): value is ThemePreference {
  return value === 'system' || value === 'light' || value === 'dark'
}
