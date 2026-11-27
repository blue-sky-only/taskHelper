import { randomUUID } from 'node:crypto'
import { constants } from 'node:fs'
import { access, copyFile, mkdir, readFile, realpath, readdir, rm, stat } from 'node:fs/promises'
import { basename, extname, isAbsolute, join, relative, sep } from 'node:path'
import type Database from 'better-sqlite3'
import type { Attachment } from '../shared/api'
import type { ErrorCode, Result } from './groups'

export interface AttachmentStorageService {
  getRootDirectory(): Result<string | null>
  setRootDirectory(input: { path: string | null }): Promise<Result<string | null>>
  createTaskDirectory(input: {
    taskId: string
    title: string
  }): Promise<Result<{ folderPath: string }>>
  discardEmptyTaskDirectory(input: { folderPath: string }): Promise<void>
  list(input: { taskId: string }): Result<Attachment[]>
  get(input: { id: string }): Promise<Result<Attachment & { absolutePath: string }>>
  remove(input: { id: string }): Promise<Result<{ taskId: string }>>
  previewImage(input: { id: string }): Promise<Result<{ dataUrl: string }>>
  addFilesToTask(input: {
    taskId: string
    paths: string[]
  }): Promise<Result<{ added: Attachment[]; failed: Array<{ path: string; message: string }> }>>
}

type AttachmentRow = {
  id: string
  task_id: string
  file_name: string
  relative_path: string
  media_type: 'image' | 'file'
  created_at: string
}

type TaskFolderRow = { folder_path: string; archived_at: string | null }

function failure<T>(code: ErrorCode, message: string): Result<T> {
  return { ok: false, error: { code, message } }
}

function toAttachment(row: AttachmentRow): Attachment {
  return {
    id: row.id,
    taskId: row.task_id,
    fileName: row.file_name,
    relativePath: row.relative_path,
    mediaType: row.media_type,
    createdAt: row.created_at
  }
}

