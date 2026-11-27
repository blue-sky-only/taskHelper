import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type {
  ApiResult,
  Attachment,
  AttachmentSubtask,
  AttachmentTask,
  Countdown,
  Group,
  GroupWithCount,
  FocusSession,
  FocusSnapshot,
  FocusStats,
  FocusTaskTarget,
  TaskLink,
  TaskHelperApi,
  Tag,
  TemporaryItem,
  QuadrantEntry
} from '../../shared/api'
import App from './App'

const empty = <T,>(): ApiResult<T> => ({ ok: true, data: [] as T })

function makeTaskDrag(): (
  type: string,
  target: Element,
  clientY?: number,
  relatedTarget?: Element
) => MouseEvent {
  const payload = new Map<string, string>()
  const dataTransfer = {
    effectAllowed: 'none',
    dropEffect: 'none',
    get types() {
      return [...payload.keys()]
    },
    files: [],
    setData: (type: string, value: string): void => {
      payload.set(type, value)
    },
    getData: (type: string): string => payload.get(type) ?? ''
  }
  return (type, target, clientY, relatedTarget) => {
    const event = new MouseEvent(type, { bubbles: true, cancelable: true, clientY, relatedTarget })
    Object.defineProperty(event, 'dataTransfer', { value: dataTransfer })
    fireEvent(target, event)
    return event
  }
}

function makeApi(overrides: Record<string, unknown> = {}): {
  api: TaskHelperApi
  group: Group
  item: TemporaryItem
  attachmentTask: AttachmentTask
  tag: Tag
} {
  const group: Group = {
    id: 'group-1',
    name: '工作',
    createdAt: '2026-10-27T00:00:00.000Z',
    updatedAt: '2026-10-27T00:00:00.000Z'
  }
  const item: TemporaryItem = {
    id: 'item-1',
    groupId: group.id,
    title: '交付报告',
    dueAt: '2026-10-28T09:00:00.000Z',
    reminderAt: null,
    completedAt: null,
    createdAt: group.createdAt,
    updatedAt: group.updatedAt
  }
  const attachmentTask: AttachmentTask = {
    id: 'attachment-1',
    groupId: group.id,
    title: '客户提案',
    introduction: '整理客户资料',
    content: '完成第一版方案',
    dueAt: '2026-10-30T09:00:00.000Z',
    reminderAt: null,
    completedAt: null,
    archivedAt: null,
    folderPath: '/tmp/客户提案-attachment-1',
    createdAt: group.createdAt,
    updatedAt: group.updatedAt
  }
  const links: TaskLink[] = []
  const tag: Tag = {
    id: 'tag-1',
    name: '客户',
    color: '#368A82',
    createdAt: group.createdAt,
    updatedAt: group.updatedAt
  }
  const countdown = {
    id: 'countdown-1',
    title: '生日',
    targetDate: '2026-12-01',
    yearly: true,
    note: '',
    style: 'ocean' as const,
    sortOrder: 0,
    createdAt: group.createdAt,
    updatedAt: group.updatedAt
  }
  const api = {
    countdowns: {
      list: vi.fn(async () => ({ ok: true, data: [] })),
      create: vi.fn(async () => ({ ok: true, data: countdown })),
      update: vi.fn(async () => ({ ok: true, data: countdown })),
      delete: vi.fn(async () => ({ ok: true, data: undefined })),
      reorder: vi.fn(async () => ({ ok: true, data: undefined }))
    },
    habits: {
      list: vi.fn(async () => ({ ok: true, data: [] })),
      create: vi.fn(async () => ({ ok: true, data: {} })),
      update: vi.fn(async () => ({ ok: true, data: {} })),
      archive: vi.fn(async () => ({ ok: true, data: {} })),
      restore: vi.fn(async () => ({ ok: true, data: {} })),
      delete: vi.fn(async () => ({ ok: true, data: undefined })),
      reorder: vi.fn(async () => ({ ok: true, data: undefined })),
      listCheckIns: vi.fn(async () => ({ ok: true, data: [] })),
      toggleCheckIn: vi.fn(async () => ({ ok: true, data: null })),
      getStats: vi.fn(async () => ({
        ok: true,
        data: { currentStreak: 0, bestStreak: 0, totalCheckIns: 0, recentCheckIns: [] }
      }))
    },
    groups: {
      list: vi.fn(async () => ({ ok: true, data: [group] })),
      listWithCounts: vi.fn(async () => ({ ok: true, data: [{ ...group, pendingCount: 0 }] })),
      reorder: vi.fn(async () => ({ ok: true, data: undefined })),
      create: vi.fn(async ({ name }: { name: string }) => ({ ok: true, data: { ...group, name } })),
      rename: vi.fn(async () => ({ ok: true, data: group })),
      delete: vi.fn(async () => ({ ok: true, data: undefined }))
    },
    temporaryItems: {
      list: vi.fn(async () => ({ ok: true, data: [] })),
      reorder: vi.fn(async () => ({ ok: true, data: undefined })),
      create: vi.fn(async () => ({ ok: true, data: item })),
      update: vi.fn(async () => ({ ok: true, data: item })),
      convertToAttachmentTask: vi.fn(async () => ({ ok: true, data: attachmentTask })),
      delete: vi.fn(async () => ({ ok: true, data: undefined })),
      setCompleted: vi.fn(async () => ({
        ok: true,
        data: { ...item, completedAt: '2026-10-27T10:00:00.000Z' }
      }))
    },
    attachmentTasks: {
      list: vi.fn(async () => ({ ok: true, data: [] as AttachmentTask[] })),
      reorder: vi.fn(async () => ({ ok: true, data: undefined })),
      get: vi.fn(async () => ({ ok: true, data: attachmentTask })),
      create: vi.fn(async () => ({ ok: true, data: attachmentTask })),
      update: vi.fn(async () => ({ ok: true, data: attachmentTask })),
      setCompleted: vi.fn(async () => ({ ok: true, data: attachmentTask })),
      archive: vi.fn(async () => ({ ok: true, data: attachmentTask })),
      restore: vi.fn(async () => ({ ok: true, data: attachmentTask })),
      setTags: vi.fn(async () => ({ ok: true, data: [] as Tag[] }))
    },
    subtasks: {
      list: vi.fn(async () => ({ ok: true, data: [] as AttachmentSubtask[] })),
      create: vi.fn(async () => ({ ok: true, data: {} as AttachmentSubtask })),
      update: vi.fn(async () => ({ ok: true, data: {} as AttachmentSubtask })),
      setCompleted: vi.fn(async () => ({ ok: true, data: {} as AttachmentSubtask })),
      delete: vi.fn(async () => ({ ok: true, data: undefined }))
    },
    files: {
      chooseRootDirectory: vi.fn(async () => ({
        ok: true,
        data: { launchAtLogin: false, lastSelectedGroupId: null, attachmentRootDirectory: '/tmp' }
      })),
      chooseAndAddToTask: vi.fn(async () => ({
        ok: true,
        data: { canceled: false, added: [] as Attachment[], failed: [] }
      })),
      addDroppedToTask: vi.fn(async () => ({
        ok: true,
        data: { canceled: false, added: [] as Attachment[], failed: [] }
      })),
      addPathsToTask: vi.fn(async () => ({
        ok: true,
        data: { canceled: false, added: [] as Attachment[], failed: [] }
      })),
      readClipboardFiles: vi.fn(async () => ({ ok: true, data: [] })),
      list: vi.fn(async () => ({ ok: true, data: [] as Attachment[] })),
      open: vi.fn(async () => ({ ok: true, data: undefined })),
      showInFolder: vi.fn(async () => ({ ok: true, data: undefined })),
      remove: vi.fn(async () => ({ ok: true, data: undefined })),
      openTaskFolder: vi.fn(async () => ({ ok: true, data: undefined }))
    },
    taskLinks: {
      list: vi.fn(async () => ({ ok: true, data: links })),
      create: vi.fn(
        async (input: { taskId: string; title: string; url: string; note?: string }) => {
          const link: TaskLink = {
            id: `link-${links.length + 1}`,
            taskId: input.taskId,
            title: input.title,
            url: input.url,
            note: input.note ?? '',
            createdAt: new Date(Date.now() + links.length).toISOString(),
            updatedAt: new Date().toISOString()
          }
          links.push(link)
          return { ok: true, data: link }
        }
      ),
      update: vi.fn(async (input: { id: string; title: string; url: string; note: string }) => {
        const index = links.findIndex((link) => link.id === input.id)
        const link = { ...links[index], ...input, updatedAt: new Date().toISOString() }
        links[index] = link
        return { ok: true, data: link }
      }),
      remove: vi.fn(async ({ id }: { id: string }) => {
        const index = links.findIndex((link) => link.id === id)
        if (index >= 0) links.splice(index, 1)
        return { ok: true, data: undefined }
      }),
      open: vi.fn(async () => ({ ok: true, data: undefined }))
    },
    archives: {
      listTemporary: vi.fn(async () => empty<TemporaryItem[]>()),
      restoreTemporary: vi.fn(async () => ({ ok: true, data: item }))
    },
    tags: {
      list: vi.fn(async () => ({ ok: true, data: [] as Tag[] })),
      create: vi.fn(async () => ({ ok: true, data: tag })),
      rename: vi.fn(async () => ({ ok: true, data: tag })),
      delete: vi.fn(async () => ({ ok: true, data: undefined })),
      listForTask: vi.fn(async () => ({ ok: true, data: [] as Tag[] })),
      listForTarget: vi.fn(async () => ({ ok: true, data: [] as Tag[] })),
      setForTarget: vi.fn(async () => ({ ok: true, data: [] as Tag[] }))
    },
    reminders: {
      listNotifications: vi.fn(async () => empty<never[]>()),
      onNotificationsChanged: vi.fn(() => () => undefined)
    },
    settings: {
      get: vi.fn(async () => ({
        ok: true,
        data: {
          launchAtLogin: false,
          lastSelectedGroupId: null,
          attachmentRootDirectory: null,
          theme: 'system'
        }
      })),
      setLaunchAtLogin: vi.fn(async () => ({
        ok: true,
        data: {
          launchAtLogin: true,
          lastSelectedGroupId: null,
          attachmentRootDirectory: null,
          theme: 'system'
        }
      })),
      setLastSelectedGroup: vi.fn(async () => ({
        ok: true,
        data: {
          launchAtLogin: false,
          lastSelectedGroupId: null,
          attachmentRootDirectory: null,
          theme: 'system'
        }
      })),
      setTheme: vi.fn(async ({ theme }: { theme: 'system' | 'light' | 'dark' }) => ({
        ok: true,
        data: {
          launchAtLogin: false,
          lastSelectedGroupId: null,
          attachmentRootDirectory: null,
          theme
        }
      }))
    },
    calendar: { list: vi.fn(async () => ({ ok: true, data: [] })) },
    quadrants: {
      list: vi.fn(async () => ({ ok: true, data: [] as QuadrantEntry[] })),
      set: vi.fn(async () => ({ ok: true, data: undefined }))
    },
    ...overrides
  }
  Object.assign(window, { taskHelper: api })
  return { api: api as unknown as TaskHelperApi, group, item, attachmentTask, tag }
}

afterEach(cleanup)

