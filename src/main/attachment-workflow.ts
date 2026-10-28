import { randomUUID } from 'node:crypto'
import type Database from 'better-sqlite3'
import type {
  AttachmentSubtask,
  AttachmentSubtaskInput,
  AttachmentTask,
  AttachmentTaskInput
} from '../shared/api'
import { createAttachmentStorageService } from './attachment-storage'
import { createAttachmentSubtaskService } from './attachment-subtasks'
import { createAttachmentTaskService } from './attachment-tasks'
import type { Result } from './groups'

export interface AttachmentWorkflow {
  list(input: { groupId: string; includeArchived?: boolean }): Result<AttachmentTask[]>
  reorder(input: { groupId: string; orderedIds: string[] }): Result<void>
  get(input: { id: string }): Result<AttachmentTask>
  create(input: AttachmentTaskInput): Promise<Result<AttachmentTask>>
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
