import { chmodSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, relative, sep } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { createAppDatabase } from './database'
import { createGroupService } from './groups'
import { createAttachmentTaskService } from './attachment-tasks'
import { createAttachmentStorageService } from './attachment-storage'

describe('附件资料文件服务', () => {
  let directory: string | undefined

  afterEach(() => {
    if (directory) rmSync(directory, { recursive: true, force: true })
    directory = undefined
  })

  function fixture(): {
    database: ReturnType<typeof createAppDatabase>
    groupId: string
    rootPath: string
    storage: ReturnType<typeof createAttachmentStorageService>
  } {
    directory = mkdtempSync(join(tmpdir(), 'taskhelper-files-'))
    const database = createAppDatabase(join(directory, 'taskhelper.sqlite'))
    const group = createGroupService(database).create({ name: '项目' })
    if (!group.ok) throw new Error('有效分组应创建成功')
    const rootPath = join(directory, '资料')
    mkdirSync(rootPath)
    return {
      database,
      groupId: group.data.id,
      rootPath,
      storage: createAttachmentStorageService(database)
    }
  }

  async function createTask(
    database: ReturnType<typeof createAppDatabase>,
    groupId: string,
    storage: ReturnType<typeof createAttachmentStorageService>,
    rootPath: string,
    title = '包装提案',
    id = 'task-1'
  ): Promise<string> {
    const directoryResult = await storage.createTaskDirectory({ taskId: id, title })
    if (!directoryResult.ok) throw new Error('任务文件夹应创建成功')
    const result = createAttachmentTaskService(database).create({
      id,
      groupId,
      title,
      introduction: '',
      content: '',
      dueAt: '2026-11-03T10:00:00.000Z',
      reminderAt: null,
      folderPath: directoryResult.data.folderPath
    })
    if (!result.ok) throw new Error('附件任务应创建成功')
    expect(relative(rootPath, result.data.folderPath).split(sep)[0]).not.toBe('..')
    return result.data.id
  }

  it('只接受已存在的目录作为根目录，并持久保存选择', async () => {
    const { database, rootPath, storage } = fixture()
    expect(await storage.setRootDirectory({ path: rootPath })).toEqual({
      ok: true,
      data: rootPath
    })
    expect(storage.getRootDirectory()).toEqual({ ok: true, data: rootPath })
    expect(await storage.setRootDirectory({ path: join(rootPath, 'missing') })).toMatchObject({
      ok: false,
      error: { code: 'NOT_FOUND' }
    })
    database.close()
  })

  it('为任务创建安全、互不冲突的独立文件夹', async () => {
    const { database, rootPath, storage } = fixture()
    await storage.setRootDirectory({ path: rootPath })
    const first = await storage.createTaskDirectory({ taskId: 'task-1', title: '../提案:一' })
    const second = await storage.createTaskDirectory({ taskId: 'task-2', title: '../提案:一' })

    expect(first.ok && second.ok).toBe(true)
    if (!first.ok || !second.ok) throw new Error('有效任务文件夹应创建成功')
    expect(first.data.folderPath).not.toBe(second.data.folderPath)
    expect(relative(rootPath, first.data.folderPath).split(sep)[0]).not.toBe('..')
    expect(basename(first.data.folderPath)).not.toContain(':')
    expect(
      await storage.createTaskDirectory({ taskId: 'task-1', title: '重复编号' })
    ).toMatchObject({
      ok: false,
      error: { code: 'CONFLICT' }
    })
    database.close()
  })

  it('复制文件并安全处理重名，记录可预览图片的类型和相对路径', async () => {
    const { database, groupId, rootPath, storage } = fixture()
    await storage.setRootDirectory({ path: rootPath })
    const taskId = await createTask(database, groupId, storage, rootPath)
    const firstDirectory = join(directory!, 'source-a')
    const secondDirectory = join(directory!, 'source-b')
    mkdirSync(firstDirectory)
    mkdirSync(secondDirectory)
    const firstSource = join(firstDirectory, '方案图.png')
    const secondSource = join(secondDirectory, '方案图.png')
    writeFileSync(firstSource, '图片数据 A')
    writeFileSync(secondSource, '图片数据 B')

    const copied = await storage.addFilesToTask({ taskId, paths: [firstSource, secondSource] })

    expect(copied).toMatchObject({
      ok: true,
      data: { added: expect.arrayContaining([expect.objectContaining({ fileName: '方案图.png' })]) }
    })
    if (!copied.ok) throw new Error('有效资料应复制成功')
    expect(copied.data.added).toHaveLength(2)
    expect(copied.data.added[0].mediaType).toBe('image')
    expect(copied.data.added[1].relativePath).not.toBe(copied.data.added[0].relativePath)
    const taskRow = database
      .prepare('SELECT folder_path FROM attachment_tasks WHERE id = ?')
      .get(taskId) as { folder_path: string }
    expect(readFileSync(join(taskRow.folder_path, copied.data.added[1].relativePath), 'utf8')).toBe(
      '图片数据 B'
    )
    expect(storage.list({ taskId })).toMatchObject({
      ok: true,
      data: expect.arrayContaining(copied.data.added)
    })
    expect(readFileSync(firstSource, 'utf8')).toBe('图片数据 A')
    database.close()
  })

  it('逐个报告复制失败并保留已成功复制的文件', async () => {
    const { database, groupId, rootPath, storage } = fixture()
    await storage.setRootDirectory({ path: rootPath })
    const taskId = await createTask(database, groupId, storage, rootPath)
    const source = join(directory!, '有效资料.txt')
    writeFileSync(source, '文件内容')

    const copied = await storage.addFilesToTask({
      taskId,
      paths: [source, join(directory!, 'missing.txt'), directory!]
    })

    expect(copied).toMatchObject({
      ok: true,
      data: {
        added: [{ fileName: '有效资料.txt' }],
        failed: [{ path: expect.stringContaining('missing.txt') }, { path: directory }]
      }
    })
    expect(storage.list({ taskId })).toMatchObject({
      ok: true,
      data: [{ fileName: '有效资料.txt' }]
    })
    database.close()
  })

  it('不允许把任务自身目录中的文件复制回同一任务', async () => {
    const { database, groupId, rootPath, storage } = fixture()
    await storage.setRootDirectory({ path: rootPath })
    const taskId = await createTask(database, groupId, storage, rootPath)
    const taskFolder = database
      .prepare('SELECT folder_path FROM attachment_tasks WHERE id = ?')
      .get(taskId) as { folder_path: string }
    const internal = join(taskFolder.folder_path, '已有.txt')
    writeFileSync(internal, '已有资料')

    expect(await storage.addFilesToTask({ taskId, paths: [internal] })).toMatchObject({
      ok: true,
      data: { added: [], failed: [{ path: internal }] }
    })
    database.close()
  })

  it('只允许读取任务目录内的图片预览，不返回普通文件或越界路径', async () => {
    const { database, groupId, rootPath, storage } = fixture()
    await storage.setRootDirectory({ path: rootPath })
    const taskId = await createTask(database, groupId, storage, rootPath)
    const image = join(directory!, '封面.jpg')
    const text = join(directory!, '说明.txt')
    writeFileSync(image, '图片字节')
    writeFileSync(text, '普通文本')
    const copied = await storage.addFilesToTask({ taskId, paths: [image, text] })
    if (!copied.ok) throw new Error('有效资料应复制成功')

    expect(await storage.previewImage({ id: copied.data.added[0].id })).toMatchObject({
      ok: true,
      data: { dataUrl: `data:image/jpeg;base64,${Buffer.from('图片字节').toString('base64')}` }
    })
    expect(await storage.previewImage({ id: copied.data.added[1].id })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' }
    })
    database
      .prepare('UPDATE attachments SET relative_path = ? WHERE id = ?')
      .run('../outside.jpg', copied.data.added[0].id)
    expect(await storage.previewImage({ id: copied.data.added[0].id })).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION' }
    })
    database.close()
  })

  it('删除资料索引和任务文件夹中的副本，但保留原始文件', async () => {
    const { database, groupId, rootPath, storage } = fixture()
    await storage.setRootDirectory({ path: rootPath })
    const taskId = await createTask(database, groupId, storage, rootPath)
    const source = join(directory!, '原始说明.txt')
    writeFileSync(source, '原始内容')
    const added = await storage.addFilesToTask({ taskId, paths: [source] })
    if (!added.ok) throw new Error('资料应复制成功')
    const attachment = added.data.added[0]
    const taskFolder = database
      .prepare('SELECT folder_path FROM attachment_tasks WHERE id = ?')
      .get(taskId) as { folder_path: string }
    const storedPath = join(taskFolder.folder_path, attachment.relativePath)

    expect(await storage.remove({ id: attachment.id })).toEqual({ ok: true, data: { taskId } })
    expect(storage.list({ taskId })).toEqual({ ok: true, data: [] })
    expect(() => readFileSync(storedPath)).toThrow()
    expect(readFileSync(source, 'utf8')).toBe('原始内容')
    expect(await storage.remove({ id: attachment.id })).toMatchObject({
      ok: false,
      error: { code: 'NOT_FOUND' }
    })
    database.close()
  })

  it('资料副本已丢失时仍可删除资料索引', async () => {
    const { database, groupId, rootPath, storage } = fixture()
    await storage.setRootDirectory({ path: rootPath })
    const taskId = await createTask(database, groupId, storage, rootPath)
    const source = join(directory!, '已丢失.txt')
    writeFileSync(source, '原始内容')
    const added = await storage.addFilesToTask({ taskId, paths: [source] })
    if (!added.ok) throw new Error('资料应复制成功')
    const attachment = added.data.added[0]
    const taskFolder = database
      .prepare('SELECT folder_path FROM attachment_tasks WHERE id = ?')
      .get(taskId) as { folder_path: string }
    rmSync(join(taskFolder.folder_path, attachment.relativePath))

    expect(await storage.remove({ id: attachment.id })).toEqual({
      ok: true,
      data: { taskId }
    })
    expect(storage.list({ taskId })).toEqual({ ok: true, data: [] })
    database.close()
  })

  it('重新选择资料目录后，既有任务的资料仍然可以访问', async () => {
    const { database, groupId, rootPath, storage } = fixture()
    await storage.setRootDirectory({ path: rootPath })
    const taskId = await createTask(database, groupId, storage, rootPath)
    const source = join(directory!, '原始说明.txt')
    writeFileSync(source, '原始内容')
    const added = await storage.addFilesToTask({ taskId, paths: [source] })
    if (!added.ok) throw new Error('资料应复制成功')
    const attachment = added.data.added[0]

    // 重新选择资料目录只用于新建任务，已有任务文件夹不移动，资料仍应可用。
    const anotherRoot = join(directory!, '新资料')
    mkdirSync(anotherRoot)
    expect(await storage.setRootDirectory({ path: anotherRoot })).toEqual({
      ok: true,
      data: anotherRoot
    })

    const found = await storage.get({ id: attachment.id })
    expect(found.ok).toBe(true)
    if (!found.ok) throw new Error('更换资料目录后既有资料应仍可访问')
    expect(readFileSync(found.data.absolutePath, 'utf8')).toBe('原始内容')
    database.close()
  })

  it('资料副本无法删除时保留资料索引并报错', async () => {
    const { database, groupId, rootPath, storage } = fixture()
    await storage.setRootDirectory({ path: rootPath })
    const taskId = await createTask(database, groupId, storage, rootPath)
    const source = join(directory!, '只读说明.txt')
    writeFileSync(source, '原始内容')
    const added = await storage.addFilesToTask({ taskId, paths: [source] })
    if (!added.ok) throw new Error('资料应复制成功')
    const attachment = added.data.added[0]
    const taskFolder = database
      .prepare('SELECT folder_path FROM attachment_tasks WHERE id = ?')
      .get(taskId) as { folder_path: string }
    const filesDirectory = join(taskFolder.folder_path, 'files')
    chmodSync(filesDirectory, 0o555)

    const result = await storage.remove({ id: attachment.id })

    chmodSync(filesDirectory, 0o755)
    // 以特权用户运行时权限检查会被绕过，此时删除仍会成功。
    if (typeof process.getuid === 'function' && process.getuid() === 0) {
      expect(result.ok).toBe(true)
      database.close()
      return
    }
    expect(result).toMatchObject({ ok: false, error: { code: 'INTERNAL' } })
    const listed = storage.list({ taskId })
    expect(listed.ok && listed.data).toHaveLength(1)
    database.close()
  })
})
