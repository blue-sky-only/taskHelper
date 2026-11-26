import { randomUUID } from 'node:crypto'
import type Database from 'better-sqlite3'

export type ErrorCode =
  | 'VALIDATION'
  | 'NOT_FOUND'
  | 'GROUP_NOT_EMPTY'
  | 'NOT_READY'
  | 'ROOT_NOT_SET'
  | 'CONFLICT'
  | 'INTERNAL'

export type Result<T> =
  | { ok: true; data: T; warning?: string }
  | { ok: false; error: { code: ErrorCode; message: string } }

export interface Group {
  id: string
  name: string
  createdAt: string
  updatedAt: string
}

/** 带未完成数量的分组，用于侧边栏显示分组内待办规模。 */
export interface GroupWithCount extends Group {
  /** 未完成的临时事项与附件任务数量，已完成与已归档不计入。 */
  pendingCount: number
}

export interface GroupService {
  list(): Result<Group[]>
  listWithCounts(): Result<GroupWithCount[]>
  reorder(input: { orderedIds: string[] }): Result<void>
  create(input: { name: string }): Result<Group>
  rename(input: { id: string; name: string }): Result<Group>
  delete(input: { id: string }): Result<void>
}

function toGroup(row: { id: string; name: string; created_at: string; updated_at: string }): Group {
  return {
    id: row.id,
    name: row.name,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

export function createGroupService(database: Database.Database): GroupService {
  function getGroup(id: string): Group | undefined {
    const row = database
      .prepare('SELECT id, name, created_at, updated_at FROM groups WHERE id = ?')
      .get(id) as { id: string; name: string; created_at: string; updated_at: string } | undefined
    return row ? toGroup(row) : undefined
  }

  function normalizeName(name: unknown): string | undefined {
    if (typeof name !== 'string') return undefined
    const normalized = name.trim()
    return normalized.length > 0 ? normalized : undefined
  }

  return {
    list(): Result<Group[]> {
      const rows = database
        .prepare('SELECT id, name, created_at, updated_at FROM groups ORDER BY sort_order, created_at, id')
        .all() as Array<{ id: string; name: string; created_at: string; updated_at: string }>
      return { ok: true, data: rows.map(toGroup) }
    },

    listWithCounts(): Result<GroupWithCount[]> {
      const rows = database
        .prepare(
          `SELECT g.id, g.name, g.created_at, g.updated_at,
             (SELECT COUNT(*) FROM temporary_items
                WHERE group_id = g.id AND completed_at IS NULL) +
             (SELECT COUNT(*) FROM attachment_tasks
                WHERE group_id = g.id AND completed_at IS NULL AND archived_at IS NULL)
               AS pending_count
           FROM groups g
           ORDER BY g.sort_order, g.created_at, g.id`
        )
        .all() as Array<{
        id: string
        name: string
        created_at: string
        updated_at: string
        pending_count: number
      }>
      return {
        ok: true,
        data: rows.map((row) => ({ ...toGroup(row), pendingCount: row.pending_count }))
      }
    },

    reorder(input): Result<void> {
      if (!Array.isArray(input?.orderedIds) || input.orderedIds.some((id) => typeof id !== 'string')) {
        return { ok: false, error: { code: 'VALIDATION', message: '分组顺序无效。' } }
      }
      const current = database.prepare('SELECT id FROM groups').all() as Array<{ id: string }>
      const ids = input.orderedIds
      if (
        new Set(ids).size !== ids.length ||
        ids.length !== current.length ||
        current.some(({ id }) => !ids.includes(id))
      ) {
        return { ok: false, error: { code: 'VALIDATION', message: '分组顺序已变化，请刷新后重试。' } }
      }
      database.transaction(() => {
        const update = database.prepare('UPDATE groups SET sort_order = ? WHERE id = ?')
        ids.forEach((id, index) => update.run(index, id))
      })()
      return { ok: true, data: undefined }
    },

    create(input: { name: string }): Result<Group> {
      const name = normalizeName(input?.name)
      if (!name) return { ok: false, error: { code: 'VALIDATION', message: '请输入分组名称。' } }

      const timestamp = new Date().toISOString()
      const group = { id: randomUUID(), name, createdAt: timestamp, updatedAt: timestamp }
      database
        .prepare(
          'INSERT INTO groups (id, name, created_at, updated_at, sort_order) VALUES (?, ?, ?, ?, COALESCE((SELECT MAX(sort_order) + 1 FROM groups), 0))'
        )
        .run(group.id, group.name, group.createdAt, group.updatedAt)
      return { ok: true, data: group }
    },

    rename(input: { id: string; name: string }): Result<Group> {
      const name = normalizeName(input?.name)
      if (!name) return { ok: false, error: { code: 'VALIDATION', message: '请输入分组名称。' } }
      if (typeof input?.id !== 'string' || !input.id.trim()) {
        return { ok: false, error: { code: 'VALIDATION', message: '请选择要重命名的分组。' } }
      }
      if (!getGroup(input.id))
        return { ok: false, error: { code: 'NOT_FOUND', message: '找不到这个分组。' } }

      database
        .prepare('UPDATE groups SET name = ?, updated_at = ? WHERE id = ?')
        .run(name, new Date().toISOString(), input.id)
      const group = getGroup(input.id)
      if (!group) return { ok: false, error: { code: 'INTERNAL', message: '分组更新后无法读取。' } }
      return { ok: true, data: group }
    },

    delete(input: { id: string }): Result<void> {
      if (typeof input?.id !== 'string' || !input.id.trim()) {
        return { ok: false, error: { code: 'VALIDATION', message: '请选择要删除的分组。' } }
      }
      if (!getGroup(input.id))
        return { ok: false, error: { code: 'NOT_FOUND', message: '找不到这个分组。' } }

      const item = database
        .prepare(
          `SELECT 1 FROM temporary_items WHERE group_id = ?
           UNION ALL
           SELECT 1 FROM attachment_tasks WHERE group_id = ?
           LIMIT 1`
        )
        .get(input.id, input.id)
      if (item) {
        return { ok: false, error: { code: 'GROUP_NOT_EMPTY', message: '请先删除分组中的事项。' } }
      }

      database.prepare('DELETE FROM groups WHERE id = ?').run(input.id)
      return { ok: true, data: undefined }
    }
  }
}