describe('时间清单 主界面', () => {
  it('侧边栏显示应用名称“时间清单”', async () => {
    makeApi()
    render(<App />)

    expect(await screen.findByText('时间清单')).toBeTruthy()
  })

  it('侧边栏品牌标识是矢量图形，不是文字色块', async () => {
    makeApi()
    const { container } = render(<App />)

    const mark = container.querySelector('.brand-mark')
    expect(mark?.tagName.toLowerCase()).toBe('svg')
    expect(mark?.textContent).toBe('')
  })

  it('可从侧边栏分组菜单打开删除确认', async () => {
    const { group } = makeApi()
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: `更多分组选项：${group.name}` }))
    const menu = screen.getByRole('menu', { name: `分组操作：${group.name}` })
    await user.click(within(menu).getByRole('menuitem', { name: '删除分组' }))

    expect(screen.getByRole('alertdialog', { name: '删除分组？' })).toBeTruthy()
    expect(screen.getByText(/只有没有事项的分组可以删除/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '取消' }))
    expect(screen.getByRole('button', { name: group.name })).toBeTruthy()
  })

  it('确认删除空分组后显示创建分组引导', async () => {
    const { api, group } = makeApi()
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: `更多分组选项：${group.name}` }))
    const menu = screen.getByRole('menu', { name: `分组操作：${group.name}` })
    await user.click(within(menu).getByRole('menuitem', { name: '删除分组' }))
    await user.click(screen.getByRole('button', { name: '确认删除' }))

    expect(await screen.findByRole('heading', { name: '创建第一个分组' })).toBeTruthy()
    expect(api.groups.delete).toHaveBeenCalledWith({ id: group.id })
  })

  it('分组含任务而被拒绝删除时保留分组并显示原因', async () => {
    const { group } = makeApi()
    const { api } = makeApi({
      groups: {
        ...makeApiGroupsEmpty(),
        list: vi.fn(async () => ({ ok: true as const, data: [group] })),
        listWithCounts: vi.fn(async () => ({
          ok: true as const,
          data: [{ ...group, pendingCount: 0 }]
        })),
        delete: vi.fn(async () => ({
          ok: false as const,
          error: { code: 'GROUP_NOT_EMPTY' as const, message: '请先删除分组中的事项。' }
        }))
      }
    })
    const user = userEvent.setup()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: `更多分组选项：${group.name}` }))
    const menu = screen.getByRole('menu', { name: `分组操作：${group.name}` })
    await user.click(within(menu).getByRole('menuitem', { name: '删除分组' }))
    await user.click(screen.getByRole('button', { name: '确认删除' }))

    expect((await screen.findByRole('alert')).textContent).toContain('请先删除分组中的事项。')
    expect(screen.getByRole('button', { name: group.name })).toBeTruthy()
    expect(api.groups.delete).toHaveBeenCalledWith({ id: group.id })
  })

  it('侧边栏可打开习惯页面', async () => {
    const { api } = makeApi()
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: '习惯' }))
    expect(await screen.findByRole('heading', { name: '习惯' })).toBeTruthy()
    expect(api.habits.list).toHaveBeenCalled()
  })

  it('侧边栏可打开专注页面', async () => {
    const { api } = makeApi()
    const focusState: FocusSnapshot = {
      settings: { focusMinutes: 25, breakMinutes: 5 },
      active: null
    }
    const target: FocusTaskTarget = {
      type: 'temporaryItem',
      id: 'focus-item',
      title: '专注事项',
      groupName: '工作'
    }
    const session: FocusSession = {
      id: 'session',
      startedAt: new Date().toISOString(),
      endedAt: new Date().toISOString(),
      durationSeconds: 1500,
      completed: true,
      target
    }
    const stats: FocusStats = {
      todayPomodoros: 0,
      todayMinutes: 0,
      totalPomodoros: 0,
      totalMinutes: 0
    }
    api.focus = {
      getState: vi.fn(async () => ({ ok: true as const, data: focusState })),
      getTargets: vi.fn(async () => ({ ok: true as const, data: [target] })),
      start: vi.fn(async () => ({ ok: true as const, data: focusState })),
      startBreak: vi.fn(async () => ({ ok: true as const, data: focusState })),
      pause: vi.fn(async () => ({ ok: true as const, data: focusState })),
      resume: vi.fn(async () => ({ ok: true as const, data: focusState })),
      finish: vi.fn(async () => ({ ok: true as const, data: { state: focusState, session } })),
      setDurations: vi.fn(async () => ({ ok: true as const, data: focusState.settings })),
      listSessions: vi.fn(async () => ({ ok: true as const, data: [session] })),
      getStats: vi.fn(async () => ({ ok: true as const, data: stats }))
    }
    const user = userEvent.setup()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: '专注' }))
    expect(await screen.findByRole('heading', { name: '专注' })).toBeTruthy()
    expect(api.focus.getState).toHaveBeenCalled()
  })

  it('打开倒数日页面并创建一个事件卡片', async () => {
    const user = userEvent.setup()
    const { api } = makeApi()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: '倒数日' }))
    expect(await screen.findByRole('heading', { name: '倒数日' })).toBeTruthy()
    expect(screen.getByText('还没有倒数日。添加一个重要日期开始记录。')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '新建倒数日' }))
    await user.type(screen.getByRole('textbox', { name: '倒数日名称' }), '生日')
    await user.type(screen.getByLabelText('目标日期'), '2026-12-01')
    await user.click(screen.getByRole('button', { name: '保存倒数日' }))

    expect(api.countdowns.create).toHaveBeenCalledWith(
      expect.objectContaining({
        title: '生日',
        targetDate: '2026-12-01',
        yearly: false,
        style: 'ocean'
      })
    )
    expect(await screen.findByText('生日')).toBeTruthy()
  })

  it('排序保存期间切换分组不会把旧分组的事项写回', async () => {
    const user = userEvent.setup()
    const { api, item, group } = makeApi()
    const secondGroup: Group = {
      id: 'group-2',
      name: '生活',
      createdAt: group.createdAt,
      updatedAt: group.updatedAt
    }
    const secondItem: TemporaryItem = {
      ...item,
      id: 'item-2',
      groupId: secondGroup.id,
      title: '生活事项'
    }
    const secondGroupItem: TemporaryItem = {
      ...item,
      id: 'item-3',
      groupId: group.id,
      title: '第二项工作'
    }
    api.groups.listWithCounts = vi.fn(async () => ({
      ok: true as const,
      data: [
        { ...group, pendingCount: 2 },
        { ...secondGroup, pendingCount: 1 }
      ]
    }))
    api.temporaryItems.list = vi.fn(async ({ groupId }: { groupId: string }) => ({
      ok: true as const,
      data: groupId === group.id ? [item, secondGroupItem] : [secondItem]
    }))
    // 排序请求挂起，等待期间切换分组。
    let releaseReorder: (() => void) | undefined
    api.temporaryItems.reorder = vi.fn(async () => {
      await new Promise<void>((resolve) => {
        releaseReorder = resolve
      })
      return { ok: true as const, data: undefined }
    })

    render(<App />)
    await user.click(await screen.findByRole('button', { name: '工作' }))
    const list = within(await screen.findByRole('region', { name: '临时清单' }))
    const handle = await list.findByRole('button', { name: '拖动事项：交付报告' })
    const row = list.getAllByRole('listitem')[1]
    vi.spyOn(row, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 100, 300, 60))
    const drag = makeTaskDrag()

    drag('dragstart', handle)
    drag('dragover', row, 150)
    drag('drop', row, 150)

    await waitFor(() => expect(api.temporaryItems.reorder).toHaveBeenCalled())
    await user.click(screen.getByRole('button', { name: '生活' }))
    await screen.findByText('生活事项')
    releaseReorder?.()

    await waitFor(() => expect(api.temporaryItems.reorder).toHaveBeenCalled())
    // 旧分组的事项不应被写回当前分组。
    expect(screen.queryByText('交付报告')).toBeNull()
    expect(screen.getByText('生活事项')).toBeTruthy()
  })

  it('提交新事项后切换分组不会把新事项追加到别的分组', async () => {
    const user = userEvent.setup()
    const { api, item, group } = makeApi()
    const secondGroup: Group = {
      id: 'group-2',
      name: '生活',
      createdAt: group.createdAt,
      updatedAt: group.updatedAt
    }
    const secondItem: TemporaryItem = {
      ...item,
      id: 'item-2',
      groupId: secondGroup.id,
      title: '生活事项'
    }
    api.groups.listWithCounts = vi.fn(async () => ({
      ok: true as const,
      data: [
        { ...group, pendingCount: 1 },
        { ...secondGroup, pendingCount: 1 }
      ]
    }))
    api.temporaryItems.list = vi.fn(async ({ groupId }: { groupId: string }) => ({
      ok: true as const,
      data: groupId === group.id ? [item] : [secondItem]
    }))
    const createdItem: TemporaryItem = { ...item, id: 'item-new', title: '新事项' }
    let releaseCreate: (() => void) | undefined
    api.temporaryItems.create = vi.fn(async () => {
      await new Promise<void>((resolve) => {
        releaseCreate = resolve
      })
      return { ok: true as const, data: createdItem }
    })

    render(<App />)
    await user.click(await screen.findByRole('button', { name: '工作' }))
    await user.click(await screen.findByRole('button', { name: '＋ 添加事项' }))
    const dialog = await screen.findByRole('dialog', { name: '添加事项' })
    await user.type(within(dialog).getByLabelText('事项名称'), '新事项')
    await user.type(within(dialog).getByLabelText('截止日期和时间'), '2026-10-30T09:00')
    await user.click(within(dialog).getByRole('button', { name: '保存事项' }))

    await waitFor(() => expect(api.temporaryItems.create).toHaveBeenCalled())
    await user.click(screen.getByRole('button', { name: '生活' }))
    await screen.findByText('生活事项')
    releaseCreate?.()

    await waitFor(() => expect(api.temporaryItems.create).toHaveBeenCalled())
    expect(screen.queryByText('新事项')).toBeNull()
    expect(screen.getByText('生活事项')).toBeTruthy()
  })

  it('快速切换分组时只展示最后选中分组的事项', async () => {
    const user = userEvent.setup()
    const { api, item, group } = makeApi()
    const secondGroup: Group = {
      id: 'group-2',
      name: '生活',
      createdAt: group.createdAt,
      updatedAt: group.updatedAt
    }
    const secondItem: TemporaryItem = {
      ...item,
      id: 'item-2',
      groupId: secondGroup.id,
      title: '生活事项'
    }
    api.groups.listWithCounts = vi.fn(async () => ({
      ok: true as const,
      data: [
        { ...group, pendingCount: 1 },
        { ...secondGroup, pendingCount: 1 }
      ]
    }))

    // 第一个分组的响应被延迟，第二个分组先返回，迟到的旧响应不应覆盖新状态。
    api.temporaryItems.list = vi.fn(async ({ groupId }: { groupId: string }) => {
      if (groupId === group.id) {
        await new Promise((resolve) => setTimeout(resolve, 50))
        return { ok: true as const, data: [item] }
      }
      return { ok: true as const, data: [secondItem] }
    })

    render(<App />)
    await user.click(await screen.findByRole('button', { name: '工作' }))
    await user.click(screen.getByRole('button', { name: '生活' }))

    expect(await screen.findByText('生活事项')).toBeTruthy()
    await new Promise((resolve) => setTimeout(resolve, 120))
    expect(screen.queryByText('交付报告')).toBeNull()
    expect(screen.getByText('生活事项')).toBeTruthy()
  })

  it('跨过午夜后倒数日的天数立即更新', async () => {
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2026-12-24T23:59:00'))
    try {
      const { api } = makeApi()
      const countdown: Countdown = {
        id: 'countdown-cross-day',
        title: '跨天事件',
        targetDate: '2026-12-25',
        yearly: false,
        note: '',
        style: 'ocean',
        sortOrder: 0,
        createdAt: '2026-10-30T00:00:00.000Z',
        updatedAt: '2026-10-30T00:00:00.000Z'
      }
      api.countdowns.list = vi.fn(async () => ({ ok: true as const, data: [countdown] }))
      render(<App />)

      await act(async () => {
        await vi.advanceTimersByTimeAsync(0)
      })
      fireEvent.click(screen.getByRole('button', { name: '倒数日' }))
      await act(async () => {
        await vi.advanceTimersByTimeAsync(0)
      })

      expect(screen.getByLabelText('还有 1 天')).toBeTruthy()

      // 没有任何未完成且未过期的事项，只能靠午夜推进时钟。
      vi.setSystemTime(new Date('2026-12-25T00:01:00'))
      await act(async () => {
        await vi.advanceTimersByTimeAsync(2 * 60 * 1000)
      })

      expect(screen.getByLabelText('今天')).toBeTruthy()
    } finally {
      vi.useRealTimers()
    }
  })

  it('支持通过卡片拖放调整顺序并写入本机排序', async () => {
    const { api } = makeApi()
    const first: Countdown = {
      id: 'first',
      title: '第一个',
      targetDate: '2026-12-01',
      yearly: false,
      note: '',
      style: 'ocean',
      sortOrder: 0,
      createdAt: '2026-10-30T00:00:00.000Z',
      updatedAt: '2026-10-30T00:00:00.000Z'
    }
    const second: Countdown = { ...first, id: 'second', title: '第二个', sortOrder: 1 }
    api.countdowns.list = vi.fn(async () => ({ ok: true as const, data: [first, second] }))
    render(<App />)
    await userEvent.setup().click(await screen.findByRole('button', { name: '倒数日' }))
    const firstCard = (await screen.findByText('第一个')).closest('article')!
    const secondCard = screen.getByText('第二个').closest('article')!
    const dataTransfer = {
      setData: vi.fn(),
      getData: vi.fn(() => 'first'),
      effectAllowed: 'move',
      dropEffect: 'move'
    }

    fireEvent.dragStart(screen.getByRole('button', { name: '拖动倒数日：第一个' }), {
      dataTransfer
    })
    fireEvent.dragOver(secondCard, { dataTransfer })
    fireEvent.drop(secondCard, { dataTransfer })

    await waitFor(() =>
      expect(api.countdowns.reorder).toHaveBeenCalledWith({ orderedIds: ['second', 'first'] })
    )
    expect(
      firstCard.compareDocumentPosition(secondCard) & Node.DOCUMENT_POSITION_PRECEDING
    ).toBeTruthy()
  })

  it('侧边栏标签页创建的标签可供临时事项选择', async () => {
    const user = userEvent.setup()
    const { api, tag } = makeApi()
    api.tags.create = vi.fn(async ({ name, color }: { name: string; color: string }) => ({
      ok: true as const,
      data: { ...tag, name, color }
    }))
    render(<App />)

    await user.click(await screen.findByRole('button', { name: '标签' }))
    expect(await screen.findByRole('heading', { name: '标签' })).toBeTruthy()
    await user.type(screen.getByLabelText('新标签名称'), '临时分类')
    await user.click(screen.getByRole('button', { name: '创建标签' }))
    expect(await screen.findByText('临时分类')).toBeTruthy()
    expect(api.tags.create).toHaveBeenCalledWith({ name: '临时分类', color: '#368A82' })

    await user.click(screen.getByRole('button', { name: '工作' }))
    await user.click(await screen.findByRole('button', { name: '＋ 添加事项' }))
    const dialog = await screen.findByRole('dialog', { name: '添加事项' })
    expect(within(dialog).getByLabelText('使用标签：临时分类')).toBeTruthy()
  })

  it('侧边栏标签页可改名并在确认后删除标签', async () => {
    const user = userEvent.setup()
    const { api, tag } = makeApi()
    api.tags.list = vi.fn(async () => ({ ok: true as const, data: [tag] }))
    api.tags.rename = vi.fn(async ({ id, name }: { id: string; name: string }) => ({
      ok: true as const,
      data: { ...tag, id, name }
    }))
    render(<App />)

    await user.click(await screen.findByRole('button', { name: '标签' }))
    await user.click(await screen.findByRole('button', { name: '改名标签：客户' }))
    await user.clear(screen.getByLabelText('标签名称 客户'))
    await user.type(screen.getByLabelText('标签名称 客户'), '重点')
    await user.click(screen.getByRole('button', { name: '保存名称' }))
    expect(await screen.findByText('重点')).toBeTruthy()
    expect(api.tags.rename).toHaveBeenCalledWith({ id: tag.id, name: '重点' })

    await user.click(screen.getByRole('button', { name: '删除标签：重点' }))
    const confirmation = screen.getByRole('alertdialog', { name: '确认删除标签 重点' })
    await user.click(within(confirmation).getByRole('button', { name: '确认删除标签' }))
    await waitFor(() => expect(api.tags.delete).toHaveBeenCalledWith({ id: tag.id }))
    expect(screen.queryByText('重点')).toBeNull()
  })

  it('四象限看板显示跨分组任务并通过右键菜单切换象限', async () => {
    const user = userEvent.setup()
    const { api, group, tag } = makeApi()
    const entry: QuadrantEntry = {
      id: 'item-1',
      groupId: group.id,
      groupName: group.name,
      title: '交付报告',
      targetType: 'temporaryItem',
      dueAt: '2026-10-30T09:00:00.000Z',
      completedAt: null,
      quadrant: 'urgentImportant',
      tags: [tag]
    }
    api.quadrants.list = vi.fn(async () => ({ ok: true as const, data: [entry] }))
    render(<App />)

    await user.click(await screen.findByRole('button', { name: '四象限' }))

    expect(await screen.findByRole('heading', { name: '四象限' })).toBeTruthy()
    expect(screen.getByText('交付报告')).toBeTruthy()
    expect(screen.getByText('客户')).toBeTruthy()
    expect(api.quadrants.list).toHaveBeenCalledWith({})
    const card = screen.getByRole('button', { name: /交付报告/ })
    expect(card.hasAttribute('draggable')).toBe(false)
    fireEvent.contextMenu(card)
    await user.click(await screen.findByRole('menuitem', { name: '重要不紧急' }))
    expect(api.quadrants.set).toHaveBeenCalledWith({
      targetType: 'temporaryItem',
      targetId: entry.id,
      quadrant: 'importantNotUrgent'
    })
    fireEvent.keyDown(screen.getByRole('button', { name: /交付报告/ }), {
      key: 'F10',
      shiftKey: true
    })
    const clearQuadrant = await screen.findByRole('menuitem', { name: '清除象限分类' })
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: '重要且紧急' }))
    )
    await user.click(clearQuadrant)
    expect(api.quadrants.set).toHaveBeenLastCalledWith({
      targetType: 'temporaryItem',
      targetId: entry.id,
      quadrant: null
    })
  })

  it('截止日期填入不存在的日期时给出提示且不保存', async () => {
    const user = userEvent.setup()
    const { api } = makeApi()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: '＋ 添加事项' }))
    const dialog = await screen.findByRole('dialog', { name: '添加事项' })
    await user.type(within(dialog).getByLabelText('事项名称'), '日期不存在的事项')
    await user.type(within(dialog).getByLabelText('截止日期和时间'), '2026-02-30T10:00')

    await user.click(within(dialog).getByRole('button', { name: '保存事项' }))

    await waitFor(() =>
      expect(within(dialog).getByRole('alert').textContent).toContain('有效的截止时间')
    )
    expect(api.temporaryItems.create).not.toHaveBeenCalled()
  })

  it('截止日期填入格式非法的内容时给出提示且不保存', async () => {
    const user = userEvent.setup()
    const { api } = makeApi()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: '＋ 添加事项' }))
    const dialog = await screen.findByRole('dialog', { name: '添加事项' })
    await user.type(within(dialog).getByLabelText('事项名称'), '日期格式非法的事项')
    await user.type(within(dialog).getByLabelText('截止日期和时间'), '2026-13-01T10:00')

    await user.click(within(dialog).getByRole('button', { name: '保存事项' }))

    await waitFor(() =>
      expect(within(dialog).getByRole('alert').textContent).toContain('有效的截止时间')
    )
    expect(api.temporaryItems.create).not.toHaveBeenCalled()
  })

  it('临时事项可保存四象限和自定义分类标签', async () => {
    const user = userEvent.setup()
    const { api, tag } = makeApi()
    api.tags.list = vi.fn(async () => ({ ok: true as const, data: [tag] }))
    render(<App />)
    await user.click(await screen.findByRole('button', { name: '＋ 添加事项' }))
    const dialog = await screen.findByRole('dialog', { name: '添加事项' })
    await user.type(within(dialog).getByLabelText('事项名称'), '带分类的事项')
    await user.type(within(dialog).getByLabelText('截止日期和时间'), '2026-10-30T09:00')
    await user.selectOptions(within(dialog).getByLabelText('四象限分类'), 'urgentImportant')
    await user.click(within(dialog).getByLabelText('使用标签：客户'))
    await user.click(within(dialog).getByRole('button', { name: '保存事项' }))
    await waitFor(() =>
      expect(api.quadrants.set).toHaveBeenCalledWith({
        targetType: 'temporaryItem',
        targetId: 'item-1',
        quadrant: 'urgentImportant'
      })
    )
    expect(api.tags.setForTarget).toHaveBeenCalledWith({
      targetType: 'temporaryItem',
      targetId: 'item-1',
      tagIds: [tag.id]
    })
  })

  it('可在临时事项编辑弹窗中确认转换为附件任务', async () => {
    const user = userEvent.setup()
    const { api, item, attachmentTask } = makeApi()
    api.temporaryItems.list = vi.fn(async () => ({ ok: true as const, data: [item] }))
    api.temporaryItems.convertToAttachmentTask = vi.fn(async (input) => ({
      ok: true as const,
      data: {
        ...attachmentTask,
        title: input.title,
        dueAt: input.dueAt,
        reminderAt: input.reminderAt
      }
    }))
    render(<App />)

    await user.click(await screen.findByRole('button', { name: '更多事项操作：交付报告' }))
    await user.click(screen.getByRole('menuitem', { name: '编辑' }))
    const editDialog = await screen.findByRole('dialog', { name: '编辑事项' })
    const titleInput = within(editDialog).getByLabelText('事项名称')
    await user.clear(titleInput)
    await user.type(titleInput, '转成项目任务')
    await user.click(within(editDialog).getByRole('button', { name: '转为附件任务' }))

    const confirmation = await screen.findByRole('alertdialog', { name: '确认转换为附件任务' })
    expect(api.temporaryItems.convertToAttachmentTask).not.toHaveBeenCalled()
    expect(screen.getByText('交付报告')).toBeTruthy()
    await user.click(within(confirmation).getByRole('button', { name: '确认转换' }))

    await waitFor(() =>
      expect(api.temporaryItems.convertToAttachmentTask).toHaveBeenCalledWith({
        id: item.id,
        title: '转成项目任务',
        dueAt: item.dueAt,
        reminderAt: null,
        tagIds: [],
        quadrant: null
      })
    )
    expect(await screen.findByText('转成项目任务')).toBeTruthy()
    expect(screen.queryByText('交付报告')).toBeNull()
  })

  it('转换时缺少资料目录可重新选择，原事项保持待转换状态', async () => {
    const user = userEvent.setup()
    const { api, item, attachmentTask } = makeApi()
    api.temporaryItems.list = vi.fn(async () => ({ ok: true as const, data: [item] }))
    api.temporaryItems.convertToAttachmentTask = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false as const,
        error: { code: 'ROOT_NOT_SET', message: '请先选择附件根目录。' }
      })
      .mockResolvedValueOnce({ ok: true as const, data: attachmentTask })
    render(<App />)

    await user.click(await screen.findByRole('button', { name: '更多事项操作：交付报告' }))
    await user.click(screen.getByRole('menuitem', { name: '编辑' }))
    await user.click(
      within(await screen.findByRole('dialog', { name: '编辑事项' })).getByRole('button', {
        name: '转为附件任务'
      })
    )
    const confirmation = await screen.findByRole('alertdialog', { name: '确认转换为附件任务' })
    await user.click(within(confirmation).getByRole('button', { name: '确认转换' }))

    expect(
      await within(confirmation).findByRole('button', { name: '重新选择资料目录' })
    ).toBeTruthy()
    expect(screen.getByText('交付报告')).toBeTruthy()
    await user.click(within(confirmation).getByRole('button', { name: '重新选择资料目录' }))
    expect(api.files.chooseRootDirectory).toHaveBeenCalledOnce()
    await user.click(within(confirmation).getByRole('button', { name: '确认转换' }))

    await waitFor(() => expect(api.temporaryItems.convertToAttachmentTask).toHaveBeenCalledTimes(2))
    expect(await screen.findByText('客户提案')).toBeTruthy()
    expect(screen.queryByText('交付报告')).toBeNull()
  })

  it('点击四象限临时事项卡片会打开来源事项编辑页', async () => {
    const user = userEvent.setup()
    const { api, group } = makeApi()
    const entry: QuadrantEntry = {
      id: 'item-1',
      groupId: group.id,
      groupName: group.name,
      title: '交付报告',
      targetType: 'temporaryItem',
      dueAt: '2026-10-30T09:00:00.000Z',
      completedAt: null,
      quadrant: 'urgentImportant',
      tags: []
    }
    api.quadrants.list = vi.fn(async () => ({ ok: true as const, data: [entry] }))
    api.temporaryItems.list = vi.fn(async () => ({
      ok: true as const,
      data: [
        {
          id: entry.id,
          groupId: entry.groupId,
          title: entry.title,
          dueAt: entry.dueAt,
          reminderAt: null,
          completedAt: null,
          createdAt: group.createdAt,
          updatedAt: group.updatedAt
        }
      ]
    }))
    render(<App />)
    await user.click(await screen.findByRole('button', { name: '四象限' }))
    await user.click(await screen.findByRole('button', { name: /交付报告/ }))
    expect(await screen.findByRole('dialog', { name: '编辑事项' })).toBeTruthy()
    expect(api.temporaryItems.list).toHaveBeenCalledWith({ groupId: group.id })
  })

  it('编辑事项时只显示该事项自己的四象限分类', async () => {
    const user = userEvent.setup()
    const { api, group, item } = makeApi()
    const otherEntry: QuadrantEntry = {
      id: 'item-other',
      groupId: group.id,
      groupName: group.name,
      title: '其他事项',
      targetType: 'temporaryItem',
      dueAt: '2026-10-31T09:00:00.000Z',
      completedAt: null,
      quadrant: 'importantNotUrgent',
      tags: []
    }
    const ownEntry: QuadrantEntry = {
      ...otherEntry,
      id: item.id,
      title: item.title,
      quadrant: 'urgentImportant'
    }
    api.quadrants.list = vi.fn(async () => ({ ok: true as const, data: [otherEntry, ownEntry] }))
    api.temporaryItems.list = vi.fn(async () => ({ ok: true as const, data: [item] }))
    render(<App />)

    await user.click(await screen.findByRole('button', { name: '更多事项操作：交付报告' }))
    await user.click(screen.getByRole('menuitem', { name: '编辑' }))

    const dialog = await screen.findByRole('dialog', { name: '编辑事项' })
    expect(within(dialog).getByLabelText('四象限分类')).toHaveProperty('value', 'urgentImportant')
  })

  it('从全局导航进入月历并以周日开头查询 42 天可见范围', async () => {
    const user = userEvent.setup()
    const { api } = makeApi()
    render(<App />)

    await user.click(await screen.findByRole('button', { name: '日历' }))

    expect(await screen.findByRole('heading', { name: /\d{4}年\d+月/ })).toBeTruthy()
    expect(screen.getAllByRole('gridcell')).toHaveLength(42)
    expect(api.calendar.list).toHaveBeenCalledOnce()
    const range = vi.mocked(api.calendar.list).mock.calls[0][0]
    expect(Date.parse(range.endAt) - Date.parse(range.startAt)).toBe(42 * 24 * 60 * 60 * 1000)
    expect(screen.getByRole('button', { name: '上个月' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '下个月' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '今天' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '下个月' }))
    expect(await screen.findByRole('heading', { name: /\d{4}年\d+月/ })).toBeTruthy()
    expect(api.calendar.list).toHaveBeenCalledTimes(2)
  })

  it('提供完整日历视图并按每种视图查询对应日期范围', async () => {
    const user = userEvent.setup()
    const { api } = makeApi()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: '日历' }))

    const selector = await screen.findByRole('combobox', { name: '日历视图' })
    expect(
      Array.from((selector as HTMLSelectElement).options).map((option) => option.textContent)
    ).toEqual(['日', '周', '月', '年', '日程', '多日（5天）', '多周（2周）'])

    const selectAndReadRange = async (
      value: string,
      callCount: number
    ): Promise<{ startAt: string; endAt: string }> => {
      await user.selectOptions(selector, value)
      await waitFor(() => expect(api.calendar.list).toHaveBeenCalledTimes(callCount))
      return vi.mocked(api.calendar.list).mock.calls[callCount - 1][0]
    }

    const localDaysBetween = (startAt: string, endAt: string): number => {
      const start = new Date(startAt)
      const end = new Date(endAt)
      return (
        (Date.UTC(end.getFullYear(), end.getMonth(), end.getDate()) -
          Date.UTC(start.getFullYear(), start.getMonth(), start.getDate())) /
        86_400_000
      )
    }

    const dayRange = await selectAndReadRange('day', 2)
    expect(localDaysBetween(dayRange.startAt, dayRange.endAt)).toBe(1)
    expect(document.querySelectorAll('.calendar-time-day')).toHaveLength(1)

    const weekRange = await selectAndReadRange('week', 3)
    expect(new Date(weekRange.startAt).getDay()).toBe(0)
    expect(localDaysBetween(weekRange.startAt, weekRange.endAt)).toBe(7)
    expect(document.querySelectorAll('.calendar-time-day')).toHaveLength(7)

    const monthRange = await selectAndReadRange('month', 4)
    expect(localDaysBetween(monthRange.startAt, monthRange.endAt)).toBe(42)

    const yearRange = await selectAndReadRange('year', 5)
    expect(new Date(yearRange.startAt).getMonth()).toBe(0)
    expect(new Date(yearRange.startAt).getDate()).toBe(1)
    expect(new Date(yearRange.endAt).getFullYear()).toBe(
      new Date(yearRange.startAt).getFullYear() + 1
    )

    const agendaRange = await selectAndReadRange('agenda', 6)
    expect(new Date(agendaRange.startAt).getDate()).toBe(1)
    expect(new Date(agendaRange.endAt).getDate()).toBe(1)
    expect(new Date(agendaRange.endAt).getMonth()).toBe(
      (new Date(agendaRange.startAt).getMonth() + 1) % 12
    )

    const multiDayRange = await selectAndReadRange('multi-day', 7)
    expect(localDaysBetween(multiDayRange.startAt, multiDayRange.endAt)).toBe(5)
    expect(document.querySelectorAll('.calendar-time-day')).toHaveLength(5)

    const multiWeekRange = await selectAndReadRange('multi-week', 8)
    expect(new Date(multiWeekRange.startAt).getDay()).toBe(0)
    expect(localDaysBetween(multiWeekRange.startAt, multiWeekRange.endAt)).toBe(14)
    expect(
      screen.getByRole('grid', { name: /两周日历/ }).querySelectorAll('[role="gridcell"]')
    ).toHaveLength(14)
  })

  it('年视图提供全年任务概览，点击日期进入当天视图', async () => {
    const user = userEvent.setup()
    const { api, item, group } = makeApi()
    api.calendar.list = vi.fn(async () => ({
      ok: true as const,
      data: [
        {
          id: item.id,
          groupId: group.id,
          groupName: group.name,
          title: item.title,
          kind: 'temporaryItem' as const,
          dueAt: item.dueAt,
          completedAt: null,
          archivedAt: null
        }
      ]
    }))
    render(<App />)
    await user.click(await screen.findByRole('button', { name: '日历' }))
    await user.selectOptions(await screen.findByRole('combobox', { name: '日历视图' }), 'year')

    expect(await screen.findByRole('region', { name: '10月' })).toBeTruthy()
    expect(screen.getByRole('button', { name: /2026年10月28日，1项任务/ })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: /2026年10月28日，1项任务/ }))

    expect(await screen.findByRole('region', { name: /日程/ })).toBeTruthy()
    expect(await screen.findByRole('button', { name: `${group.name}，${item.title}` })).toBeTruthy()
  })

  it('周视图导航按整周移动并保留周日开周', async () => {
    const user = userEvent.setup()
    const { api } = makeApi()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: '日历' }))
    await user.selectOptions(await screen.findByRole('combobox', { name: '日历视图' }), 'week')
    await waitFor(() => expect(api.calendar.list).toHaveBeenCalledTimes(2))
    const initial = vi.mocked(api.calendar.list).mock.calls[1][0]

    await user.click(screen.getByRole('button', { name: '上一周' }))
    await waitFor(() => expect(api.calendar.list).toHaveBeenCalledTimes(3))
    const previous = vi.mocked(api.calendar.list).mock.calls[2][0]
    const previousStart = new Date(previous.startAt)
    const initialStart = new Date(initial.startAt)
    expect(previousStart.getDay()).toBe(0)
    expect(
      (Date.UTC(initialStart.getFullYear(), initialStart.getMonth(), initialStart.getDate()) -
        Date.UTC(previousStart.getFullYear(), previousStart.getMonth(), previousStart.getDate())) /
        86_400_000
    ).toBe(7)
  })

  it('多周视图用周日开周的两行网格展示完整两周', async () => {
    const user = userEvent.setup()
    const { api } = makeApi()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: '日历' }))
    await user.selectOptions(
      await screen.findByRole('combobox', { name: '日历视图' }),
      'multi-week'
    )

    const grid = await screen.findByRole('grid', { name: /两周日历/ })
    expect(grid.querySelectorAll('[role="gridcell"]')).toHaveLength(14)
    expect(document.querySelectorAll('.calendar-time-day')).toHaveLength(0)
    expect(api.calendar.list).toHaveBeenCalledTimes(2)
  })

  it('日程视图按日期列出任务且完成状态保持可识别', async () => {
    const user = userEvent.setup()
    const { api, item, group } = makeApi()
    api.calendar.list = vi.fn(async () => ({
      ok: true as const,
      data: [
        {
          id: item.id,
          groupId: group.id,
          groupName: group.name,
          title: item.title,
          kind: 'temporaryItem' as const,
          dueAt: item.dueAt,
          completedAt: group.updatedAt,
          archivedAt: null
        }
      ]
    }))
    render(<App />)
    await user.click(await screen.findByRole('button', { name: '日历' }))
    await user.selectOptions(await screen.findByRole('combobox', { name: '日历视图' }), 'agenda')
    await user.click(screen.getByRole('button', { name: '上个月' }))

    const entry = await screen.findByRole('button', {
      name: `已完成，${group.name}，${item.title}`
    })
    expect(entry.className).toContain('is-complete')
    expect(entry.closest('.calendar-agenda-day')).toBeTruthy()
  })

  it('月历显示并置灰已完成事项和已归档附件任务，点击归档任务定位到归档页', async () => {
    const user = userEvent.setup()
    const { api, item, attachmentTask, group } = makeApi()
    const archivedTask = {
      ...attachmentTask,
      completedAt: group.updatedAt,
      archivedAt: group.updatedAt
    }
    api.calendar.list = vi.fn(async () => ({
      ok: true as const,
      data: [
        {
          id: item.id,
          groupId: group.id,
          groupName: group.name,
          title: item.title,
          kind: 'temporaryItem' as const,
          dueAt: item.dueAt,
          completedAt: group.updatedAt,
          archivedAt: null
        },
        {
          id: archivedTask.id,
          groupId: group.id,
          groupName: group.name,
          title: archivedTask.title,
          kind: 'attachmentTask' as const,
          dueAt: archivedTask.dueAt,
          completedAt: archivedTask.completedAt,
          archivedAt: archivedTask.archivedAt
        }
      ]
    }))
    api.attachmentTasks.list = vi.fn(
      async ({ includeArchived }: { groupId: string; includeArchived?: boolean }) => ({
        ok: true as const,
        data: includeArchived ? [archivedTask] : []
      })
    )
    render(<App />)
    await user.click(await screen.findByRole('button', { name: '日历' }))
    await user.click(screen.getByRole('button', { name: '上个月' }))

    const completedItem = await screen.findByRole('button', {
      name: `已完成，${group.name}，${item.title}`
    })
    expect(completedItem.className).toContain('is-complete')
    const completedTask = screen.getByRole('button', {
      name: `已完成，${group.name}，${attachmentTask.title}`
    })
    expect(completedTask.className).toContain('is-complete')
    await user.click(completedTask)

    expect(await screen.findByRole('heading', { name: '归档' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '附件任务' }).getAttribute('aria-pressed')).toBe(
      'true'
    )
    expect(await screen.findByText(attachmentTask.title)).toBeTruthy()
    expect(document.getElementById(`archive-task-${attachmentTask.id}`)).toBeTruthy()
  })

  it('事项行保留截止日期和拖动入口，菜单收起时隐藏删除操作', async () => {
    const user = userEvent.setup()
    const { api, item } = makeApi()
    api.temporaryItems.list = vi.fn(async () => ({ ok: true as const, data: [item] }))
    render(<App />)

    const row = (await screen.findByText(item.title)).closest('li')!
    expect(within(row).getByText(/10月28日/)).toBeTruthy()
    expect(within(row).getByRole('button', { name: '拖动事项：交付报告' }).draggable).toBe(true)
    expect(within(row).queryAllByRole('button', { name: /上移|下移|编辑|删除/ })).toHaveLength(0)
    const trigger = within(row).getByRole('button', { name: '更多事项操作：交付报告' })

    await user.click(trigger)
    await user.keyboard('{End}')
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: '删除' }))
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('menu')).toBeNull()
    expect(document.activeElement).toBe(trigger)

    await user.click(trigger)
    await user.click(within(row).getByText(item.title))
    expect(screen.queryByRole('menu')).toBeNull()

    await user.click(trigger)
    await user.click(screen.getByRole('menuitem', { name: '删除' }))
    expect(screen.getByRole('alertdialog', { name: '永久删除事项？' })).toBeTruthy()
    expect(api.temporaryItems.delete).not.toHaveBeenCalled()
  })

  it('可从附件任务行的更多菜单直接打开编辑表单', async () => {
    const user = userEvent.setup()
    const { api, attachmentTask } = makeApi()
    api.attachmentTasks.list = vi.fn(async () => ({ ok: true as const, data: [attachmentTask] }))
    render(<App />)

    const link = await screen.findByRole('button', { name: '打开附件任务：客户提案' })
    const row = link.closest('li')!
    expect(within(row).getByText(/10月30日/)).toBeTruthy()
    expect(within(row).getByRole('button', { name: '拖动附件任务：客户提案' }).draggable).toBe(true)
    await user.click(within(row).getByRole('button', { name: '更多附件任务操作：客户提案' }))
    expect(screen.queryByRole('menuitem', { name: '归档' })).toBeNull()
    await user.click(screen.getByRole('menuitem', { name: '编辑' }))

    expect(await screen.findByRole('dialog', { name: '编辑附件任务' })).toBeTruthy()
  })

  it('连续打开两个附件任务编辑框时，后一个显示自己的标签', async () => {
    const user = userEvent.setup()
    const { api, attachmentTask, tag } = makeApi()
    const secondTask: AttachmentTask = {
      ...attachmentTask,
      id: 'attachment-2',
      title: '第二个附件任务'
    }
    const secondTag: Tag = { ...tag, id: 'tag-2', name: '供应商' }
    api.attachmentTasks.list = vi.fn(async () => ({
      ok: true as const,
      data: [attachmentTask, secondTask]
    }))
    api.tags.list = vi.fn(async () => ({ ok: true as const, data: [tag, secondTag] }))
    // 第一个任务的标签读取被挂起，等第二个弹窗打开后再放行，制造旧响应迟到的场景。
    let releaseFirstTags: (() => void) | undefined
    api.tags.listForTask = vi.fn(async ({ taskId }: { taskId: string }) => {
      if (taskId === attachmentTask.id) {
        await new Promise<void>((resolve) => {
          releaseFirstTags = resolve
        })
        return { ok: true as const, data: [tag] }
      }
      return { ok: true as const, data: [secondTag] }
    })

    render(<App />)
    const firstLink = await screen.findByRole('button', { name: '打开附件任务：客户提案' })
    const secondLink = screen.getByRole('button', { name: '打开附件任务：第二个附件任务' })

    await user.click(within(firstLink.closest('li')!).getByRole('button', { name: '更多附件任务操作：客户提案' }))
    await user.click(screen.getByRole('menuitem', { name: '编辑' }))
    await user.click(within(secondLink.closest('li')!).getByRole('button', { name: '更多附件任务操作：第二个附件任务' }))
    await user.click(screen.getByRole('menuitem', { name: '编辑' }))

    const dialog = await screen.findByRole('dialog', { name: '编辑附件任务' })
    await waitFor(() =>
      expect(within(dialog).getByLabelText('使用标签：供应商')).toHaveProperty('checked', true)
    )

    // 第一个任务的标签响应迟到，不应覆盖当前弹窗的标签。
    releaseFirstTags?.()
    await new Promise((resolve) => setTimeout(resolve, 30))

    expect(within(dialog).getByLabelText('使用标签：供应商')).toHaveProperty('checked', true)
    expect(within(dialog).getByLabelText('使用标签：客户')).toHaveProperty('checked', false)
  })

  it.each([
    ['事项', 0, 2, 'before', [1, 0, 2]],
    ['事项', 0, 2, 'after', [1, 2, 0]],
    ['附件任务', 2, 0, 'before', [2, 0, 1]],
    ['附件任务', 2, 0, 'after', [0, 2, 1]]
  ] as const)(
    '%s拖到目标行 %s → %s 的 %s 落点后才保存顺序',
    async (kind, from, to, edge, order) => {
      const { api, group, item, attachmentTask } = makeApi()
      const tasks = ['第一条', '第二条', '第三条'].map((title, index) => ({
        id: `task-${index}`,
        title
      }))
      api.temporaryItems.list = vi.fn(async () => ({
        ok: true as const,
        data: tasks.map((task) => ({ ...item, ...task }))
      }))
      api.attachmentTasks.list = vi.fn(async () => ({
        ok: true as const,
        data: tasks.map((task) => ({ ...attachmentTask, ...task }))
      }))
      const taskApi = kind === '事项' ? api.temporaryItems : api.attachmentTasks
      render(<App />)

      const list = within(
        await screen.findByRole('region', { name: kind === '事项' ? '临时清单' : '附件任务' })
      )
      const handle = await list.findByRole('button', { name: `拖动${kind}：${tasks[from].title}` })
      const rows = list.getAllByRole('listitem')
      const target = rows[to]
      vi.spyOn(target, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 100, 300, 60))
      const drag = makeTaskDrag()

      drag('dragstart', handle)
      drag('dragover', target, 110)
      expect(target.getAttribute('data-task-drop-edge')).toBe('before')
      drag('dragover', target, 150)
      expect(target.getAttribute('data-task-drop-edge')).toBe('after')
      expect(list.getAllByRole('listitem')).toEqual(rows)
      expect(taskApi.reorder).not.toHaveBeenCalled()

      const clientY = edge === 'before' ? 110 : 150
      drag('dragover', target, clientY)
      drag('drop', target, clientY)
      expect(target.hasAttribute('data-task-drop-edge')).toBe(false)
      expect(taskApi.reorder).toHaveBeenCalledExactlyOnceWith({
        groupId: group.id,
        orderedIds: order.map((index) => tasks[index].id)
      })
      await waitFor(() =>
        expect(list.getAllByRole('listitem')).toEqual(order.map((index) => rows[index]))
      )
    }
  )

  it('拖到另一列或完成状态不同的行时清除落点，取消拖动不会排序', async () => {
    const { api, item, attachmentTask } = makeApi()
    const target = { ...item, id: 'item-2', title: '同列待办' }
    const completed = {
      ...item,
      id: 'item-3',
      title: '同列已完成',
      completedAt: item.dueAt
    }
    api.temporaryItems.list = vi.fn(async () => ({
      ok: true as const,
      data: [item, target, completed]
    }))
    api.attachmentTasks.list = vi.fn(async () => ({ ok: true as const, data: [attachmentTask] }))
    render(<App />)

    const handle = await screen.findByRole('button', { name: `拖动事项：${item.title}` })
    const sourceRow = handle.closest('li')!
    const targetRow = screen.getByText(target.title).closest('li')!
    const completedRow = screen.getByText(completed.title).closest('li')!
    const attachmentRow = screen.getByText(attachmentTask.title).closest('li')!
    vi.spyOn(targetRow, 'getBoundingClientRect').mockReturnValue(new DOMRect(10, 100, 300, 60))
    const drag = makeTaskDrag()

    drag('dragstart', handle)
    expect(sourceRow.hasAttribute('data-task-drag-source')).toBe(true)
    drag('dragover', targetRow, 110)
    drag('dragleave', targetRow, 110, screen.getByText(target.title))
    expect(targetRow.getAttribute('data-task-drop-edge')).toBe('before')
    drag('dragleave', targetRow, 110, attachmentRow)
    expect(targetRow.hasAttribute('data-task-drop-edge')).toBe(false)

    for (const invalidRow of [attachmentRow, completedRow, sourceRow]) {
      drag('dragover', targetRow, 110)
      expect(drag('dragover', invalidRow, 110).defaultPrevented).toBe(false)
      expect(invalidRow.hasAttribute('data-task-drop-edge')).toBe(false)
      expect(targetRow.hasAttribute('data-task-drop-edge')).toBe(false)
      drag('drop', invalidRow, 110)
      expect(api.temporaryItems.reorder).not.toHaveBeenCalled()
      expect(api.attachmentTasks.reorder).not.toHaveBeenCalled()
    }

    drag('dragover', targetRow, 150)
    expect(targetRow.getAttribute('data-task-drop-edge')).toBe('after')
    drag('dragend', handle)
    expect(sourceRow.hasAttribute('data-task-drag-source')).toBe(false)
    expect(targetRow.hasAttribute('data-task-drop-edge')).toBe(false)
    expect(api.temporaryItems.reorder).not.toHaveBeenCalled()
  })

  it('通过更多菜单键盘上移临时事项和附件任务并持久保存顺序', async () => {
    const user = userEvent.setup()
    const { api, group, item, attachmentTask } = makeApi()
    const secondGroup: Group = { ...group, id: 'group-2', name: '生活' }
    const secondItem: TemporaryItem = { ...item, id: 'item-2', title: '买菜' }
    const secondTask: AttachmentTask = { ...attachmentTask, id: 'attachment-2', title: '整理照片' }
    api.groups.listWithCounts = vi.fn(async () => ({
      ok: true as const,
      data: [
        { ...group, pendingCount: 0 },
        { ...secondGroup, pendingCount: 0 }
      ]
    }))
    api.temporaryItems.list = vi.fn(async () => ({ ok: true as const, data: [item, secondItem] }))
    api.attachmentTasks.list = vi.fn(async () => ({
      ok: true as const,
      data: [attachmentTask, secondTask]
    }))
    render(<App />)
    await screen.findByRole('heading', { name: group.name })

    await user.click(screen.getByRole('button', { name: secondGroup.name }))
    await screen.findByText('买菜')

    const itemMenuButton = screen.getByRole('button', { name: '更多事项操作：买菜' })
    itemMenuButton.focus()
    await user.keyboard('{Enter}')
    expect(document.activeElement).toBe(screen.getByRole('menuitem', { name: '上移' }))
    await user.keyboard('{Enter}')
    expect(api.temporaryItems.reorder).toHaveBeenCalledWith({
      groupId: secondGroup.id,
      orderedIds: [secondItem.id, item.id]
    })
    await user.click(screen.getByRole('button', { name: '更多附件任务操作：整理照片' }))
    await user.click(screen.getByRole('menuitem', { name: '上移' }))
    expect(api.attachmentTasks.reorder).toHaveBeenCalledWith({
      groupId: secondGroup.id,
      orderedIds: [secondTask.id, attachmentTask.id]
    })
  })

  it('工作台将未完成事项和附件任务放在各自列表上方', async () => {
    const { api, group, item, attachmentTask } = makeApi()
    const completedItem = {
      ...item,
      id: 'item-completed',
      title: '已完成事项',
      completedAt: group.updatedAt
    }
    const pendingItem = { ...item, id: 'item-pending', title: '待办事项', completedAt: null }
    const completedTask = {
      ...attachmentTask,
      id: 'attachment-completed',
      title: '已完成附件任务',
      completedAt: group.updatedAt
    }
    const pendingTask = {
      ...attachmentTask,
      id: 'attachment-pending',
      title: '待办附件任务',
      completedAt: null
    }
    api.temporaryItems.list = vi.fn(async () => ({
      ok: true as const,
      data: [completedItem, pendingItem]
    }))
    api.attachmentTasks.list = vi.fn(async () => ({
      ok: true as const,
      data: [completedTask, pendingTask]
    }))

    render(<App />)
    await screen.findByText('待办事项')

    const temporaryRows = [...document.querySelectorAll('.item-list > li')]
    const attachmentRows = [...document.querySelectorAll('.attachment-task-list > li')]
    expect(temporaryRows.map((row) => row.textContent)).toEqual(
      expect.arrayContaining([
        expect.stringContaining('待办事项'),
        expect.stringContaining('已完成事项')
      ])
    )
    expect(temporaryRows[0].textContent).toContain('待办事项')
    expect(temporaryRows[1].textContent).toContain('已完成事项')
    expect(attachmentRows[0].textContent).toContain('待办附件任务')
    expect(attachmentRows[1].textContent).toContain('已完成附件任务')
    const user = userEvent.setup()
    for (const [row, action] of [
      ['更多事项操作：已完成事项', '上移'],
      ['更多事项操作：待办事项', '下移'],
      ['更多附件任务操作：已完成附件任务', '上移'],
      ['更多附件任务操作：待办附件任务', '下移']
    ]) {
      await user.click(screen.getByRole('button', { name: row }))
      expect(screen.getByRole('menuitem', { name: action })).toHaveProperty('disabled', true)
    }
  })

  it('拖动分组行时提交新的完整顺序', async () => {
    const { api, group } = makeApi()
    const secondGroup: Group = { ...group, id: 'group-2', name: '生活' }
    api.groups.listWithCounts = vi.fn(async () => ({
      ok: true as const,
      data: [
        { ...group, pendingCount: 0 },
        { ...secondGroup, pendingCount: 0 }
      ]
    }))
    render(<App />)
    await screen.findByRole('heading', { name: group.name })
    const stored = new Map<string, string>()
    const dataTransfer = {
      effectAllowed: 'move',
      setData: (type: string, value: string) => stored.set(type, value),
      getData: (type: string) => stored.get(type) ?? '',
      get types() {
        return [...stored.keys()]
      }
    }
    const row = screen.getByRole('button', { name: group.name })
    expect(row.getAttribute('draggable')).toBe('true')
    const target = screen.getByRole('button', { name: secondGroup.name }).parentElement
    if (!target) throw new Error('目标分组行应存在')
    fireEvent.dragStart(row, { dataTransfer })
    fireEvent.dragOver(target, { dataTransfer })
    fireEvent.drop(target, { dataTransfer })

    expect(api.groups.reorder).toHaveBeenCalledWith({ orderedIds: [secondGroup.id, group.id] })
  })

  it('分组行显示未完成数量，不再提供上下移动按钮与独立拖动手柄', async () => {
    const { api, group, item } = makeApi()
    const secondGroup: Group = { ...group, id: 'group-2', name: '生活' }
    api.groups.listWithCounts = vi.fn(async () => ({
      ok: true as const,
      data: [
        { ...group, pendingCount: 0 },
        { ...secondGroup, pendingCount: 5 }
      ]
    }))
    api.temporaryItems.list = vi.fn(async () => ({ ok: true as const, data: [item] }))
    render(<App />)
    await screen.findByRole('heading', { name: group.name })

    const nav = screen.getByRole('navigation', { name: '任务分组' })
    // 未选中的分组显示数据库给出的未完成数量
    expect(within(nav).getByText('5')).toBeTruthy()
    // 当前分组的数量按已加载的事项实时计算
    expect(await within(nav).findByText('1')).toBeTruthy()
    expect(within(nav).getByRole('button', { name: `更多分组选项：${group.name}` })).toBeTruthy()
    expect(screen.queryByRole('button', { name: `上移分组：${group.name}` })).toBeNull()
    expect(screen.queryByRole('button', { name: `下移分组：${group.name}` })).toBeNull()
    expect(screen.queryByRole('button', { name: `拖动分组：${group.name}` })).toBeNull()
  })

  it('月历点击未归档临时事项打开编辑，点击附件任务进入详情', async () => {
    const user = userEvent.setup()
    const { api, item, attachmentTask, group } = makeApi()
    api.calendar.list = vi.fn(async () => ({
      ok: true as const,
      data: [
        {
          id: item.id,
          groupId: group.id,
          groupName: group.name,
          title: item.title,
          kind: 'temporaryItem' as const,
          dueAt: item.dueAt,
          completedAt: null,
          archivedAt: null
        },
        {
          id: attachmentTask.id,
          groupId: group.id,
          groupName: group.name,
          title: attachmentTask.title,
          kind: 'attachmentTask' as const,
          dueAt: attachmentTask.dueAt,
          completedAt: null,
          archivedAt: null
        }
      ]
    }))
    api.temporaryItems.list = vi.fn(async () => ({ ok: true as const, data: [item] }))
    api.attachmentTasks.list = vi.fn(async () => ({ ok: true as const, data: [attachmentTask] }))
    render(<App />)
    await user.click(await screen.findByRole('button', { name: '日历' }))
    await user.click(screen.getByRole('button', { name: '上个月' }))
    await user.click(await screen.findByRole('button', { name: `${group.name}，${item.title}` }))

    expect(await screen.findByRole('dialog', { name: '编辑事项' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '取消' }))
    await user.click(await screen.findByRole('button', { name: '日历' }))
    await user.click(
      await screen.findByRole('button', { name: `${group.name}，${attachmentTask.title}` })
    )
    expect(await screen.findByRole('heading', { name: attachmentTask.title })).toBeTruthy()
  })

  it('日历条目悬浮提示保留被截断的完整任务名称', async () => {
    const user = userEvent.setup()
    const { api, item, group } = makeApi()
    const longTitle = '完成年度项目复盘并整理全部会议记录和后续行动事项'
    api.calendar.list = vi.fn(async () => ({
      ok: true as const,
      data: [
        {
          id: item.id,
          groupId: group.id,
          groupName: group.name,
          title: longTitle,
          kind: 'temporaryItem' as const,
          dueAt: item.dueAt,
          completedAt: null,
          archivedAt: null
        }
      ]
    }))
    render(<App />)
    await user.click(await screen.findByRole('button', { name: '日历' }))
    await user.click(screen.getByRole('button', { name: '上个月' }))

    const calendarEntry = await screen.findByRole('button', {
      name: `${group.name}，${longTitle}`
    })
    await user.hover(calendarEntry)
    const tooltip = await screen.findByRole('tooltip')
    expect(tooltip.textContent).toBe(`${group.name} · ${longTitle}`)
    expect(calendarEntry.getAttribute('aria-describedby')).toBe(tooltip.id)

    fireEvent.focus(calendarEntry)
    expect((await screen.findByRole('tooltip')).textContent).toBe(`${group.name} · ${longTitle}`)
    fireEvent.mouseLeave(calendarEntry)
    expect(screen.getByRole('tooltip').textContent).toBe(`${group.name} · ${longTitle}`)
    fireEvent.blur(calendarEntry)
    expect(screen.queryByRole('tooltip')).toBeNull()
  })

  it('月历和周视图按子任务截止日期显示层级，并从子任务打开主任务', async () => {
    const user = userEvent.setup()
    const { api, attachmentTask, group } = makeApi()
    const subtaskEntry = {
      id: 'subtask-1',
      groupId: group.id,
      groupName: group.name,
      title: '准备材料',
      kind: 'subtask' as const,
      dueAt: new Date(2026, 9, 29, 10).toISOString(),
      completedAt: '2026-10-28T10:00:00.000Z',
      archivedAt: null,
      parentTaskId: attachmentTask.id,
      parentTaskTitle: attachmentTask.title
    }
    api.calendar.list = vi.fn(async () => ({ ok: true as const, data: [subtaskEntry] }))
    api.attachmentTasks.list = vi.fn(async () => ({ ok: true as const, data: [attachmentTask] }))
    render(<App />)
    await user.click(await screen.findByRole('button', { name: '日历' }))
    await user.click(screen.getByRole('button', { name: '上个月' }))

    const monthEntry = await screen.findByRole('button', {
      name: `已完成，子任务，${group.name}，${attachmentTask.title}，准备材料`
    })
    expect(monthEntry.className).toContain('is-complete')
    expect(monthEntry.className).toContain('calendar-entry-subtask')
    expect(monthEntry.textContent).toContain(attachmentTask.title)
    await user.hover(monthEntry)
    expect((await screen.findByRole('tooltip')).textContent).toBe(
      `${group.name} · 主任务：${attachmentTask.title} · 子任务：${subtaskEntry.title}`
    )

    await user.selectOptions(await screen.findByRole('combobox', { name: '日历视图' }), 'week')
    for (let week = 0; week < 4; week += 1) {
      await user.click(screen.getByRole('button', { name: '下一周' }))
    }
    const weekEntry = await screen.findByRole('button', {
      name: `已完成，子任务，${group.name}，${attachmentTask.title}，准备材料`
    })
    expect(weekEntry.className).toContain('calendar-entry-subtask')
    await user.click(weekEntry)
    expect(await screen.findByRole('heading', { name: attachmentTask.title })).toBeTruthy()
  })

  it('在双列工作台同时显示两类任务，并创建带必填截止时间的附件任务', async () => {
    const user = userEvent.setup()
    const { api, group } = makeApi()
    render(<App />)
    await screen.findByRole('heading', { name: group.name })

    expect(screen.getByRole('region', { name: '临时清单' })).toBeTruthy()
    expect(await screen.findByRole('region', { name: '附件任务' })).toBeTruthy()
    expect(await screen.findByText('此分组还没有附件任务。')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '新建附件任务' }))
    const dialog = screen.getByRole('dialog', { name: '新建附件任务' })
    await user.type(within(dialog).getByLabelText('任务名称'), '客户提案')
    await user.type(within(dialog).getByLabelText('截止日期和时间'), '2026-10-30T09:00')
    await user.type(within(dialog).getByLabelText('介绍'), '整理客户资料')
    await user.type(within(dialog).getByLabelText('任务内容'), '完成第一版方案')
    await user.click(within(dialog).getByRole('button', { name: '保存任务' }))

    await waitFor(() =>
      expect(api.attachmentTasks.create).toHaveBeenCalledWith({
        groupId: group.id,
        title: '客户提案',
        introduction: '整理客户资料',
        content: '完成第一版方案',
        dueAt: new Date('2026-10-30T09:00').toISOString(),
        reminderAt: null
      })
    )
  })

  it('整行标记已过期的临时事项和附件任务，完成项保留完成样式', async () => {
    const { api, item, attachmentTask } = makeApi()
    const overdueAt = new Date(Date.now() - 60_000).toISOString()
    api.temporaryItems.list = vi.fn(async () => ({
      ok: true as const,
      data: [
        { ...item, dueAt: overdueAt },
        {
          ...item,
          id: 'item-complete',
          title: '已完成事项',
          dueAt: overdueAt,
          completedAt: new Date().toISOString()
        }
      ]
    }))
    api.attachmentTasks.list = vi.fn(async () => ({
      ok: true as const,
      data: [
        { ...attachmentTask, dueAt: overdueAt },
        {
          ...attachmentTask,
          id: 'attachment-complete',
          title: '已完成附件任务',
          dueAt: overdueAt,
          completedAt: new Date().toISOString()
        }
      ]
    }))

    render(<App />)

    const overdueItem = await screen.findByText(item.title)
    expect(overdueItem.closest('li')?.className).toContain('is-overdue')
    expect(within(overdueItem.closest('li')!).getByText('已逾期')).toBeTruthy()
    expect(screen.getByText('已完成事项').closest('li')?.className).not.toContain('is-overdue')

    const overdueTask = await screen.findByRole('button', {
      name: `打开附件任务：${attachmentTask.title}`
    })
    expect(overdueTask.closest('li')?.className).toContain('is-overdue')
    expect(within(overdueTask.closest('li')!).getByText('已逾期')).toBeTruthy()
    expect(
      screen.getByRole('button', { name: '打开附件任务：已完成附件任务' }).closest('li')?.className
    ).not.toContain('is-overdue')
  })

  it('悬浮逾期任务时仍保留整行逾期语义标记', async () => {
    const { api, item, attachmentTask } = makeApi()
    const overdueAt = new Date(Date.now() - 60_000).toISOString()
    api.temporaryItems.list = vi.fn(async () => ({
      ok: true as const,
      data: [{ ...item, dueAt: overdueAt }]
    }))
    api.attachmentTasks.list = vi.fn(async () => ({
      ok: true as const,
      data: [{ ...attachmentTask, dueAt: overdueAt }]
    }))

    const user = userEvent.setup()
    render(<App />)

    const overdueTask = await screen.findByRole('button', {
      name: `打开附件任务：${attachmentTask.title}`
    })
    const overdueRow = overdueTask.closest('li')!
    expect(overdueRow.className).toContain('is-overdue')

    await user.hover(overdueTask)

    expect(overdueRow.className).toContain('is-overdue')
    expect(within(overdueRow).getByText('已逾期')).toBeTruthy()
  })

  it('窄窗口工作台可聚焦横向滚动，且逾期侧标与完成按钮留有间距', async () => {
    const { api, item, attachmentTask } = makeApi()
    const overdueAt = new Date(Date.now() - 60_000).toISOString()
    api.temporaryItems.list = vi.fn(async () => ({
      ok: true as const,
      data: [{ ...item, dueAt: overdueAt }]
    }))
    api.attachmentTasks.list = vi.fn(async () => ({
      ok: true as const,
      data: [{ ...attachmentTask, dueAt: overdueAt }]
    }))

    render(<App />)

    const workspace = await screen.findByRole('main', { name: '工作区' })
    expect(workspace.tabIndex).toBe(0)
    expect(workspace.className).toContain('workspace-workbench')
    await screen.findByText(item.title)
    Object.defineProperty(workspace, 'clientWidth', { configurable: true, value: 900 })
    Object.defineProperty(workspace, 'scrollWidth', { configurable: true, value: 1200 })
    fireEvent.scroll(workspace)
    const horizontalScrollbar = await screen.findByRole('scrollbar', { name: '工作区横向滚动' })
    expect(horizontalScrollbar.getAttribute('aria-valuemax')).toBe('300')
    fireEvent.keyDown(horizontalScrollbar, { key: 'ArrowRight' })
    expect(workspace.scrollLeft).toBeGreaterThan(0)
    Object.defineProperty(horizontalScrollbar, 'clientWidth', { configurable: true, value: 300 })
    horizontalScrollbar.getBoundingClientRect = () => new DOMRect(100, 0, 300, 18)
    fireEvent.pointerDown(horizontalScrollbar, { clientX: 250, pointerId: 1 })
    expect(workspace.scrollLeft).toBeGreaterThan(40)
    const overdueItem = screen.getByRole('button', { name: `完成${item.title}` })
    const overdueTask = screen.getByRole('button', { name: `完成${attachmentTask.title}` })
    expect(overdueItem.className).toContain('overdue-check-offset')
    expect(overdueTask.className).toContain('overdue-check-offset')
    Object.defineProperty(workspace, 'scrollWidth', { configurable: true, value: 900 })
    fireEvent.scroll(workspace)
    await waitFor(() =>
      expect(screen.queryByRole('scrollbar', { name: '工作区横向滚动' })).toBeNull()
    )
  })

  it('清单保持打开并越过截止时间时自动显示过期状态', async () => {
    const { api, item } = makeApi()
    const dueAt = new Date(Date.now() + 500).toISOString()
    api.temporaryItems.list = vi.fn(async () => ({ ok: true as const, data: [{ ...item, dueAt }] }))

    render(<App />)

    const row = (await screen.findByText(item.title)).closest('li')!
    expect(row.className).not.toContain('is-overdue')
    await new Promise((resolve) => setTimeout(resolve, 700))
    await waitFor(() => expect(row.className).toContain('is-overdue'))
  })

  it('附件任务详情中的未完成子任务也显示过期状态', async () => {
    const user = userEvent.setup()
    const { api, attachmentTask } = makeApi()
    const subtask: AttachmentSubtask = {
      id: 'subtask-overdue',
      taskId: attachmentTask.id,
      title: '提交材料',
      dueAt: new Date(Date.now() - 60_000).toISOString(),
      reminderAt: null,
      completedAt: null,
      createdAt: attachmentTask.createdAt,
      updatedAt: attachmentTask.updatedAt
    }
    api.attachmentTasks.list = vi.fn(async () => ({ ok: true as const, data: [attachmentTask] }))
    api.subtasks.list = vi.fn(async () => ({
      ok: true as const,
      data: [
        subtask,
        {
          ...subtask,
          id: 'subtask-complete',
          title: '已完成子任务',
          completedAt: new Date().toISOString()
        }
      ]
    }))

    render(<App />)
    await user.click(await screen.findByRole('button', { name: '打开附件任务：客户提案' }))

    const row = (await screen.findByText(subtask.title)).closest('li')!
    expect(row.className).toContain('is-overdue')
    expect(within(row).getByText(/已逾期/)).toBeTruthy()
    expect(screen.getByText('已完成子任务').closest('li')?.className).not.toContain('is-overdue')
  })

  it('从附件任务列表进入详情并打开对应任务文件夹', async () => {
    const user = userEvent.setup()
    const { api, attachmentTask } = makeApi()
    const subtask: AttachmentSubtask = {
      id: 'subtask-1',
      taskId: attachmentTask.id,
      title: '整理资料',
      dueAt: '2026-10-29T09:00:00.000Z',
      reminderAt: null,
      completedAt: null,
      createdAt: attachmentTask.createdAt,
      updatedAt: attachmentTask.updatedAt
    }
    const attachment: Attachment = {
      id: 'file-1',
      taskId: attachmentTask.id,
      fileName: '方案图.png',
      relativePath: 'files/方案图.png',
      mediaType: 'image',
      createdAt: attachmentTask.createdAt
    }
    api.attachmentTasks.list = vi.fn(async () => ({ ok: true as const, data: [attachmentTask] }))
    api.subtasks.list = vi.fn(async () => ({ ok: true as const, data: [subtask] }))
    api.subtasks.setCompleted = vi.fn(async () => ({
      ok: true as const,
      data: { ...subtask, completedAt: '2026-10-27T10:00:00.000Z' }
    }))
    api.files.list = vi.fn(async () => ({ ok: true as const, data: [attachment] }))
    api.files.previewImage = vi.fn(async () => ({
      ok: true as const,
      data: { dataUrl: 'data:image/png;base64,cG5n' }
    }))
    render(<App />)
    await screen.findByRole('heading', { name: '工作' })
    await user.click(await screen.findByRole('button', { name: '打开附件任务：客户提案' }))

    expect(await screen.findByRole('heading', { name: '客户提案' })).toBeTruthy()
    expect(screen.getByText('完成第一版方案')).toBeTruthy()
    expect(await screen.findByRole('img', { name: '方案图.png' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '完成整理资料' }))
    expect(api.subtasks.setCompleted).toHaveBeenCalledWith({ id: subtask.id, completed: true })
    await user.click(screen.getByRole('button', { name: '打开任务文件夹' }))

    expect(api.files.openTaskFolder).toHaveBeenCalledWith({ taskId: attachmentTask.id })
  })

  it('可定位资料所在文件夹，并在确认后删除资料副本和列表索引', async () => {
    const user = userEvent.setup()
    const { api, attachmentTask } = makeApi()
    const attachment: Attachment = {
      id: 'file-1',
      taskId: attachmentTask.id,
      fileName: '方案说明.pdf',
      relativePath: 'files/方案说明.pdf',
      mediaType: 'file',
      createdAt: attachmentTask.createdAt
    }
    api.attachmentTasks.list = vi.fn(async () => ({ ok: true as const, data: [attachmentTask] }))
    api.files.list = vi.fn(async () => ({ ok: true as const, data: [attachment] }))
    render(<App />)
    await user.click(await screen.findByRole('button', { name: '打开附件任务：客户提案' }))
    await screen.findByRole('heading', { name: attachmentTask.title })

    await user.click(screen.getByRole('button', { name: '显示资料所在文件夹：方案说明.pdf' }))
    expect(api.files.showInFolder).toHaveBeenCalledWith({ id: attachment.id })

    await user.click(screen.getByRole('button', { name: '删除资料：方案说明.pdf' }))
    expect(await screen.findByRole('alertdialog', { name: '删除资料？' })).toBeTruthy()
    expect(api.files.remove).not.toHaveBeenCalled()
    expect(screen.getByText(/原始文件不受影响/)).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '取消' }))
    expect(api.files.remove).not.toHaveBeenCalled()

    await user.click(screen.getByRole('button', { name: '删除资料：方案说明.pdf' }))
    await user.click(screen.getByRole('button', { name: '确认删除' }))
    await waitFor(() => expect(api.files.remove).toHaveBeenCalledWith({ id: attachment.id }))
    await waitFor(() => expect(screen.queryByText(attachment.fileName)).toBeNull())
  })

  it('设置中选择主题后保存偏好并应用到页面', async () => {
    const user = userEvent.setup()
    const { api } = makeApi()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: /设置/ }))

    const themeSelect = screen.getByRole('combobox', { name: '外观' })
    expect(themeSelect).toHaveProperty('value', 'system')
    await user.selectOptions(themeSelect, 'dark')

    await waitFor(() => expect(api.settings.setTheme).toHaveBeenCalledWith({ theme: 'dark' }))
    await waitFor(() => expect(document.documentElement.dataset.theme).toBe('dark'))
  })

  it('设置说明提醒只进入应用内通知列表，不使用系统通知', async () => {
    const user = userEvent.setup()
    makeApi()
    render(<App />)
    await user.click(await screen.findByRole('button', { name: /设置/ }))

    expect(screen.getByText(/提醒到期后仅显示在 时间清单 的“通知”列表/)).toBeTruthy()
    expect(screen.queryByText(/系统设置.*通知/)).toBeNull()
  })

  it('附件根目录不可用时可在保留表单内容的情况下重新选择并继续创建', async () => {
    const user = userEvent.setup()
    const { api, attachmentTask } = makeApi()
    api.settings.get = vi.fn(async () => ({
      ok: true as const,
      data: {
        launchAtLogin: false,
        lastSelectedGroupId: null,
        attachmentRootDirectory: '/Volumes/旧磁盘/资料',
        theme: 'system' as const
      }
    }))
    api.files.chooseRootDirectory = vi.fn(async () => ({
      ok: true as const,
      data: {
        launchAtLogin: false,
        lastSelectedGroupId: null,
        attachmentRootDirectory: '/Users/demo/Documents/TaskHelper资料',
        theme: 'system' as const
      }
    }))
    api.attachmentTasks.create = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false as const,
        error: { code: 'NOT_FOUND', message: '附件根目录不可用，请重新选择。' }
      })
      .mockResolvedValueOnce({ ok: true as const, data: attachmentTask })

    render(<App />)
    await user.click(await screen.findByRole('button', { name: '新建附件任务' }))
    const dialog = await screen.findByRole('dialog', { name: '新建附件任务' })
    await user.type(within(dialog).getByLabelText('任务名称'), '重新选择后继续')
    await user.type(within(dialog).getByLabelText('截止日期和时间'), '2026-11-10T09:00')
    await user.click(within(dialog).getByRole('button', { name: '保存任务' }))

    await user.click(await within(dialog).findByRole('button', { name: '重新选择资料目录' }))
    expect(api.files.chooseRootDirectory).toHaveBeenCalledTimes(1)
    expect(within(dialog).getByLabelText('任务名称')).toHaveProperty('value', '重新选择后继续')
    await user.click(within(dialog).getByRole('button', { name: '保存任务' }))

    await waitFor(() => expect(api.attachmentTasks.create).toHaveBeenCalledTimes(2))
    expect(
      await screen.findByRole('button', { name: `打开附件任务：${attachmentTask.title}` })
    ).toBeTruthy()
  })

  it('设置页显示资料目录并允许更换目录', async () => {
    const user = userEvent.setup()
    const { api } = makeApi()
    api.settings.get = vi.fn(async () => ({
      ok: true as const,
      data: {
        launchAtLogin: false,
        lastSelectedGroupId: null,
        attachmentRootDirectory: '/Volumes/旧磁盘/资料',
        theme: 'system' as const
      }
    }))
    api.files.chooseRootDirectory = vi.fn(async () => ({
      ok: true as const,
      data: {
        launchAtLogin: false,
        lastSelectedGroupId: null,
        attachmentRootDirectory: '/Users/demo/Documents/TaskHelper资料',
        theme: 'system' as const
      }
    }))

    render(<App />)
    await user.click(await screen.findByRole('button', { name: /设置/ }))
    expect(screen.getByText('/Volumes/旧磁盘/资料')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '更改资料目录' }))

    expect(await screen.findByText('/Users/demo/Documents/TaskHelper资料')).toBeTruthy()
    expect(api.files.chooseRootDirectory).toHaveBeenCalledTimes(1)
  })

  it('创建附件任务时可选择已有全局标签并保存关联', async () => {
    const user = userEvent.setup()
    const { api, group, attachmentTask, tag } = makeApi()
    api.tags.list = vi.fn(async () => ({ ok: true as const, data: [tag] }))
    api.attachmentTasks.list = vi.fn(async () => ({ ok: true as const, data: [] }))
    api.tags.setForTarget = vi.fn(async () => ({ ok: true as const, data: [tag] }))
    render(<App />)
    await user.click(await screen.findByRole('button', { name: '新建附件任务' }))
    const dialog = await screen.findByRole('dialog', { name: '新建附件任务' })
    await user.type(within(dialog).getByLabelText('任务名称'), '新任务')
    await user.type(within(dialog).getByLabelText('截止日期和时间'), '2026-10-30T09:00')
    await user.selectOptions(within(dialog).getByLabelText('四象限分类'), 'urgentImportant')
    await user.click(within(dialog).getByLabelText('使用标签：客户'))
    await user.click(within(dialog).getByRole('button', { name: '保存任务' }))

    await waitFor(() => expect(api.attachmentTasks.create).toHaveBeenCalled())
    await waitFor(() =>
      expect(api.tags.setForTarget).toHaveBeenCalledWith({
        targetType: 'attachmentTask',
        targetId: attachmentTask.id,
        tagIds: [tag.id]
      })
    )
    expect(api.quadrants.set).toHaveBeenCalledWith({
      targetType: 'attachmentTask',
      targetId: attachmentTask.id,
      quadrant: 'urgentImportant'
    })
    expect(api.tags.list).toHaveBeenCalled()
    expect(group.id).toBe('group-1')
  })

  it('子任务可设置四象限和自定义分类标签', async () => {
    const user = userEvent.setup()
    const { api, attachmentTask, tag } = makeApi()
    const subtask: AttachmentSubtask = {
      id: 'subtask-1',
      taskId: attachmentTask.id,
      title: '编写提纲',
      dueAt: '2026-10-30T09:00:00.000Z',
      reminderAt: null,
      completedAt: null,
      createdAt: attachmentTask.createdAt,
      updatedAt: attachmentTask.updatedAt
    }
    api.attachmentTasks.list = vi.fn(async () => ({ ok: true as const, data: [attachmentTask] }))
    api.subtasks.create = vi.fn(async () => ({ ok: true as const, data: subtask }))
    api.tags.list = vi.fn(async () => ({ ok: true as const, data: [tag] }))
    render(<App />)
    await user.click(
      await screen.findByRole('button', { name: `打开附件任务：${attachmentTask.title}` })
    )
    await user.click(await screen.findByRole('button', { name: '＋ 添加子任务' }))
    const dialog = await screen.findByRole('dialog', { name: '添加子任务' })
    await user.type(within(dialog).getByLabelText('子任务名称'), '编写提纲')
    await user.type(within(dialog).getByLabelText('截止日期和时间'), '2026-10-30T09:00')
    await user.selectOptions(within(dialog).getByLabelText('四象限分类'), 'importantNotUrgent')
    await user.click(within(dialog).getByLabelText('使用标签：客户'))
    await user.click(within(dialog).getByRole('button', { name: '保存子任务' }))
    await waitFor(() =>
      expect(api.quadrants.set).toHaveBeenCalledWith({
        targetType: 'subtask',
        targetId: subtask.id,
        quadrant: 'importantNotUrgent'
      })
    )
    expect(api.tags.setForTarget).toHaveBeenCalledWith({
      targetType: 'subtask',
      targetId: subtask.id,
      tagIds: [tag.id]
    })
  })

  it('任务说明同步失败时保存子任务并在工作区显示警告', async () => {
    const user = userEvent.setup()
    const { api, attachmentTask } = makeApi()
    const subtask: AttachmentSubtask = {
      id: 'subtask-warning',
      taskId: attachmentTask.id,
      title: '保留已保存结果',
      dueAt: '2026-10-30T09:00:00.000Z',
      reminderAt: null,
      completedAt: null,
      createdAt: attachmentTask.createdAt,
      updatedAt: attachmentTask.updatedAt
    }
    api.attachmentTasks.list = vi.fn(async () => ({ ok: true as const, data: [attachmentTask] }))
    api.subtasks.create = vi.fn(async () => ({
      ok: true as const,
      data: subtask,
      warning: '任务数据已保存，但任务说明文件更新失败：没有写入权限。'
    }))
    render(<App />)
    await user.click(
      await screen.findByRole('button', { name: `打开附件任务：${attachmentTask.title}` })
    )
    await user.click(await screen.findByRole('button', { name: '＋ 添加子任务' }))
    const dialog = await screen.findByRole('dialog', { name: '添加子任务' })
    await user.type(within(dialog).getByLabelText('子任务名称'), '保留已保存结果')
    await user.type(within(dialog).getByLabelText('截止日期和时间'), '2026-10-30T09:00')
    await user.click(within(dialog).getByRole('button', { name: '保存子任务' }))

    expect((await screen.findByRole('alert')).textContent).toContain('没有写入权限')
    expect(await screen.findByText('保留已保存结果')).toBeTruthy()
    expect(screen.queryByRole('dialog', { name: '添加子任务' })).toBeNull()
  })

  it('标签管理可改名，并在确认后删除且不删除任务', async () => {
    const user = userEvent.setup()
    const { api, attachmentTask, tag } = makeApi()
    api.attachmentTasks.list = vi.fn(async () => ({ ok: true as const, data: [attachmentTask] }))
    api.tags.list = vi.fn(async () => ({ ok: true as const, data: [tag] }))
    api.tags.listForTask = vi.fn(async () => ({ ok: true as const, data: [tag] }))
    api.tags.rename = vi.fn(async ({ name }: { id: string; name: string }) => ({
      ok: true as const,
      data: { ...tag, name }
    }))
    api.tags.delete = vi.fn(async () => ({ ok: true as const, data: undefined }))
    render(<App />)
    await user.click(
      await screen.findByRole('button', { name: `打开附件任务：${attachmentTask.title}` })
    )
    expect(await screen.findByText('客户')).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '编辑任务' }))
    const dialog = await screen.findByRole('dialog', { name: '编辑附件任务' })
    await user.click(within(dialog).getByRole('button', { name: '管理标签' }))
    await user.click(within(dialog).getByRole('button', { name: '改名' }))
    const nameInput = within(dialog).getByLabelText('标签名称 客户')
    await user.clear(nameInput)
    await user.type(nameInput, '重点')
    await user.click(within(dialog).getByRole('button', { name: '保存名称' }))

    expect(await within(dialog).findByRole('checkbox', { name: '使用标签：重点' })).toBeTruthy()
    expect(api.tags.rename).toHaveBeenCalledWith({ id: tag.id, name: '重点' })
    await user.click(within(dialog).getByRole('button', { name: '删除' }))
    expect(api.tags.delete).not.toHaveBeenCalled()
    const confirmation = within(dialog).getByRole('alertdialog', { name: '确认删除标签 重点' })
    expect(within(confirmation).getByText(/不会删除任务、子任务或资料/)).toBeTruthy()
    await user.click(within(confirmation).getByRole('button', { name: '确认删除标签' }))

    await waitFor(() => expect(api.tags.delete).toHaveBeenCalledWith({ id: tag.id }))
    expect(within(dialog).queryByText('重点')).toBeNull()
    expect(await screen.findByRole('heading', { name: attachmentTask.title })).toBeTruthy()
  })

  it('可将拖入的文件复制到当前附件任务', async () => {
    const user = userEvent.setup()
    const { api, attachmentTask } = makeApi()
    api.attachmentTasks.list = vi.fn(async () => ({ ok: true as const, data: [attachmentTask] }))
    const file = new File(['资料'], '客户简报.pdf', { type: 'application/pdf' })
    render(<App />)
    await user.click(
      await screen.findByRole('button', { name: `打开附件任务：${attachmentTask.title}` })
    )
    const materials = await screen.findByRole('region', { name: '资料' })

    fireEvent.drop(materials, { dataTransfer: { files: [file] } })

    await waitFor(() =>
      expect(api.files.addDroppedToTask).toHaveBeenCalledWith({
        taskId: attachmentTask.id,
        files: [file]
      })
    )
  })

  it('可将粘贴的文件复制到当前附件任务', async () => {
    const user = userEvent.setup()
    const { api, attachmentTask } = makeApi()
    api.attachmentTasks.list = vi.fn(async () => ({ ok: true as const, data: [attachmentTask] }))
    const file = new File(['图片'], '参考图.png', { type: 'image/png' })
    render(<App />)
    await user.click(
      await screen.findByRole('button', { name: `打开附件任务：${attachmentTask.title}` })
    )
    const materials = screen.getByRole('region', { name: '资料' })

    const pasteEvent = new Event('paste', { bubbles: true })
    Object.defineProperty(pasteEvent, 'clipboardData', { value: { files: [file] } })
    fireEvent(materials, pasteEvent)

    await waitFor(() =>
      expect(api.files.addDroppedToTask).toHaveBeenCalledWith({
        taskId: attachmentTask.id,
        files: [file]
      })
    )
  })

  it('可在资料区选择添加网络链接并保存标题、网址和备注', async () => {
    const user = userEvent.setup()
    const { api, attachmentTask } = makeApi()
    api.attachmentTasks.list = vi.fn(async () => ({ ok: true as const, data: [attachmentTask] }))
    render(<App />)
    await user.click(
      await screen.findByRole('button', { name: `打开附件任务：${attachmentTask.title}` })
    )
    await user.click(screen.getByRole('button', { name: '添加资料' }))
    await user.click(screen.getByRole('menuitem', { name: '添加网络链接' }))

    const dialog = await screen.findByRole('dialog', { name: '添加网络链接' })
    await user.type(within(dialog).getByLabelText('资料标题'), '产品说明')
    await user.type(within(dialog).getByLabelText('网址'), 'https://example.com/guide')
    await user.type(within(dialog).getByLabelText('备注'), '使用手册')
    await user.click(within(dialog).getByRole('button', { name: '保存链接' }))

    expect(await screen.findByText('产品说明')).toBeTruthy()
    expect(screen.getByText('使用手册')).toBeTruthy()
    expect(api.taskLinks.create).toHaveBeenCalledWith({
      taskId: attachmentTask.id,
      title: '产品说明',
      url: 'https://example.com/guide',
      note: '使用手册'
    })
    expect(screen.getByText('1 个资料')).toBeTruthy()
  })

  it('可编辑链接资料并通过 API 打开', async () => {
    const user = userEvent.setup()
    const { api, attachmentTask } = makeApi()
    const link: TaskLink = {
      id: 'link-1',
      taskId: attachmentTask.id,
      title: '旧标题',
      url: 'https://example.com',
      note: '旧备注',
      createdAt: '2026-10-27T00:00:00.000Z',
      updatedAt: '2026-10-27T00:00:00.000Z'
    }
    let currentLink = link
    api.attachmentTasks.list = vi.fn(async () => ({ ok: true as const, data: [attachmentTask] }))
    api.taskLinks.list = vi.fn(async () => ({ ok: true as const, data: [currentLink] }))
    api.taskLinks.update = vi.fn(async (input) => {
      currentLink = { ...currentLink, ...input, updatedAt: new Date().toISOString() }
      return { ok: true as const, data: currentLink }
    })
    render(<App />)
    await user.click(
      await screen.findByRole('button', { name: `打开附件任务：${attachmentTask.title}` })
    )
    await user.click(await screen.findByRole('button', { name: '编辑链接：旧标题' }))
    const dialog = await screen.findByRole('dialog', { name: '编辑网络链接' })
    await user.clear(within(dialog).getByLabelText('资料标题'))
    await user.type(within(dialog).getByLabelText('资料标题'), '新标题')
    await user.click(within(dialog).getByRole('button', { name: '保存链接' }))

    expect(await screen.findByText('新标题')).toBeTruthy()
    expect(api.taskLinks.update).toHaveBeenCalledWith({
      id: link.id,
      title: '新标题',
      url: link.url,
      note: link.note
    })
    await user.click(screen.getByRole('button', { name: '打开网址：新标题' }))
    expect(api.taskLinks.open).toHaveBeenCalledWith({ id: link.id })
  })

  it('文件和链接资料按添加时间合并显示并共同计数', async () => {
    const user = userEvent.setup()
    const { api, attachmentTask } = makeApi()
    const file: Attachment = {
      id: 'file-1',
      taskId: attachmentTask.id,
      fileName: '旧版说明.pdf',
      relativePath: '旧版说明.pdf',
      mediaType: 'file',
      createdAt: '2026-10-26T00:00:00.000Z'
    }
    const link: TaskLink = {
      id: 'link-1',
      taskId: attachmentTask.id,
      title: '最新指南',
      url: 'https://example.com/' + 'a'.repeat(140),
      note: '',
      createdAt: '2026-10-28T00:00:00.000Z',
      updatedAt: '2026-10-28T00:00:00.000Z'
    }
    api.attachmentTasks.list = vi.fn(async () => ({ ok: true as const, data: [attachmentTask] }))
    api.files.list = vi.fn(async () => ({ ok: true as const, data: [file] }))
    api.taskLinks.list = vi.fn(async () => ({ ok: true as const, data: [link] }))
    render(<App />)
    await user.click(
      await screen.findByRole('button', { name: `打开附件任务：${attachmentTask.title}` })
    )
    const materials = screen.getByRole('region', { name: '资料' })
    expect(within(materials).getByText('2 个资料')).toBeTruthy()
    const rows = materials.querySelectorAll('.attachment-file-list > li')
    expect(rows).toHaveLength(2)
    expect(rows[0].textContent).toContain(file.fileName)
    expect(rows[1].textContent).toContain(link.title)
    const url = within(materials).getByRole('button', { name: `打开网址：${link.title}` })
    expect(url.textContent).toBe(link.url)
    expect(url.className).toContain('task-link-url')
  })

  it('网络链接只允许 HTTP 和 HTTPS 地址', async () => {
    const user = userEvent.setup()
    const { api, attachmentTask } = makeApi()
    api.attachmentTasks.list = vi.fn(async () => ({ ok: true as const, data: [attachmentTask] }))
    render(<App />)
    await user.click(
      await screen.findByRole('button', { name: `打开附件任务：${attachmentTask.title}` })
    )
    await user.click(screen.getByRole('button', { name: '添加资料' }))
    await user.click(screen.getByRole('menuitem', { name: '添加网络链接' }))
    const dialog = await screen.findByRole('dialog', { name: '添加网络链接' })
    await user.type(within(dialog).getByLabelText('资料标题'), '邮件')
    await user.type(within(dialog).getByLabelText('网址'), 'mailto:person@example.com')
    fireEvent.submit(dialog)

    expect(await within(dialog).findByText('网址必须以 http:// 或 https:// 开头。')).toBeTruthy()
    expect(api.taskLinks.create).not.toHaveBeenCalled()
  })

  it('取消链接资料删除时保留资料，确认后显示删除说明并移除', async () => {
    const user = userEvent.setup()
    const { api, attachmentTask } = makeApi()
    const link: TaskLink = {
      id: 'link-1',
      taskId: attachmentTask.id,
      title: '参考页面',
      url: 'https://example.com',
      note: '',
      createdAt: '2026-10-27T00:00:00.000Z',
      updatedAt: '2026-10-27T00:00:00.000Z'
    }
    const links = [link]
    api.attachmentTasks.list = vi.fn(async () => ({ ok: true as const, data: [attachmentTask] }))
    api.taskLinks.list = vi.fn(async () => ({ ok: true as const, data: links }))
    api.taskLinks.remove = vi.fn(async ({ id }: { id: string }) => {
      const index = links.findIndex((entry) => entry.id === id)
      if (index >= 0) links.splice(index, 1)
      return { ok: true as const, data: undefined }
    })
    render(<App />)
    await user.click(
      await screen.findByRole('button', { name: `打开附件任务：${attachmentTask.title}` })
    )
    await user.click(await screen.findByRole('button', { name: '删除链接：参考页面' }))
    const confirmation = await screen.findByRole('alertdialog', { name: '删除网络链接？' })
    expect(
      within(confirmation).getByText(/只会删除本机保存的链接记录和任务说明中的引用/)
    ).toBeTruthy()
    await user.click(within(confirmation).getByRole('button', { name: '取消' }))
    expect(api.taskLinks.remove).not.toHaveBeenCalled()
    expect(screen.getByText('参考页面')).toBeTruthy()

    await user.click(screen.getByRole('button', { name: '删除链接：参考页面' }))
    await user.click(screen.getByRole('button', { name: '确认删除链接' }))
    await waitFor(() => expect(api.taskLinks.remove).toHaveBeenCalledWith({ id: link.id }))
    expect(screen.queryByText('参考页面')).toBeNull()
  })

  it('从临时清单拖入文件时创建附件任务并导入原文件', async () => {
    const user = userEvent.setup()
    const { api, attachmentTask } = makeApi()
    api.settings.get = vi.fn(async () => ({
      ok: true as const,
      data: {
        launchAtLogin: false,
        lastSelectedGroupId: 'group-1',
        attachmentRootDirectory: '/tmp/资料',
        theme: 'system' as const
      }
    }))
    const file = new File(['客户资料'], '客户资料.pdf', { type: 'application/pdf' })
    render(<App />)
    const temporaryList = await screen.findByRole('region', { name: '临时清单' })

    fireEvent.drop(temporaryList, { dataTransfer: { files: [file] } })

    const dialog = await screen.findByRole('dialog', { name: '新建附件任务' })
    expect(within(dialog).getByLabelText('任务名称')).toHaveProperty('value', '客户资料')
    await user.type(within(dialog).getByLabelText('截止日期和时间'), '2026-10-30T09:00')
    await user.click(within(dialog).getByRole('button', { name: '保存任务' }))

    await waitFor(() =>
      expect(api.attachmentTasks.create).toHaveBeenCalledWith(
        expect.objectContaining({ groupId: 'group-1', title: '客户资料' })
      )
    )
    await waitFor(() =>
      expect(api.files.addDroppedToTask).toHaveBeenCalledWith({
        taskId: attachmentTask.id,
        files: [file]
      })
    )
  })

  it('从临时清单粘贴文件时保留文件并要求填写任务截止时间', async () => {
    const { api } = makeApi()
    api.settings.get = vi.fn(async () => ({
      ok: true as const,
      data: {
        launchAtLogin: false,
        lastSelectedGroupId: 'group-1',
        attachmentRootDirectory: '/tmp/资料',
        theme: 'system' as const
      }
    }))
    const file = new File(['需求'], '需求说明.md', { type: 'text/markdown' })
    render(<App />)
    const temporaryList = await screen.findByRole('region', { name: '临时清单' })
    const pasteEvent = new Event('paste', { bubbles: true })
    Object.defineProperty(pasteEvent, 'clipboardData', { value: { files: [file] } })
    fireEvent(temporaryList, pasteEvent)

    const dialog = await screen.findByRole('dialog', { name: '新建附件任务' })
    expect(within(dialog).getByLabelText('任务名称')).toHaveProperty('value', '需求说明')
    expect(within(dialog).getByLabelText('截止日期和时间')).toHaveProperty('required', true)
    expect(api.attachmentTasks.create).not.toHaveBeenCalled()
    expect(api.files.addDroppedToTask).not.toHaveBeenCalled()
  })

  it('按下系统粘贴快捷键时从 Finder 文件 URL 创建附件任务', async () => {
    const { api, attachmentTask } = makeApi()
    api.settings.get = vi.fn(async () => ({
      ok: true as const,
      data: {
        launchAtLogin: false,
        lastSelectedGroupId: 'group-1',
        attachmentRootDirectory: '/tmp/资料',
        theme: 'system' as const
      }
    }))
    api.files.readClipboardFiles = vi.fn(async () => ({
      ok: true as const,
      data: [{ name: 'Finder 资料.md', path: '/tmp/Finder 资料.md' }]
    }))
    api.files.addPathsToTask = vi.fn(async () => ({
      ok: true as const,
      data: { canceled: false as const, added: [] as Attachment[], failed: [] }
    }))
    render(<App />)
    const temporaryList = await screen.findByRole('region', { name: '临时清单' })

    fireEvent.keyDown(temporaryList, { key: 'v', metaKey: true, bubbles: true })

    const dialog = await screen.findByRole('dialog', { name: '新建附件任务' })
    expect(within(dialog).getByLabelText('任务名称')).toHaveProperty('value', 'Finder 资料')
    expect(api.attachmentTasks.create).not.toHaveBeenCalled()
    expect(api.files.addDroppedToTask).not.toHaveBeenCalled()
    await userEvent
      .setup()
      .type(within(dialog).getByLabelText('截止日期和时间'), '2026-10-30T09:00')
    await userEvent.setup().click(within(dialog).getByRole('button', { name: '保存任务' }))

    await waitFor(() =>
      expect(api.files.addPathsToTask).toHaveBeenCalledWith({
        taskId: attachmentTask.id,
        paths: ['/tmp/Finder 资料.md']
      })
    )
  })

  it('保留 Windows Ctrl+V 的原生文件粘贴事件', async () => {
    const { api } = makeApi()
    render(<App />)
    const temporaryList = await screen.findByRole('region', { name: '临时清单' })

    fireEvent.keyDown(temporaryList, { key: 'v', ctrlKey: true, bubbles: true })

    expect(api.files.readClipboardFiles).not.toHaveBeenCalled()
  })

  it('没有分组时引导创建，并在创建后打开空清单', async () => {
    const user = userEvent.setup()
    const createdGroup: Group = {
      id: 'new-group',
      name: '学习',
      createdAt: '2026-10-27T00:00:00.000Z',
      updatedAt: '2026-10-27T00:00:00.000Z'
    }
    const { api } = makeApi({
      groups: {
        ...makeApiGroupsEmpty(),
        listWithCounts: vi
          .fn()
          .mockResolvedValueOnce({ ok: true, data: [] as GroupWithCount[] })
          .mockResolvedValue({ ok: true, data: [{ ...createdGroup, pendingCount: 0 }] }),
        create: vi.fn(async ({ name }: { name: string }) => ({
          ok: true,
          data: { ...createdGroup, name }
        }))
      }
    })
    render(<App />)

    expect(await screen.findByRole('heading', { name: '创建第一个分组' })).toBeTruthy()
    await user.click(screen.getAllByRole('button', { name: '创建分组' }).at(-1)!)
    const dialog = screen.getByRole('dialog', { name: '新建分组' })
    await user.type(within(dialog).getByLabelText('分组名称'), '学习')
    await user.click(within(dialog).getByRole('button', { name: '保存分组' }))

    await waitFor(() => expect(api.groups.create).toHaveBeenCalledWith({ name: '学习' }))
    expect(await screen.findByRole('heading', { name: '学习' })).toBeTruthy()
    expect(await screen.findByText('这里还没有事项。')).toBeTruthy()
  })

  it('创建临时事项时要求截止时间并保存独立提醒时间', async () => {
    const user = userEvent.setup()
    const { api } = makeApi()
    render(<App />)
    await screen.findByRole('heading', { name: '工作' })
    await user.click(screen.getByRole('button', { name: '＋ 添加事项' }))
    const dialog = screen.getByRole('dialog', { name: '添加事项' })
    await user.type(within(dialog).getByLabelText('事项名称'), '预约评审')
    await user.type(within(dialog).getByLabelText('截止日期和时间'), '2026-10-29T10:30')
    await user.click(within(dialog).getByRole('checkbox', { name: '设置提醒' }))
    await user.type(within(dialog).getByLabelText('提醒时间'), '2026-10-29T10:00')
    await user.click(within(dialog).getByRole('button', { name: '保存事项' }))

    await waitFor(() =>
      expect(api.temporaryItems.create).toHaveBeenCalledWith({
        groupId: 'group-1',
        title: '预约评审',
        dueAt: new Date('2026-10-29T10:30').toISOString(),
        reminderAt: new Date('2026-10-29T10:00').toISOString()
      })
    )
  })

  it('未启用提醒时仍可只按截止时间保存事项', async () => {
    const user = userEvent.setup()
    const { api } = makeApi()
    render(<App />)
    await screen.findByRole('heading', { name: '工作' })
    await user.click(screen.getByRole('button', { name: '＋ 添加事项' }))
    const dialog = screen.getByRole('dialog', { name: '添加事项' })
    await user.type(within(dialog).getByLabelText('事项名称'), '只设截止时间')
    await user.type(within(dialog).getByLabelText('截止日期和时间'), '2026-10-29T11:00')
    await user.click(within(dialog).getByRole('button', { name: '保存事项' }))

    await waitFor(() =>
      expect(api.temporaryItems.create).toHaveBeenCalledWith({
        groupId: 'group-1',
        title: '只设截止时间',
        dueAt: new Date('2026-10-29T11:00').toISOString(),
        reminderAt: null
      })
    )
  })

  it('点击应用内提醒后打开所属分组和事项', async () => {
    const user = userEvent.setup()
    const group = {
      id: 'group-1',
      name: '工作',
      createdAt: '2026-10-27T00:00:00.000Z',
      updatedAt: '2026-10-27T00:00:00.000Z'
    }
    const item: TemporaryItem = {
      id: 'item-1',
      groupId: group.id,
      title: '交付报告',
      dueAt: '2026-10-28T09:00:00.000Z',
      reminderAt: null,
      completedAt: null,
      createdAt: group.createdAt,
      updatedAt: group.updatedAt
    }
    makeApi({
      reminders: {
        listNotifications: vi.fn(async () => ({
          ok: true,
          data: [
            {
              id: 'notice-1',
              itemId: 'item-1',
              triggeredAt: '2026-10-27T08:00:00.000Z',
              groupId: 'group-1',
              groupName: '工作',
              itemTitle: '交付报告'
            }
          ]
        })),
        onNotificationsChanged: vi.fn(() => () => undefined)
      },
      temporaryItems: {
        ...makeApiTemporaryItems(item),
        list: vi.fn(async () => ({ ok: true, data: [item] }))
      }
    })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: /通知/ }))
    await user.click(await screen.findByRole('button', { name: '打开提醒：交付报告' }))

    expect(await screen.findByRole('heading', { name: group.name })).toBeTruthy()
    expect(screen.getByText(item.title)).toBeTruthy()
  })

  it('停留在通知页时收到新提醒会立即更新列表', async () => {
    const user = userEvent.setup()
    const notice = {
      id: 'notice-live',
      itemId: 'item-live',
      triggeredAt: '2026-10-27T08:00:00.000Z',
      groupId: 'group-1',
      groupName: '工作',
      itemTitle: '刚触发的提醒'
    }
    let notifications: (typeof notice)[] = []
    let notifyChanged: (() => void) | undefined
    makeApi({
      reminders: {
        listNotifications: vi.fn(async () => ({ ok: true, data: notifications })),
        onNotificationsChanged: vi.fn((listener: () => void) => {
          notifyChanged = listener
          return () => {
            notifyChanged = undefined
          }
        })
      }
    })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: /通知/ }))
    expect(screen.getByText('目前没有待处理的提醒。')).toBeTruthy()

    notifications = [notice]
    await act(async () => notifyChanged?.())

    expect(await screen.findByText('刚触发的提醒')).toBeTruthy()
  })

  it('归档列表可按原分组筛选事项', async () => {
    const user = userEvent.setup()
    const groups = [
      {
        id: 'group-1',
        name: '工作',
        createdAt: '2026-10-27T00:00:00.000Z',
        updatedAt: '2026-10-27T00:00:00.000Z'
      },
      {
        id: 'group-2',
        name: '家庭',
        createdAt: '2026-10-27T00:00:00.000Z',
        updatedAt: '2026-10-27T00:00:00.000Z'
      }
    ]
    const archived = [
      {
        id: 'item-1',
        groupId: 'group-1',
        title: '工作归档',
        dueAt: '2026-10-28T09:00:00.000Z',
        reminderAt: null,
        completedAt: '2026-10-27T08:00:00.000Z',
        createdAt: groups[0].createdAt,
        updatedAt: groups[0].updatedAt
      },
      {
        id: 'item-2',
        groupId: 'group-2',
        title: '家庭归档',
        dueAt: '2026-10-29T09:00:00.000Z',
        reminderAt: null,
        completedAt: '2026-10-27T08:00:00.000Z',
        createdAt: groups[0].createdAt,
        updatedAt: groups[0].updatedAt
      }
    ] as TemporaryItem[]
    const listTemporary = vi.fn(async (input?: { groupId?: string }) => ({
      ok: true as const,
      data: input?.groupId ? archived.filter((entry) => entry.groupId === input.groupId) : archived
    }))
    makeApi({
      groups: {
        ...makeApiGroupsEmpty(),
        listWithCounts: vi.fn(async () => ({
          ok: true as const,
          data: groups.map((group) => ({ ...group, pendingCount: 0 }))
        }))
      },
      archives: {
        listTemporary,
        restoreTemporary: vi.fn(async () => ({ ok: true as const, data: archived[0] }))
      }
    })
    render(<App />)
    await user.click(await screen.findByRole('button', { name: /归档/ }))

    expect(await screen.findByText('工作归档')).toBeTruthy()
    expect(screen.getByText('家庭归档')).toBeTruthy()
    await user.selectOptions(screen.getByLabelText('按分组筛选'), 'group-1')

    await waitFor(() => expect(listTemporary).toHaveBeenLastCalledWith({ groupId: 'group-1' }))
    expect(screen.getByText('工作归档')).toBeTruthy()
    expect(screen.queryByText('家庭归档')).toBeNull()
  })

  it('附件任务归档按分组展示并可恢复', async () => {
    const user = userEvent.setup()
    const { api, attachmentTask, group } = makeApi()
    const archivedTask: AttachmentTask = {
      ...attachmentTask,
      completedAt: '2026-10-27T08:00:00.000Z',
      archivedAt: '2026-10-27T09:00:00.000Z'
    }
    api.attachmentTasks.list = vi.fn(async () => ({ ok: true as const, data: [archivedTask] }))
    api.attachmentTasks.restore = vi.fn(async () => ({
      ok: true as const,
      data: { ...archivedTask, completedAt: null, archivedAt: null }
    }))
    render(<App />)
    await user.click(await screen.findByRole('button', { name: /归档/ }))
    await user.click(screen.getByRole('button', { name: '附件任务' }))

    expect(await screen.findByText('客户提案')).toBeTruthy()
    expect(screen.getByText(new RegExp(`${group.name} · 归档于`))).toBeTruthy()
    expect(api.attachmentTasks.list).toHaveBeenCalledWith({
      groupId: group.id,
      includeArchived: true
    })
    await user.click(screen.getByRole('button', { name: '恢复任务' }))
    await waitFor(() =>
      expect(api.attachmentTasks.restore).toHaveBeenCalledWith({ id: archivedTask.id })
    )
    expect(screen.queryByText('客户提案')).toBeNull()
  })

  it('工作台列表为已完成且子任务全部完成的附件任务提供归档入口', async () => {
    const user = userEvent.setup()
    const { api, attachmentTask } = makeApi()
    const completedTask = { ...attachmentTask, completedAt: '2026-10-27T08:00:00.000Z' }
    api.attachmentTasks.list = vi.fn(async () => ({ ok: true as const, data: [completedTask] }))

    render(<App />)

    await user.click(await screen.findByRole('button', { name: '更多附件任务操作：客户提案' }))
    await user.click(screen.getByRole('menuitem', { name: '归档' }))
    expect(screen.getByRole('alertdialog', { name: '归档附件任务？' })).toBeTruthy()
    await user.click(screen.getByRole('button', { name: '确认归档' }))

    await waitFor(() =>
      expect(api.attachmentTasks.archive).toHaveBeenCalledWith({ id: completedTask.id })
    )
  })

  it('工作台列表说明已完成附件任务仍有子任务未完成时不能归档', async () => {
    const { api, attachmentTask } = makeApi()
    const completedTask = { ...attachmentTask, completedAt: '2026-10-27T08:00:00.000Z' }
    api.attachmentTasks.list = vi.fn(async () => ({ ok: true as const, data: [completedTask] }))
    api.subtasks.list = vi.fn(async () => ({
      ok: true as const,
      data: [
        {
          id: 'subtask-1',
          taskId: completedTask.id,
          title: '提交材料',
          dueAt: '2026-10-30T09:00:00.000Z',
          reminderAt: null,
          completedAt: null,
          createdAt: completedTask.createdAt,
          updatedAt: completedTask.updatedAt
        }
      ]
    }))

    render(<App />)

    await userEvent
      .setup()
      .click(await screen.findByRole('button', { name: '更多附件任务操作：客户提案' }))
    expect(await screen.findByRole('menuitem', { name: '还有 1 项子任务未完成' })).toHaveProperty(
      'disabled',
      true
    )
    expect(api.attachmentTasks.archive).not.toHaveBeenCalled()
  })

  it('启动时优先回到上次打开的分组', async () => {
    const groupA = {
      id: 'group-1',
      name: '工作',
      createdAt: '2026-10-27T00:00:00.000Z',
      updatedAt: '2026-10-27T00:00:00.000Z'
    }
    const groupB = {
      id: 'group-2',
      name: '家庭',
      createdAt: '2026-10-27T00:00:00.000Z',
      updatedAt: '2026-10-27T00:00:00.000Z'
    }
    makeApi({
      groups: {
        ...makeApiGroupsEmpty(),
        listWithCounts: vi.fn(async () => ({
          ok: true as const,
          data: [
            { ...groupA, pendingCount: 0 },
            { ...groupB, pendingCount: 0 }
          ]
        }))
      },
      settings: {
        get: vi.fn(async () => ({
          ok: true as const,
          data: {
            launchAtLogin: false,
            lastSelectedGroupId: 'group-2',
            attachmentRootDirectory: null,
            theme: 'system' as const
          }
        }))
      }
    })
    render(<App />)

    expect(await screen.findByRole('heading', { name: '家庭' })).toBeTruthy()
  })
})