function safeDirectoryName(title: string): string {
  const safe = title
    .normalize('NFC')
    .replace(/[<>:"/\\|?*]/g, '-')
    .split('')
    .filter((character) => character.charCodeAt(0) >= 32)
    .join('')
    .replace(/[. ]+$/g, '')
    .trim()
    .slice(0, 80)
  return safe || '附件任务'
}

function isInsideDirectory(directory: string, candidate: string): boolean {
  const childPath = relative(directory, candidate)
  return (
    childPath === '' ||
    (childPath !== '..' && !childPath.startsWith(`..${sep}`) && !isAbsolute(childPath))
  )
}

function isImageFile(fileName: string): boolean {
  return /\.(avif|bmp|gif|heic|jpe?g|png|svg|tif?f|webp)$/i.test(fileName)
}

/** 把文件系统错误转换成可展示给用户的中文说明。 */
function describeFileError(error: unknown): string {
  const code = (error as NodeJS.ErrnoException | undefined)?.code
  if (code === 'EACCES' || code === 'EPERM') return '没有删除该文件的权限。'
  if (code === 'EBUSY') return '该文件正在被其他程序使用。'
  if (code === 'EISDIR') return '该路径不是普通文件。'
  if (code === 'ENOENT') return '该文件已不存在。'
  return '请确认文件未被占用且所在目录可写。'
}

function imageMimeType(fileName: string): string | undefined {
  const extension = extname(fileName).toLowerCase()
  const mimeTypes: Record<string, string> = {
    '.avif': 'image/avif',
    '.bmp': 'image/bmp',
    '.gif': 'image/gif',
    '.heic': 'image/heic',
    '.jpeg': 'image/jpeg',
    '.jpg': 'image/jpeg',
    '.png': 'image/png',
    '.svg': 'image/svg+xml',
    '.tif': 'image/tiff',
    '.tiff': 'image/tiff',
    '.webp': 'image/webp'
  }
  return mimeTypes[extension]
}

function folderFromDatabase(
  database: Database.Database,
  taskId: string
): TaskFolderRow | undefined {
  return database
    .prepare('SELECT folder_path, archived_at FROM attachment_tasks WHERE id = ?')
    .get(taskId) as TaskFolderRow | undefined
}

export function createAttachmentStorageService(
  database: Database.Database
): AttachmentStorageService {
  function rootPath(): string | null {
    const row = database
      .prepare("SELECT value FROM settings WHERE key = 'attachmentRootDirectory'")
      .get() as { value: string } | undefined
    return row && isAbsolute(row.value) ? row.value : null
  }

  return {
    getRootDirectory(): Result<string | null> {
      return { ok: true, data: rootPath() }
    },

    async setRootDirectory(input): Promise<Result<string | null>> {
      if (
        input?.path !== null &&
        (typeof input?.path !== 'string' || !input.path.trim() || !isAbsolute(input.path))
      ) {
        return failure('VALIDATION', '请选择有效的附件根目录。')
      }
      if (input.path === null) {
        database.prepare("DELETE FROM settings WHERE key = 'attachmentRootDirectory'").run()
        return { ok: true, data: null }
      }
      try {
        const directory = await stat(input.path)
        if (!directory.isDirectory()) return failure('VALIDATION', '附件根目录必须是文件夹。')
        await access(input.path, constants.R_OK | constants.W_OK)
      } catch {
        return failure('NOT_FOUND', '附件根目录不存在或不可访问，请重新选择。')
      }
      database
        .prepare(
          `INSERT INTO settings (key, value) VALUES ('attachmentRootDirectory', ?)
           ON CONFLICT(key) DO UPDATE SET value = excluded.value`
        )
        .run(input.path)
      return { ok: true, data: input.path }
    },

    async createTaskDirectory(input): Promise<Result<{ folderPath: string }>> {
      if (
        typeof input?.taskId !== 'string' ||
        !/^[a-zA-Z0-9_-]{1,128}$/.test(input.taskId) ||
        typeof input?.title !== 'string' ||
        !input.title.trim()
      ) {
        return failure('VALIDATION', '无法生成有效的附件任务文件夹名称。')
      }
      const root = rootPath()
      if (!root) return failure('ROOT_NOT_SET', '请先选择附件根目录。')
      try {
        const rootStat = await stat(root)
        if (!rootStat.isDirectory()) return failure('NOT_FOUND', '附件根目录不可用，请重新选择。')
        await access(root, constants.R_OK | constants.W_OK)
        const existingDirectories = await readdir(root)
        if (existingDirectories.some((name) => name.endsWith(`-${input.taskId}`))) {
          return failure('CONFLICT', '这个附件任务已经有对应的资料文件夹。')
        }
      } catch {
        return failure('NOT_FOUND', '附件根目录不可用，请重新选择。')
      }
      const folderPath = join(root, `${safeDirectoryName(input.title)}-${input.taskId}`)
      try {
        await mkdir(folderPath)
      } catch (error) {
        if ((error as NodeJS.ErrnoException).code === 'EEXIST')
          return failure('CONFLICT', '同名任务文件夹已存在，请重试。')
        return failure('INTERNAL', '无法创建任务文件夹，请检查附件根目录的写入权限。')
      }
      return { ok: true, data: { folderPath } }
    },

    async discardEmptyTaskDirectory(input): Promise<void> {
      if (typeof input?.folderPath !== 'string' || !isAbsolute(input.folderPath)) return
      const root = rootPath()
      if (!root) return
      const resolvedRoot = await realpath(root).catch(() => undefined)
      const resolvedFolder = await realpath(input.folderPath).catch(() => undefined)
      if (!resolvedRoot || !resolvedFolder || !isInsideDirectory(resolvedRoot, resolvedFolder))
        return
      await rm(resolvedFolder, { recursive: true, force: true })
    },

    list(input): Result<Attachment[]> {
      if (typeof input?.taskId !== 'string' || !input.taskId.trim())
        return failure('VALIDATION', '请选择一个附件任务。')
      if (!database.prepare('SELECT 1 FROM attachment_tasks WHERE id = ?').get(input.taskId))
        return failure('NOT_FOUND', '找不到这个附件任务。')
      const rows = database
        .prepare(
          `SELECT id, task_id, file_name, relative_path, media_type, created_at
           FROM attachments WHERE task_id = ? ORDER BY created_at, id`
        )
        .all(input.taskId) as AttachmentRow[]
      return { ok: true, data: rows.map(toAttachment) }
    },

    async get(input): Promise<Result<Attachment & { absolutePath: string }>> {
      if (typeof input?.id !== 'string' || !input.id.trim())
        return failure('VALIDATION', '请选择一个资料文件。')
      const row = database
        .prepare(
          `SELECT a.id, a.task_id, a.file_name, a.relative_path, a.media_type, a.created_at,
            t.folder_path
           FROM attachments a JOIN attachment_tasks t ON t.id = a.task_id WHERE a.id = ?`
        )
        .get(input.id) as (AttachmentRow & { folder_path: string }) | undefined
      if (!row) return failure('NOT_FOUND', '找不到这个资料文件。')
      if (isAbsolute(row.relative_path)) return failure('VALIDATION', '资料文件路径无效。')
      // 任务文件夹在创建时确定，重新选择资料目录不会移动它，因此按任务目录校验即可。
      const candidatePath = join(row.folder_path, row.relative_path)
      if (!isInsideDirectory(row.folder_path, candidatePath))
        return failure('VALIDATION', '资料文件路径超出了任务文件夹。')
      try {
        const [resolvedFolder, absolutePath] = await Promise.all([
          realpath(row.folder_path),
          realpath(candidatePath)
        ])
        if (!isInsideDirectory(resolvedFolder, absolutePath))
          return failure('VALIDATION', '资料文件路径超出了任务文件夹。')
        if (!(await stat(absolutePath)).isFile())
          return failure('NOT_FOUND', '找不到这个资料文件。')
        return { ok: true, data: { ...toAttachment(row), absolutePath } }
      } catch {
        return failure('NOT_FOUND', '资料文件已不存在或不可访问。')
      }
    },

    async remove(input): Promise<Result<{ taskId: string }>> {
      if (typeof input?.id !== 'string' || !input.id.trim())
        return failure('VALIDATION', '请选择一个资料文件。')
      const row = database
        .prepare('SELECT id, task_id FROM attachments WHERE id = ?')
        .get(input.id) as { id: string; task_id: string } | undefined
      if (!row) return failure('NOT_FOUND', '找不到这个资料文件。')

      const attachment = await this.get(input)
      if (attachment.ok) {
        try {
          await rm(attachment.data.absolutePath)
        } catch (error) {
          // 副本删除失败时保留索引，避免磁盘副本变成界面再也无法回收的孤儿文件。
          return failure('INTERNAL', `无法删除资料副本：${describeFileError(error)}`)
        }
      } else if (attachment.error.code !== 'NOT_FOUND') {
        return attachment
      }
      database.prepare('DELETE FROM attachments WHERE id = ?').run(row.id)
      return { ok: true, data: { taskId: row.task_id } }
    },

    async previewImage(input): Promise<Result<{ dataUrl: string }>> {
      const attachment = await this.get(input)
      if (!attachment.ok) return attachment
      if (attachment.data.mediaType !== 'image')
        return failure('VALIDATION', '只有图片资料可以预览。')
      const mimeType = imageMimeType(attachment.data.fileName)
      if (!mimeType) return failure('VALIDATION', '无法识别这张图片的格式。')
      try {
        const fileStat = await stat(attachment.data.absolutePath)
        if (fileStat.size > 10 * 1024 * 1024)
          return failure('VALIDATION', '图片超过 10 MB，无法在详情中预览。')
        const contents = await readFile(attachment.data.absolutePath)
        return {
          ok: true,
          data: { dataUrl: `data:${mimeType};base64,${contents.toString('base64')}` }
        }
      } catch {
        return failure('NOT_FOUND', '图片资料已不存在或不可访问。')
      }
    },

    async addFilesToTask(
      input
    ): Promise<Result<{ added: Attachment[]; failed: Array<{ path: string; message: string }> }>> {
      if (
        typeof input?.taskId !== 'string' ||
        !input.taskId.trim() ||
        !Array.isArray(input.paths) ||
        !input.paths.every((source) => typeof source === 'string' && isAbsolute(source))
      ) {
        return failure('VALIDATION', '请选择有效的资料文件。')
      }
      const task = folderFromDatabase(database, input.taskId)
      if (!task) return failure('NOT_FOUND', '找不到这个附件任务。')
      if (task.archived_at) return failure('NOT_READY', '请先恢复附件任务，再添加资料。')

      const added: Attachment[] = []
      const failed: Array<{ path: string; message: string }> = []
      const filesDirectory = join(task.folder_path, 'files')
      try {
        await mkdir(filesDirectory, { recursive: true })
        const folderRealPath = await realpath(task.folder_path)
        for (const sourcePath of input.paths) {
          let destinationPath: string | undefined
          try {
            const sourceRealPath = await realpath(sourcePath)
            const sourceStat = await stat(sourceRealPath)
            if (!sourceStat.isFile() || isInsideDirectory(folderRealPath, sourceRealPath)) {
              throw new Error('不支持的文件路径')
            }
            const originalName = basename(sourceRealPath).replace(/[\\/]/g, '-')
            if (!originalName || originalName === '.' || originalName === '..')
              throw new Error('文件名称无效')
            const extension = extname(originalName)
            const baseName = originalName.slice(0, originalName.length - extension.length)
            let storedName = originalName
            for (let index = 2; index <= 1000; index += 1) {
              destinationPath = join(filesDirectory, storedName)
              try {
                await copyFile(sourceRealPath, destinationPath, constants.COPYFILE_EXCL)
                break
              } catch (error) {
                if ((error as NodeJS.ErrnoException).code !== 'EEXIST' || index === 1000)
                  throw error
                storedName = `${baseName} (${index})${extension}`
                destinationPath = undefined
              }
            }
            if (!destinationPath) throw new Error('无法为资料生成唯一文件名')
            const attachment: Attachment = {
              id: randomUUID(),
              taskId: input.taskId,
              fileName: originalName,
              relativePath: `files/${storedName}`,
              mediaType: isImageFile(originalName) ? 'image' : 'file',
              createdAt: new Date().toISOString()
            }
            try {
              database
                .prepare(
                  `INSERT INTO attachments (id, task_id, file_name, relative_path, media_type, created_at)
                   VALUES (?, ?, ?, ?, ?, ?)`
                )
                .run(
                  attachment.id,
                  attachment.taskId,
                  attachment.fileName,
                  attachment.relativePath,
                  attachment.mediaType,
                  attachment.createdAt
                )
            } catch (error) {
              await rm(destinationPath, { force: true })
              throw error
            }
            added.push(attachment)
          } catch {
            failed.push({
              path: sourcePath,
              message: '无法复制此文件，请确认文件仍可访问且名称有效。'
            })
          }
        }
      } catch {
        return failure('NOT_FOUND', '任务文件夹不可访问，请先检查资料目录。')
      }
      return { ok: true, data: { added, failed } }
    }
  }
}
