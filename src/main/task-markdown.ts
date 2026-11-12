import { randomUUID } from 'node:crypto'
import { mkdir, rename, realpath, stat, writeFile } from 'node:fs/promises'
import { isAbsolute, join, relative, sep } from 'node:path'
import type Database from 'better-sqlite3'
import type { ErrorCode, Result } from './groups'

export interface RenderedTaskMarkdown {
  relativePath: '任务说明.md'
  content: string
}

export interface WrittenTaskMarkdown extends RenderedTaskMarkdown {
  absolutePath: string
}

export interface TaskMarkdownService {
  render(input: { taskId: string }): Result<RenderedTaskMarkdown>
  write(input: { taskId: string }): Promise<Result<WrittenTaskMarkdown>>
}

type TaskRow = {
  id: string
  title: string
  introduction: string
  content: string
  due_at: string
  completed_at: string | null
  folder_path: string
}

type SubtaskRow = {
  title: string
  due_at: string
  completed_at: string | null
}

type AttachmentRow = {
  file_name: string
  relative_path: string
}

type TaskLinkRow = {
  title: string
  url: string
  note: string
}

function failure<T>(code: ErrorCode, message: string): Result<T> {
  return { ok: false, error: { code, message } }
}

function encodeRelativePath(path: string): string {
  return path
    .split(/[\\/]/)
    .map((segment) => segment.replace(/[ #%?()[\]]/g, (character) => encodeURIComponent(character)))
    .join('/')
}

function isSafeRelativePath(path: string): boolean {
  if (!path || isAbsolute(path) || /^[a-zA-Z]:[\\/]/.test(path)) return false
  return path
    .split(/[\\/]/)
    .every((segment) => segment !== '' && segment !== '.' && segment !== '..')
}

function escapeMarkdownLabel(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/\[/g, '\\[').replace(/\]/g, '\\]')
}

function escapeMarkdownText(value: string): string {
  return value.replace(/([\\`*_{}\x5b\x5d()#+\x2d.!>|~])/g, '\\$1')
}

function encodeExternalUrl(value: string): string | undefined {
  try {
    const url = new URL(value)
    if (!['http:', 'https:'].includes(url.protocol) || !url.hostname) return undefined
    const encodeMarkdownCharacter = (character: string): string =>
      `%${character.charCodeAt(0).toString(16).toUpperCase()}`
    return url.href
      .replace(/[()<>]/g, encodeMarkdownCharacter)
      .replace(/\[/g, '%5B')
      .replace(/\]/g, '%5D')
  } catch {
    return undefined
  }
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('zh-CN', {
    dateStyle: 'medium',
    timeStyle: 'short'
  }).format(new Date(value))
}

function isInsideDirectory(directory: string, candidate: string): boolean {
  const childPath = relative(directory, candidate)
  return (
    childPath === '' ||
    (childPath !== '..' && !childPath.startsWith(`..${sep}`) && !isAbsolute(childPath))
  )
}

function describeWriteError(error: unknown): string {
  const code = (error as NodeJS.ErrnoException | undefined)?.code
  if (code === 'EACCES' || code === 'EPERM') return '没有写入权限，请检查任务文件夹权限。'
  if (code === 'ENOSPC') return '磁盘空间不足，无法更新任务说明文件。'
  if (code === 'EROFS') return '任务文件夹所在磁盘为只读状态，无法更新任务说明文件。'
  if (code === 'ENOENT') return '任务文件夹路径不存在或无法访问，请检查资料目录。'
  if (code === 'EEXIST' || code === 'ENOTDIR') return '任务文件夹路径被文件占用或不是有效目录。'
  if (code === 'EBUSY') return '任务说明文件正被占用，请稍后重试。'
  return '写入任务说明文件失败，请检查任务文件夹后重试。'
}

export function createTaskMarkdownService(database: Database.Database): TaskMarkdownService {
  function loadTask(taskId: string): TaskRow | undefined {
    return database
      .prepare(
        `SELECT id, group_id, title, introduction, content, due_at, completed_at, folder_path
       FROM attachment_tasks WHERE id = ?`
      )
      .get(taskId) as TaskRow | undefined
  }

  function render(input: { taskId: string }): Result<RenderedTaskMarkdown> {
    if (typeof input?.taskId !== 'string' || !input.taskId.trim())
      return failure('VALIDATION', '请选择一个附件任务。')
    const task = loadTask(input.taskId)
    if (!task) return failure('NOT_FOUND', '找不到这个附件任务。')
    const subtasks = database
      .prepare(
        `SELECT title, due_at, completed_at FROM attachment_subtasks
       WHERE task_id = ? ORDER BY due_at, created_at, id`
      )
      .all(task.id) as SubtaskRow[]
    const attachments = database
      .prepare(
        `SELECT file_name, relative_path FROM attachments
       WHERE task_id = ? ORDER BY created_at, id`
      )
      .all(task.id) as AttachmentRow[]
    const taskLinks = database
      .prepare(
        `SELECT title, url, note FROM task_links
       WHERE task_id = ? ORDER BY created_at, id`
      )
      .all(task.id) as TaskLinkRow[]
    if (attachments.some((attachment) => !isSafeRelativePath(attachment.relative_path)))
      return failure('VALIDATION', '资料文件路径无效，无法生成任务说明。')
    const encodedTaskLinks = taskLinks.map((link) => ({
      ...link,
      encodedUrl: encodeExternalUrl(link.url)
    }))
    if (encodedTaskLinks.some((link) => !link.encodedUrl))
      return failure('VALIDATION', '链接资料地址无效，无法生成任务说明。')

    const lines = [
      `# ${task.title}`,
      '',
      '## 介绍',
      '',
      task.introduction || '暂无介绍。',
      '',
      '## 任务内容',
      '',
      task.content || '暂无任务内容。',
      '',
      '## 截止时间',
      '',
      formatDate(task.due_at),
      '',
      '## 状态',
      '',
      task.completed_at ? `已完成（${formatDate(task.completed_at)}）` : '进行中',
      '',
      `## 子任务（${subtasks.filter((subtask) => subtask.completed_at).length}/${subtasks.length}）`,
      ''
    ]
    if (subtasks.length === 0) lines.push('暂无子任务。', '')
    for (const subtask of subtasks) {
      lines.push(
        `- [${subtask.completed_at ? 'x' : ' '}] ${subtask.title}（截止：${formatDate(subtask.due_at)}）`
      )
    }
    lines.push('', '## 资料', '')
    if (attachments.length === 0 && taskLinks.length === 0) {
      lines.push('暂无资料。')
    } else {
      if (attachments.length > 0) {
        lines.push('### 本地文件', '')
        for (const attachment of attachments) {
          lines.push(
            `- [${escapeMarkdownLabel(attachment.file_name)}](${encodeRelativePath(attachment.relative_path)})`
          )
        }
      }
      if (encodedTaskLinks.length > 0) {
        lines.push('', '### 网络链接', '')
        for (const link of encodedTaskLinks) {
          lines.push(`- [${escapeMarkdownLabel(link.title)}](${link.encodedUrl})`)
          if (link.note) {
            lines.push(`  备注：${link.note.split(/\r?\n/).map(escapeMarkdownText).join('\n  ')}`)
          }
        }
      }
    }
    lines.push('')
    return { ok: true, data: { relativePath: '任务说明.md', content: lines.join('\n') } }
  }

  return {
    render,
    async write(input): Promise<Result<WrittenTaskMarkdown>> {
      const rendered = render(input)
      if (!rendered.ok) return rendered
      const task = loadTask(input.taskId)
      if (!task || !isAbsolute(task.folder_path))
        return failure('VALIDATION', '任务文件夹路径无效。')
      try {
        await mkdir(task.folder_path, { recursive: true })
        const folderPath = await realpath(task.folder_path)
        if (!(await stat(folderPath)).isDirectory())
          return failure('NOT_FOUND', '附件任务文件夹不存在。')
        const absolutePath = join(folderPath, rendered.data.relativePath)
        if (!isInsideDirectory(folderPath, absolutePath))
          return failure('VALIDATION', '任务说明文件路径无效。')
        const temporaryPath = join(folderPath, `.任务说明-${randomUUID()}.tmp`)
        try {
          await writeFile(temporaryPath, rendered.data.content, { encoding: 'utf8', flag: 'wx' })
          await rename(temporaryPath, absolutePath)
        } catch (error) {
          const { rm } = await import('node:fs/promises')
          await rm(temporaryPath, { force: true }).catch(() => undefined)
          throw error
        }
        return { ok: true, data: { ...rendered.data, absolutePath } }
      } catch (error) {
        return failure('INTERNAL', describeWriteError(error))
      }
    }
  }
}
