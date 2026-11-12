import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createAttachmentStorageService } from './attachment-storage'
import { createAppDatabase } from './database'
import { createGroupService } from './groups'
import { createAttachmentWorkflow } from './attachment-workflow'
import { createTaskMarkdownService } from './task-markdown'
import { createTaskLinksService } from './task-links'

describe('附件任务 Markdown 导出', () => {
  let directory: string | undefined

  afterEach(() => {
    if (directory) rmSync(directory, { recursive: true, force: true })
    directory = undefined
  })

  it('从任务数据生成相对资料链接，更新后重写文件且不导入外部修改', async () => {
    directory = mkdtempSync(join(tmpdir(), 'taskhelper-markdown-'))
    const database = createAppDatabase(join(directory, 'taskhelper.sqlite'))
    const group = createGroupService(database).create({ name: '设计工作' })
    if (!group.ok) throw new Error('分组应创建成功')
    const rootPath = join(directory, '附件根目录')
    mkdirSync(rootPath)
    const storage = createAttachmentStorageService(database)
    await storage.setRootDirectory({ path: rootPath })
    const workflow = createAttachmentWorkflow(database, storage)
    const task = await workflow.create({
      groupId: group.data.id,
      title: '品牌提案',
      introduction: '整理视觉方向',
      content: '确定首轮方案',
      dueAt: '2026-11-03T10:00:00.000Z',
      reminderAt: '2026-11-03T09:00:00.000Z'
    })
    if (!task.ok) throw new Error('附件任务应创建成功')
    const subtask = workflow.subtasks.create({
      taskId: task.data.id,
      title: '收集参考稿',
      dueAt: '2026-11-02T10:00:00.000Z',
      reminderAt: null
    })
    if (!subtask.ok) throw new Error('子任务应创建成功')
    const sourcePath = join(directory, '参考稿 #1.png')
    writeFileSync(sourcePath, 'png')
    await storage.addFilesToTask({ taskId: task.data.id, paths: [sourcePath] })
    const links = createTaskLinksService(database)
    const firstLink = links.create({
      taskId: task.data.id,
      title: '网页 [参考] (初稿)',
      url: 'https://example.com/ref(a b)[x]',
      note: '参考来源\n* 保持为备注文字'
    })
    const secondLink = links.create({
      taskId: task.data.id,
      title: '在线文档',
      url: 'https://example.com/notes'
    })
    if (!firstLink.ok || !secondLink.ok) throw new Error('网络链接应创建成功')
    database
      .prepare('UPDATE task_links SET created_at = ? WHERE id = ?')
      .run('2026-11-03T09:00:00.000Z', secondLink.data.id)
    database
      .prepare('UPDATE task_links SET created_at = ? WHERE id = ?')
      .run('2026-11-03T10:00:00.000Z', firstLink.data.id)
    const markdown = createTaskMarkdownService(database)

    const rendered = markdown.render({ taskId: task.data.id })
    expect(rendered).toMatchObject({
      ok: true,
      data: { relativePath: '任务说明.md' }
    })
    if (!rendered.ok) throw new Error('任务 Markdown 应生成成功')
    expect(rendered.data.content).toContain('# 品牌提案')
    expect(rendered.data.content).toContain('整理视觉方向')
    expect(rendered.data.content).toContain('- [ ] 收集参考稿')
    expect(rendered.data.content).toContain('[参考稿 #1.png](files/参考稿%20%231.png)')
    expect(rendered.data.content).toContain('### 网络链接')
    expect(rendered.data.content).toContain('[在线文档](https://example.com/notes)')
    expect(rendered.data.content).toContain('网页 \\[参考\\] (初稿)')
    expect(rendered.data.content).toContain('https://example.com/ref%28a%20b%29%5Bx%5D')
    expect(rendered.data.content).toContain('备注：参考来源')
    expect(rendered.data.content.indexOf('[在线文档]')).toBeLessThan(
      rendered.data.content.indexOf('网页 \\[参考\\]')
    )
    expect(rendered.data.content).not.toContain(rootPath)
    links.remove({ id: firstLink.data.id })
    expect(markdown.render({ taskId: task.data.id })).toMatchObject({
      ok: true,
      data: { content: expect.not.stringContaining('网页 \\[参考\\]') }
    })

    const written = await markdown.write({ taskId: task.data.id })
    if (!written.ok) throw new Error('任务 Markdown 文件应写入成功')
    writeFileSync(written.data.absolutePath, '外部改动')
    expect(readFileSync(written.data.absolutePath, 'utf8')).toBe('外部改动')
    workflow.update({
      id: task.data.id,
      title: '品牌提案第二版',
      introduction: '补充视觉方向',
      content: '确认最终方案',
      dueAt: '2026-11-04T10:00:00.000Z',
      reminderAt: null
    })
    await markdown.write({ taskId: task.data.id })
    const updated = readFileSync(written.data.absolutePath, 'utf8')
    expect(updated).toContain('# 品牌提案第二版')
    expect(updated).not.toContain('外部改动')
    expect(basename(written.data.absolutePath)).toBe('任务说明.md')
    database.close()
  })

  it('拒绝生成指向任务文件夹之外的资料链接', async () => {
    directory = mkdtempSync(join(tmpdir(), 'taskhelper-markdown-path-'))
    const database = createAppDatabase(join(directory, 'taskhelper.sqlite'))
    const group = createGroupService(database).create({ name: '工作' })
    if (!group.ok) throw new Error('分组应创建成功')
    const rootPath = join(directory, '附件根目录')
    mkdirSync(rootPath)
    const storage = createAttachmentStorageService(database)
    await storage.setRootDirectory({ path: rootPath })
    const task = await createAttachmentWorkflow(database, storage).create({
      groupId: group.data.id,
      title: '越界路径检查',
      introduction: '',
      content: '',
      dueAt: '2026-11-03T10:00:00.000Z',
      reminderAt: null
    })
    if (!task.ok) throw new Error('附件任务应创建成功')
    database
      .prepare(
        `INSERT INTO attachments (id, task_id, file_name, relative_path, media_type, created_at)
         VALUES ('unsafe', ?, '越界文件', '../outside.txt', 'file', ?)`
      )
      .run(task.data.id, new Date().toISOString())

    expect(createTaskMarkdownService(database).render({ taskId: task.data.id })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' }
    })
    database.close()
  })

  it('任务文件夹意外丢失时重建目录并恢复任务说明文件', async () => {
    directory = mkdtempSync(join(tmpdir(), 'taskhelper-markdown-repair-'))
    const database = createAppDatabase(join(directory, 'taskhelper.sqlite'))
    const group = createGroupService(database).create({ name: '工作' })
    if (!group.ok) throw new Error('分组应创建成功')
    const rootPath = join(directory, '附件根目录')
    mkdirSync(rootPath)
    const storage = createAttachmentStorageService(database)
    await storage.setRootDirectory({ path: rootPath })
    const task = await createAttachmentWorkflow(database, storage).create({
      groupId: group.data.id,
      title: '恢复任务说明',
      introduction: '',
      content: '',
      dueAt: '2026-11-12T09:00:00.000Z',
      reminderAt: null
    })
    if (!task.ok) throw new Error('附件任务应创建成功')
    const folderPath = task.data.folderPath
    rmSync(folderPath, { recursive: true, force: true })

    const written = await createTaskMarkdownService(database).write({ taskId: task.data.id })

    expect(written).toMatchObject({ ok: true, data: { relativePath: '任务说明.md' } })
    if (!written.ok) throw new Error('任务文件夹和说明文件应自动恢复')
    expect(readFileSync(written.data.absolutePath, 'utf8')).toContain('# 恢复任务说明')
    database.close()
  })
})