function makeApiGroupsEmpty(): TaskHelperApi['groups'] {
  return {
    list: vi.fn(async () => ({ ok: true as const, data: [] as Group[] })),
    listWithCounts: vi.fn(async () => ({ ok: true as const, data: [] as GroupWithCount[] })),
    reorder: vi.fn(async () => ({ ok: true as const, data: undefined })),
    create: vi.fn(async () => ({ ok: true as const, data: {} as Group })),
    rename: vi.fn(async () => ({ ok: true as const, data: {} as Group })),
    delete: vi.fn(async () => ({ ok: true as const, data: undefined }))
  }
}

function makeApiTemporaryItems(item: TemporaryItem): TaskHelperApi['temporaryItems'] {
  return {
    list: vi.fn(async () => ({ ok: true as const, data: [] as TemporaryItem[] })),
    reorder: vi.fn(async () => ({ ok: true as const, data: undefined })),
    create: vi.fn(async () => ({ ok: true as const, data: item })),
    update: vi.fn(async () => ({ ok: true as const, data: item })),
    convertToAttachmentTask: vi.fn(async () => ({ ok: true as const, data: {} as AttachmentTask })),
    delete: vi.fn(async () => ({ ok: true as const, data: undefined })),
    setCompleted: vi.fn(async () => ({ ok: true as const, data: item }))
  }
}
