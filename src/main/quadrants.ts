import type Database from 'better-sqlite3'
import type { Quadrant, QuadrantEntry, TaskTargetType, Tag } from '../shared/api'
import { createTagService } from './tags'
import type { ErrorCode, Result } from './groups'

export interface QuadrantService {
  list(input?: {
    groupId?: string
    targetType?: TaskTargetType
    tagId?: string
  }): Result<QuadrantEntry[]>
  set(input: {
    targetType: TaskTargetType
    targetId: string
    quadrant: Quadrant | null
  }): Result<void>
}

const quadrantValues: Quadrant[] = [
  'urgentImportant',
  'importantNotUrgent',
  'notImportantUrgent',
  'notImportantNotUrgent'
]

const targetMetadata: Record<
  TaskTargetType,
  { table: string; tagTable: string; tagColumn: string; title: string }
> = {
  temporaryItem: {
    table: 'temporary_items',
    tagTable: 'temporary_item_tags',
    tagColumn: 'item_id',
    title: '临时事项'
  },
  attachmentTask: {
    table: 'attachment_tasks',
    tagTable: 'attachment_task_tags',
    tagColumn: 'task_id',
    title: '附件任务'
  },
  subtask: {
    table: 'attachment_subtasks',
    tagTable: 'attachment_subtask_tags',
    tagColumn: 'subtask_id',
    title: '子任务'
  }
}

function isTargetType(value: unknown): value is TaskTargetType {
  return typeof value === 'string' && Object.hasOwn(targetMetadata, value)
}

function isQuadrant(value: unknown): value is Quadrant {
  return typeof value === 'string' && quadrantValues.includes(value as Quadrant)
}

function failure<T>(code: ErrorCode, message: string): Result<T> {
  return { ok: false, error: { code, message } }
}

interface EntryRow {
  id: string
  group_id: string
  group_name: string
  title: string
  target_type: TaskTargetType
  due_at: string
  completed_at: string | null
  quadrant: Quadrant
  parent_task_id: string | null
  parent_task_title: string | null
}

function toEntry(row: EntryRow, tags: Tag[]): QuadrantEntry {
  return {
    id: row.id,
    groupId: row.group_id,
    groupName: row.group_name,
    title: row.title,
    targetType: row.target_type,
    dueAt: row.due_at,
    completedAt: row.completed_at,
    quadrant: row.quadrant,
    tags,
    ...(row.target_type === 'subtask'
      ? {
          parentTaskId: row.parent_task_id ?? undefined,
          parentTaskTitle: row.parent_task_title ?? undefined
        }
      : {})
  }
}

