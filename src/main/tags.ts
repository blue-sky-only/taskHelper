import { randomUUID } from 'node:crypto'
import type Database from 'better-sqlite3'
import type { Tag } from '../shared/api'
import type { ErrorCode, Result } from './groups'

export interface TagService {
  list(): Result<Tag[]>
  create(input: { name: string; color: string }): Result<Tag>
  rename(input: { id: string; name: string }): Result<Tag>
  delete(input: { id: string }): Result<void>
  listForTask(input: { taskId: string }): Result<Tag[]>
  setForTask(input: { taskId: string; tagIds: string[] }): Result<Tag[]>
  listForTarget(input: { targetType: TagTargetType; targetId: string }): Result<Tag[]>
  setForTarget(input: {
    targetType: TagTargetType
    targetId: string
    tagIds: string[]
  }): Result<Tag[]>
}

export type TagTargetType = 'temporaryItem' | 'attachmentTask' | 'subtask'

const tagTargets: Record<
  TagTargetType,
  { table: string; targetTable: string; targetColumn: string; label: string }
> = {
  temporaryItem: {
    table: 'temporary_item_tags',
    targetTable: 'temporary_items',
    targetColumn: 'item_id',
    label: '临时事项'
  },
  attachmentTask: {
    table: 'attachment_task_tags',
    targetTable: 'attachment_tasks',
    targetColumn: 'task_id',
    label: '附件任务'
  },
  subtask: {
    table: 'attachment_subtask_tags',
    targetTable: 'attachment_subtasks',
    targetColumn: 'subtask_id',
    label: '子任务'
  }
}

function isTagTargetType(value: unknown): value is TagTargetType {
  return typeof value === 'string' && Object.hasOwn(tagTargets, value)
}

type TagRow = {
  id: string
  name: string
  color: string
  created_at: string
  updated_at: string
}

function toTag(row: TagRow): Tag {
  return {
    id: row.id,
    name: row.name,
    color: row.color,
    createdAt: row.created_at,
    updatedAt: row.updated_at
  }
}

function failure<T>(code: ErrorCode, message: string): Result<T> {
  return { ok: false, error: { code, message } }
}

const selectTag = 'SELECT id, name, color, created_at, updated_at FROM tags'

