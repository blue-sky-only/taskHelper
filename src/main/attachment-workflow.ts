import { randomUUID } from 'node:crypto'
import type Database from 'better-sqlite3'
import type {
  AttachmentSubtask,
  AttachmentSubtaskInput,
  AttachmentTask,
  AttachmentTaskInput,
  Quadrant
} from '../shared/api'
import { createAttachmentStorageService } from './attachment-storage'
import { createAttachmentSubtaskService } from './attachment-subtasks'
import { createAttachmentTaskService } from './attachment-tasks'
import { createQuadrantService } from './quadrants'
import { createTagService } from './tags'
import { createTemporaryItemService } from './temporary-items'
import type { ErrorCode, Result } from './groups'

export interface TemporaryItemConversionInput {
  itemId: string
  title: string
  dueAt: string
  reminderAt: string | null
  tagIds: string[]
  quadrant: Quadrant | null
}

export interface AttachmentWorkflow {
  list(input: { groupId: string; includeArchived?: boolean }): Result<AttachmentTask[]>
  reorder(input: { groupId: string; orderedIds: string[] }): Result<void>
  get(input: { id: string }): Result<AttachmentTask>
  create(input: AttachmentTaskInput): Promise<Result<AttachmentTask>>
  convertTemporaryItem(input: TemporaryItemConversionInput): Promise<Result<AttachmentTask>>
  update(input: Omit<AttachmentTaskInput, 'groupId'> & { id: string }): Result<AttachmentTask>
  setCompleted(input: { id: string; completed: boolean }): Result<AttachmentTask>
  archive(input: { id: string }): Result<AttachmentTask>
  restore(input: { id: string }): Result<AttachmentTask>
  subtasks: {
    list(input: { taskId: string }): Result<AttachmentSubtask[]>
    create(input: AttachmentSubtaskInput): Result<AttachmentSubtask>
    update(
      input: Omit<AttachmentSubtaskInput, 'taskId'> & { id: string }
    ): Result<AttachmentSubtask>
    setCompleted(input: { id: string; completed: boolean }): Result<AttachmentSubtask>
    delete(input: { id: string }): Result<void>
  }
}

export function createAttachmentWorkflow(database: Database.Database): AttachmentWorkflow
export function createAttachmentWorkflow(
  database: Database.Database,
  storage: ReturnType<typeof createAttachmentStorageService>
): AttachmentWorkflow
export function createAttachmentWorkflow(
  database: Database.Database,
  storage = createAttachmentStorageService(database)
): AttachmentWorkflow {
  const tasks = createAttachmentTaskService(database)
  const subtasks = createAttachmentSubtaskService(database)
  const items = createTemporaryItemService(database)
  const tags = createTagService(database)
  const quadrants = createQuadrantService(database)

  function failure<T>(code: ErrorCode, message: string): Result<T> {
    return { ok: false, error: { code, message } }
  }

  class ConversionError extends Error {
    constructor(readonly result: Result<never>) {
      super(result.ok ? '' : result.error.message)
    }
  }

  async function convertTemporaryItem(
    input: TemporaryItemConversionInput
  ): Promise<Result<AttachmentTask>> {
    const validQuadrants: Quadrant[] = [
      'urgentImportant',
      'importantNotUrgent',
      'notImportantUrgent',
      'notImportantNotUrgent'
    ]
    if (
      typeof input?.itemId !== 'string' ||
      !input.itemId.trim() ||
      typeof input.title !== 'string' ||
      !input.title.trim() ||
      !Array.isArray(input.tagIds) ||
      input.tagIds.some((id) => typeof id !== 'string') ||
      new Set(input.tagIds).size !== input.tagIds.length ||
      (input.quadrant !== null && !validQuadrants.includes(input.quadrant))
    )
      return failure('VALIDATION', '临时事项转换信息无效。')

    const source = database
      .prepare('SELECT group_id, completed_at FROM temporary_items WHERE id = ?')
      .get(input.itemId) as { group_id: string; completed_at: string | null } | undefined
    if (!source) return failure('NOT_FOUND', '找不到这个临时事项。')
    if (source.completed_at) return failure('NOT_READY', '已完成的临时事项不能转换。')

    const id = randomUUID()
    const directory = await storage.createTaskDirectory({ taskId: id, title: input.title })
    if (!directory.ok) return directory

    try {
      const converted = database.transaction(() => {
        const currentSource = database
          .prepare('SELECT group_id, completed_at FROM temporary_items WHERE id = ?')
          .get(input.itemId) as { group_id: string; completed_at: string | null } | undefined
        if (!currentSource) throw new ConversionError(failure('NOT_FOUND', '找不到这个临时事项。'))
        if (currentSource.completed_at)
          throw new ConversionError(failure('NOT_READY', '已完成的临时事项不能转换。'))

        const created = tasks.create({
          id,
          groupId: currentSource.group_id,
          title: input.title,
          introduction: '',
          content: '',
          dueAt: input.dueAt,
          reminderAt: input.reminderAt,
          folderPath: directory.data.folderPath
        })
        if (!created.ok) throw new ConversionError(created)

        const setTags = tags.setForTarget({
          targetType: 'attachmentTask',
          targetId: id,
          tagIds: input.tagIds
        })
        if (!setTags.ok) throw new ConversionError(setTags)
        const setQuadrant = quadrants.set({
          targetType: 'attachmentTask',
          targetId: id,
          quadrant: input.quadrant
        })
        if (!setQuadrant.ok) throw new ConversionError(setQuadrant)
        const removed = items.delete({ id: input.itemId })
        if (!removed.ok) throw new ConversionError(removed)
        return created
      })()
      return converted
    } catch (error) {
      await storage.discardEmptyTaskDirectory({ folderPath: directory.data.folderPath })
      if (error instanceof ConversionError) return error.result
      return failure('INTERNAL', '转换临时事项失败，原事项仍然保留。')
    }
  }

  return {
    list: (input) => tasks.list(input),
    reorder: (input) => tasks.reorder(input),
    get: (input) => tasks.get(input),
    async create(input): Promise<Result<AttachmentTask>> {
      const id = randomUUID()
      const directory = await storage.createTaskDirectory({ taskId: id, title: input.title })
      if (!directory.ok) return directory
      const created = tasks.create({ ...input, id, folderPath: directory.data.folderPath })
      if (!created.ok) {
        await storage.discardEmptyTaskDirectory({ folderPath: directory.data.folderPath })
        return created
      }
      return created
    },
    convertTemporaryItem,
    update: (input) => tasks.update(input),
    setCompleted: (input) => tasks.setCompleted(input),
    archive: (input) => tasks.archive(input),
    restore: (input) => tasks.restore(input),
    subtasks: {
      list: (input) => subtasks.list(input),
      create: (input) => subtasks.create(input),
      update: (input) => subtasks.update(input),
      setCompleted: (input) => subtasks.setCompleted(input),
      delete: (input) => subtasks.delete(input)
    }
  }
}