export function createQuadrantService(database: Database.Database): QuadrantService {
  const tags = createTagService(database)

  function list(
    input: {
      groupId?: string
      targetType?: TaskTargetType
      tagId?: string
    } = {}
  ): Result<QuadrantEntry[]> {
    if (
      (input.groupId !== undefined &&
        (typeof input.groupId !== 'string' || !input.groupId.trim())) ||
      (input.targetType !== undefined && !isTargetType(input.targetType)) ||
      (input.tagId !== undefined && (typeof input.tagId !== 'string' || !input.tagId.trim()))
    )
      return failure('VALIDATION', '四象限筛选条件无效。')
    if (input.groupId && !database.prepare('SELECT 1 FROM groups WHERE id = ?').get(input.groupId))
      return failure('NOT_FOUND', '找不到这个分组。')
    if (input.tagId && !database.prepare('SELECT 1 FROM tags WHERE id = ?').get(input.tagId))
      return failure('NOT_FOUND', '找不到这个分类标签。')

    const types = input.targetType
      ? [input.targetType]
      : (Object.keys(targetMetadata) as TaskTargetType[])
    const entries: EntryRow[] = []
    for (const type of types) {
      const groupFilter = input.groupId ? 'AND group_id = ?' : ''
      const tagFilter = input.tagId
        ? `AND EXISTS (SELECT 1 FROM ${targetMetadata[type].tagTable} target_tags
            WHERE target_tags.${targetMetadata[type].tagColumn} = target.id AND target_tags.tag_id = ?)`
        : ''
      const bind = [
        ...(input.groupId ? [input.groupId] : []),
        ...(input.tagId ? [input.tagId] : [])
      ]
      const select = (query: string): EntryRow[] =>
        database.prepare(query).all(...bind) as EntryRow[]
      if (type === 'temporaryItem') {
        entries.push(
          ...select(`SELECT target.id, target.group_id, groups.name AS group_name, target.title,
            'temporaryItem' AS target_type, target.due_at, target.completed_at, target.quadrant,
            NULL AS parent_task_id, NULL AS parent_task_title
            FROM temporary_items AS target INNER JOIN groups ON groups.id = target.group_id
            WHERE target.quadrant IS NOT NULL AND target.completed_at IS NULL
              ${groupFilter.replaceAll('group_id', 'target.group_id')} ${tagFilter}`)
        )
      } else if (type === 'attachmentTask') {
        entries.push(
          ...select(`SELECT target.id, target.group_id, groups.name AS group_name, target.title,
            'attachmentTask' AS target_type, target.due_at, target.completed_at, target.quadrant,
            NULL AS parent_task_id, NULL AS parent_task_title
            FROM attachment_tasks AS target INNER JOIN groups ON groups.id = target.group_id
            WHERE target.quadrant IS NOT NULL AND target.completed_at IS NULL
              AND target.archived_at IS NULL ${groupFilter.replaceAll('group_id', 'target.group_id')} ${tagFilter}`)
        )
      } else {
        entries.push(
          ...select(`SELECT target.id, task.group_id, groups.name AS group_name, target.title,
            'subtask' AS target_type, target.due_at, target.completed_at, target.quadrant,
            task.id AS parent_task_id, task.title AS parent_task_title
            FROM attachment_subtasks AS target
            INNER JOIN attachment_tasks AS task ON task.id = target.task_id
            INNER JOIN groups ON groups.id = task.group_id
            WHERE target.quadrant IS NOT NULL AND target.completed_at IS NULL
              AND task.archived_at IS NULL ${input.groupId ? 'AND task.group_id = ?' : ''} ${tagFilter}`)
        )
      }
    }

    entries.sort(
      (left, right) =>
        quadrantValues.indexOf(left.quadrant) - quadrantValues.indexOf(right.quadrant) ||
        left.group_name.localeCompare(right.group_name) ||
        left.due_at.localeCompare(right.due_at) ||
        left.title.localeCompare(right.title) ||
        left.id.localeCompare(right.id)
    )
    return {
      ok: true,
      data: entries.map((row) => {
        const targetTags = tags.listForTarget({ targetType: row.target_type, targetId: row.id })
        return toEntry(row, targetTags.ok ? targetTags.data : [])
      })
    }
  }

  function set(input: {
    targetType: TaskTargetType
    targetId: string
    quadrant: Quadrant | null
  }): Result<void> {
    if (
      !isTargetType(input?.targetType) ||
      typeof input.targetId !== 'string' ||
      !input.targetId.trim() ||
      (input.quadrant !== null && !isQuadrant(input.quadrant))
    )
      return failure('VALIDATION', '请选择有效的任务和四象限分类。')

    const type = input.targetType
    const target = targetMetadata[type]
    const existing =
      type === 'subtask'
        ? (database
            .prepare(
              `SELECT target.completed_at, task.archived_at
              FROM ${target.table} target
              INNER JOIN attachment_tasks task ON task.id = target.task_id
              WHERE target.id = ?`
            )
            .get(input.targetId) as
            { completed_at: string | null; archived_at: string | null } | undefined)
        : (database
            .prepare(
              `SELECT completed_at, ${type === 'attachmentTask' ? 'archived_at' : 'NULL AS archived_at'}
              FROM ${target.table} WHERE id = ?`
            )
            .get(input.targetId) as
            { completed_at: string | null; archived_at: string | null } | undefined)
    if (!existing) return failure('NOT_FOUND', `找不到这个${target.title}。`)
    if (existing.completed_at || existing.archived_at)
      return failure('CONFLICT', '已完成或已归档的任务不能切换四象限。')

    database
      .prepare(`UPDATE ${target.table} SET quadrant = ?, updated_at = ? WHERE id = ?`)
      .run(input.quadrant, new Date().toISOString(), input.targetId)
    return { ok: true, data: undefined }
  }

  return { list, set }
}