export function createTagService(database: Database.Database): TagService {
  function targetTags(targetType: TagTargetType, targetId: string): Tag[] {
    const target = tagTargets[targetType]
    return (
      database
        .prepare(
          `SELECT t.id, t.name, t.color, t.created_at, t.updated_at
           FROM tags t JOIN ${target.table} r ON r.tag_id = t.id
           WHERE r.${target.targetColumn} = ? ORDER BY t.name COLLATE NOCASE, t.id`
        )
        .all(targetId) as TagRow[]
    ).map(toTag)
  }

  function validateTarget(
    targetType: unknown,
    targetId: unknown
  ):
    | { targetType: TagTargetType; targetId: string; target: (typeof tagTargets)[TagTargetType] }
    | undefined {
    if (!isTagTargetType(targetType) || typeof targetId !== 'string' || !targetId.trim())
      return undefined
    const target = tagTargets[targetType]
    if (!database.prepare(`SELECT 1 FROM ${target.targetTable} WHERE id = ?`).get(targetId))
      return undefined
    return { targetType, targetId, target }
  }

  function setTargetTags(input: {
    targetType: unknown
    targetId: unknown
    tagIds: unknown
  }): Result<Tag[]> {
    if (
      !isTagTargetType(input?.targetType) ||
      typeof input?.targetId !== 'string' ||
      !input.targetId.trim() ||
      !Array.isArray(input?.tagIds) ||
      input.tagIds.some((id) => typeof id !== 'string' || !id.trim()) ||
      new Set(input.tagIds).size !== input.tagIds.length
    ) {
      return failure('VALIDATION', '请选择有效的任务分类标签。')
    }
    const resolved = validateTarget(input.targetType, input.targetId)
    if (!resolved) return failure('NOT_FOUND', '找不到这个任务。')
    if (input.tagIds.length > 0) {
      const placeholders = input.tagIds.map(() => '?').join(', ')
      const count = database
        .prepare(`SELECT COUNT(*) AS count FROM tags WHERE id IN (${placeholders})`)
        .get(...input.tagIds) as { count: number }
      if (count.count !== input.tagIds.length)
        return failure('NOT_FOUND', '所选标签中包含已删除的标签。')
    }
    const { target, targetId, targetType } = resolved
    database.transaction(() => {
      database.prepare(`DELETE FROM ${target.table} WHERE ${target.targetColumn} = ?`).run(targetId)
      const insert = database.prepare(
        `INSERT INTO ${target.table} (${target.targetColumn}, tag_id) VALUES (?, ?)`
      )
      for (const tagId of input.tagIds as string[]) insert.run(targetId, tagId)
    })()
    return { ok: true, data: targetTags(targetType, targetId) }
  }

  return {
    list(): Result<Tag[]> {
      const rows = database
        .prepare(`${selectTag} ORDER BY name COLLATE NOCASE, id`)
        .all() as TagRow[]
      return { ok: true, data: rows.map(toTag) }
    },

    create(input): Result<Tag> {
      const name = typeof input?.name === 'string' ? input.name.trim() : ''
      const color = typeof input?.color === 'string' ? input.color.trim() : ''
      if (!name || name.length > 40 || !/^#[0-9a-fA-F]{6}$/.test(color))
        return failure('VALIDATION', '请填写不超过 40 个字符的标签名称并选择有效颜色。')
      const timestamp = new Date().toISOString()
      const tag: Tag = {
        id: randomUUID(),
        name,
        color: color.toUpperCase(),
        createdAt: timestamp,
        updatedAt: timestamp
      }
      try {
        database
          .prepare(
            'INSERT INTO tags (id, name, color, created_at, updated_at) VALUES (?, ?, ?, ?, ?)'
          )
          .run(tag.id, tag.name, tag.color, timestamp, timestamp)
      } catch {
        return failure('CONFLICT', '已有同名标签，请换一个名称。')
      }
      return { ok: true, data: tag }
    },

    rename(input): Result<Tag> {
      const name = typeof input?.name === 'string' ? input.name.trim() : ''
      if (typeof input?.id !== 'string' || !input.id.trim() || !name || name.length > 40)
        return failure('VALIDATION', '请填写有效的标签名称。')
      const existing = database.prepare(`${selectTag} WHERE id = ?`).get(input.id) as
        TagRow | undefined
      if (!existing) return failure('NOT_FOUND', '找不到这个标签。')
      try {
        database
          .prepare('UPDATE tags SET name = ?, updated_at = ? WHERE id = ?')
          .run(name, new Date().toISOString(), input.id)
      } catch {
        return failure('CONFLICT', '已有同名标签，请换一个名称。')
      }
      const updated = database.prepare(`${selectTag} WHERE id = ?`).get(input.id) as
        TagRow | undefined
      return updated
        ? { ok: true, data: toTag(updated) }
        : failure('INTERNAL', '标签改名后无法读取。')
    },

    delete(input): Result<void> {
      if (typeof input?.id !== 'string' || !input.id.trim())
        return failure('VALIDATION', '请选择要删除的标签。')
      const deleted = database.prepare('DELETE FROM tags WHERE id = ?').run(input.id)
      return deleted.changes > 0
        ? { ok: true, data: undefined }
        : failure('NOT_FOUND', '找不到这个标签。')
    },

    listForTask(input): Result<Tag[]> {
      if (typeof input?.taskId !== 'string' || !input.taskId.trim())
        return failure('VALIDATION', '请选择一个附件任务。')
      if (!database.prepare('SELECT 1 FROM attachment_tasks WHERE id = ?').get(input.taskId))
        return failure('NOT_FOUND', '找不到这个附件任务。')
      return { ok: true, data: targetTags('attachmentTask', input.taskId) }
    },

    setForTask(input): Result<Tag[]> {
      if (typeof input?.taskId !== 'string' || !input.taskId.trim())
        return failure('VALIDATION', '请选择有效的附件任务标签。')
      if (!database.prepare('SELECT 1 FROM attachment_tasks WHERE id = ?').get(input.taskId))
        return failure('NOT_FOUND', '找不到这个附件任务。')
      const result = setTargetTags({
        targetType: 'attachmentTask',
        targetId: input.taskId,
        tagIds: input.tagIds
      })
      if (!result.ok && result.error.code === 'VALIDATION')
        return failure('VALIDATION', '请选择有效的附件任务标签。')
      if (!result.ok && result.error.code === 'NOT_FOUND')
        return failure('NOT_FOUND', '找不到这个附件任务或标签。')
      return result
    },

    listForTarget(input): Result<Tag[]> {
      if (
        !isTagTargetType(input?.targetType) ||
        typeof input.targetId !== 'string' ||
        !input.targetId.trim()
      )
        return failure('VALIDATION', '请选择有效的任务对象。')
      if (!validateTarget(input.targetType, input.targetId))
        return failure('NOT_FOUND', '找不到这个任务。')
      return { ok: true, data: targetTags(input.targetType, input.targetId) }
    },

    setForTarget(input): Result<Tag[]> {
      return setTargetTags(input)
    }
  }
}
