import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react'
import type {
  AppSettings,
  Attachment,
  ClipboardFile,
  AttachmentSubtask,
  AttachmentTask,
  CalendarEntry,
  Countdown,
  CountdownStyle,
  Group,
  Quadrant,
  QuadrantEntry,
  ReminderNotification,
  Tag,
  TaskLink,
  TaskTargetType,
  ThemePreference,
  TemporaryItem
} from '../../shared/api'
import { getCountdownDateState } from '../../shared/countdown-date'
import FocusPage from './FocusPage'
import HabitsPage from './HabitsPage'
import WorkspaceScrollbar from './WorkspaceScrollbar'
import DateTimePicker from './DateTimePicker'

type View =
  | 'list'
  | 'calendar'
  | 'quadrants'
  | 'countdowns'
  | 'focus'
  | 'habits'
  | 'archive'
  | 'notifications'
  | 'tags'
  | 'settings'
type ArchiveKind = 'temporary' | 'attachment'
type CalendarMode = 'day' | 'week' | 'month' | 'year' | 'agenda' | 'multi-day' | 'multi-week'

const calendarModes: { value: CalendarMode; label: string }[] = [
  { value: 'day', label: '日' },
  { value: 'week', label: '周' },
  { value: 'month', label: '月' },
  { value: 'year', label: '年' },
  { value: 'agenda', label: '日程' },
  { value: 'multi-day', label: '多日（5天）' },
  { value: 'multi-week', label: '多周（2周）' }
]
const quadrants: Array<{ value: Quadrant; label: string; shortLabel: string }> = [
  { value: 'urgentImportant', label: '重要且紧急', shortLabel: '重要且紧急' },
  { value: 'importantNotUrgent', label: '重要不紧急', shortLabel: '重要不紧急' },
  { value: 'notImportantUrgent', label: '不重要但紧急', shortLabel: '不重要但紧急' },
  { value: 'notImportantNotUrgent', label: '不重要不紧急', shortLabel: '不重要不紧急' }
]
type Dialog =
  | { kind: 'group'; group?: Group }
  | { kind: 'countdown'; countdown?: Countdown }
  | { kind: 'delete-countdown'; countdown: Countdown }
  | {
      kind: 'item'
      item?: TemporaryItem
      draft?: { title: string; dueAt: string; reminderAt: string | null }
    }
  | {
      kind: 'convert-item'
      item: TemporaryItem
      input: {
        title: string
        dueAt: string
        reminderAt: string | null
        tagIds: string[]
        quadrant: Quadrant | null
      }
    }
  | { kind: 'attachment-task'; task?: AttachmentTask; initialTitle?: string }
  | { kind: 'subtask'; taskId: string; subtask?: AttachmentSubtask }
  | { kind: 'delete-subtask'; subtask: AttachmentSubtask }
  | { kind: 'delete-attachment'; attachment: Attachment }
  | { kind: 'task-link'; taskId: string; link?: TaskLink }
  | { kind: 'delete-task-link'; link: TaskLink }
  | { kind: 'archive-attachment-task'; task: AttachmentTask }
  | { kind: 'delete-item'; item: TemporaryItem }
  | { kind: 'delete-group'; group: Group }
  | null
type CalendarTooltip = {
  key: string
  text: string
  left: number
  top: number
  placement: 'above' | 'below'
} | null

const tagColorOptions = [
  { name: '海松绿', color: '#368A82' },
  { name: '珊瑚红', color: '#C64C4C' },
  { name: '琥珀橙', color: '#A85F18' },
  { name: '靛蓝', color: '#5864B3' },
  { name: '葡萄紫', color: '#76549A' },
  { name: '湖水蓝', color: '#2E7293' },
  { name: '森林绿', color: '#4E7D4A' }
]

function localDateTime(value: string): string {
  const date = new Date(value)
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
  return local.toISOString().slice(0, 16)
}

function attachmentTaskTitle(fileName: string): string {
  const extensionIndex = fileName.lastIndexOf('.')
  return extensionIndex > 0 ? fileName.slice(0, extensionIndex) : fileName
}

function displayDate(value: string): string {
  return new Intl.DateTimeFormat('zh-CN', {
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  }).format(new Date(value))
}

function getCalendarRange(date: Date, mode: CalendarMode): { startAt: string; endAt: string } {
  const start = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  let end: Date
  switch (mode) {
    case 'day':
      end = new Date(start)
      end.setDate(end.getDate() + 1)
      break
    case 'week':
      start.setDate(start.getDate() - start.getDay())
      end = new Date(start)
      end.setDate(end.getDate() + 7)
      break
    case 'month':
      start.setDate(1)
      start.setDate(start.getDate() - start.getDay())
      end = new Date(start)
      end.setDate(end.getDate() + 42)
      break
    case 'year':
      start.setMonth(0, 1)
      end = new Date(start.getFullYear() + 1, 0, 1)
      break
    case 'agenda':
      start.setDate(1)
      end = new Date(start.getFullYear(), start.getMonth() + 1, 1)
      break
    case 'multi-day':
      end = new Date(start)
      end.setDate(end.getDate() + 5)
      break
    case 'multi-week':
      start.setDate(start.getDate() - start.getDay())
      end = new Date(start)
      end.setDate(end.getDate() + 14)
      break
  }
  return { startAt: start.toISOString(), endAt: end.toISOString() }
}

function shiftCalendarDate(date: Date, mode: CalendarMode, direction: -1 | 1): Date {
  const next = new Date(date)
  switch (mode) {
    case 'day':
      next.setDate(next.getDate() + direction)
      break
    case 'week':
      next.setDate(next.getDate() + direction * 7)
      break
    case 'month':
    case 'agenda':
      next.setDate(1)
      next.setMonth(next.getMonth() + direction)
      break
    case 'year':
      next.setMonth(0, 1)
      next.setFullYear(next.getFullYear() + direction)
      break
    case 'multi-day':
      next.setDate(next.getDate() + direction * 5)
      break
    case 'multi-week':
      next.setDate(next.getDate() + direction * 14)
      break
  }
  return next
}

function datesInRange(range: { startAt: string; endAt: string }): Date[] {
  const start = new Date(range.startAt)
  const end = new Date(range.endAt)
  const dates: Date[] = []
  for (const day = new Date(start); day < end; day.setDate(day.getDate() + 1)) {
    dates.push(new Date(day))
  }
  return dates
}

function formatDateRange(start: Date, endExclusive: Date): string {
  const end = new Date(endExclusive)
  end.setDate(end.getDate() - 1)
  const formatter = new Intl.DateTimeFormat('zh-CN', {
    year: start.getFullYear() === end.getFullYear() ? undefined : 'numeric',
    month: 'numeric',
    day: 'numeric'
  })
  return `${formatter.format(start)}–${formatter.format(end)}`
}

function localDayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function moveBefore<T extends { id: string }>(
  values: T[],
  draggedId: string,
  targetId: string
): T[] {
  const from = values.findIndex(({ id }) => id === draggedId)
  const to = values.findIndex(({ id }) => id === targetId)
  if (from < 0 || to < 0 || from === to) return values
  const next = [...values]
  const [dragged] = next.splice(from, 1)
  next.splice(to, 0, dragged)
  return next
}

function moveBy<T>(values: T[], index: number, offset: -1 | 1): T[] {
  const target = index + offset
  if (target < 0 || target >= values.length) return values
  const next = [...values]
  ;[next[index], next[target]] = [next[target], next[index]]
  return next
}

function unfinishedFirst<T extends { completedAt: string | null }>(values: T[]): T[] {
  return [
    ...values.filter((value) => !value.completedAt),
    ...values.filter((value) => value.completedAt)
  ]
}

function App(): React.JSX.Element {
  const api = window.taskHelper
  const workspaceRef = useRef<HTMLElement>(null)
  const [groups, setGroups] = useState<Group[]>([])
  const [selectedGroupId, setSelectedGroupId] = useState<string | null>(null)
  const [items, setItems] = useState<TemporaryItem[]>([])
  const [attachmentTasks, setAttachmentTasks] = useState<AttachmentTask[]>([])
  const [unfinishedSubtaskCounts, setUnfinishedSubtaskCounts] = useState<Record<string, number>>({})
  const [availableTags, setAvailableTags] = useState<Tag[]>([])
  const [attachmentTaskTags, setAttachmentTaskTags] = useState<Record<string, Tag[]>>({})
  const [temporaryItemTags, setTemporaryItemTags] = useState<Record<string, Tag[]>>({})
  const [subtaskTags, setSubtaskTags] = useState<Record<string, Tag[]>>({})
  const [selectedTagIds, setSelectedTagIds] = useState<string[]>([])
  const [dialogQuadrant, setDialogQuadrant] = useState<Quadrant | ''>('')
  const [tagManagerOpen, setTagManagerOpen] = useState(false)
  const [newTagName, setNewTagName] = useState('')
  const [newTagColor, setNewTagColor] = useState('#368A82')
  const [editingTag, setEditingTag] = useState<Tag | null>(null)
  const [editingTagName, setEditingTagName] = useState('')
  const [tagToDelete, setTagToDelete] = useState<Tag | null>(null)
  const [selectedAttachmentTaskId, setSelectedAttachmentTaskId] = useState<string | null>(null)
  const [subtasks, setSubtasks] = useState<AttachmentSubtask[]>([])
  const [taskAttachments, setTaskAttachments] = useState<Attachment[]>([])
  const [taskLinks, setTaskLinks] = useState<TaskLink[]>([])
  const [materialsMenuOpen, setMaterialsMenuOpen] = useState(false)
  const [taskLinkFormError, setTaskLinkFormError] = useState('')
  const [imagePreviews, setImagePreviews] = useState<Record<string, string>>({})
  const [archives, setArchives] = useState<TemporaryItem[]>([])
  const [attachmentArchives, setAttachmentArchives] = useState<AttachmentTask[]>([])
  const [calendarEntries, setCalendarEntries] = useState<CalendarEntry[]>([])
  const [countdowns, setCountdowns] = useState<Countdown[]>([])
  const [quadrantEntries, setQuadrantEntries] = useState<QuadrantEntry[]>([])
  const [quadrantGroupFilter, setQuadrantGroupFilter] = useState('')
  const [quadrantTypeFilter, setQuadrantTypeFilter] = useState('')
  const [quadrantTagFilter, setQuadrantTagFilter] = useState('')
  const [quadrantMenu, setQuadrantMenu] = useState<{
    entry: QuadrantEntry
    left: number
    top: number
  } | null>(null)
  const quadrantMenuRef = useRef<HTMLDivElement>(null)
  const [hoveredCalendarTooltip, setHoveredCalendarTooltip] = useState<CalendarTooltip>(null)
  const [focusedCalendarTooltip, setFocusedCalendarTooltip] = useState<CalendarTooltip>(null)
  const [calendarDate, setCalendarDate] = useState(() => new Date())
  const [calendarMode, setCalendarMode] = useState<CalendarMode>('month')
  const [focusArchiveTaskId, setFocusArchiveTaskId] = useState<string | null>(null)
  const [fileDropActive, setFileDropActive] = useState(false)
  const [pendingAttachmentFiles, setPendingAttachmentFiles] = useState<File[]>([])
  const [pendingAttachmentPaths, setPendingAttachmentPaths] = useState<string[]>([])
  const [notifications, setNotifications] = useState<ReminderNotification[]>([])
  const [unreadNotificationCount, setUnreadNotificationCount] = useState(0)
  const [archiveGroupId, setArchiveGroupId] = useState('')
  const [archiveKind, setArchiveKind] = useState<ArchiveKind>('temporary')
  const [settings, setSettings] = useState<AppSettings>({
    launchAtLogin: false,
    lastSelectedGroupId: null,
    attachmentRootDirectory: null,
    theme: 'system'
  })
  const [view, setView] = useState<View>('list')
  const [dialog, setDialog] = useState<Dialog>(null)
  const [groupMenuId, setGroupMenuId] = useState<string | null>(null)
  const groupMenuRef = useRef<HTMLDivElement>(null)
  const [reminderEnabled, setReminderEnabled] = useState(false)
  const [attachmentRootUnavailable, setAttachmentRootUnavailable] = useState(false)
  const [convertingItem, setConvertingItem] = useState(false)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [focusItemId, setFocusItemId] = useState<string | null>(null)
  const [focusSubtaskId, setFocusSubtaskId] = useState<string | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const lastScrolledItemId = useRef<string | null>(null)
  const lastScrolledSubtaskId = useRef<string | null>(null)
  const lastScrolledArchiveTaskId = useRef<string | null>(null)
  const selectedGroup = groups.find((group) => group.id === selectedGroupId) ?? null
  const selectedAttachmentTask =
    attachmentTasks.find((task) => task.id === selectedAttachmentTaskId) ?? null
  const calendarTooltip = focusedCalendarTooltip ?? hoveredCalendarTooltip

  useEffect(() => {
    const nextDueAt = [...items, ...attachmentTasks, ...subtasks]
      .filter((task) => !task.completedAt)
      .map((task) => Date.parse(task.dueAt))
      .filter((dueAt) => Number.isFinite(dueAt) && dueAt >= now)
      .sort((left, right) => left - right)[0]
    if (nextDueAt === undefined) return

    const timeout = window.setTimeout(
      () => setNow(Date.now()),
      Math.min(nextDueAt - now + 1, 2_147_483_647)
    )
    return () => window.clearTimeout(timeout)
  }, [attachmentTasks, items, now, subtasks])

  function isOverdue(dueAt: string, completedAt: string | null): boolean {
    return !completedAt && Date.parse(dueAt) < now
  }

  const openItem = useCallback(
    (target: Pick<ReminderNotification, 'groupId' | 'itemId' | 'targetType' | 'parentTaskId'>) => {
      setSelectedGroupId(target.groupId)
      if (target.targetType === 'attachmentTask' || target.targetType === 'subtask') {
        setSelectedAttachmentTaskId(
          target.targetType === 'subtask' ? (target.parentTaskId ?? null) : target.itemId
        )
        setFocusSubtaskId(target.targetType === 'subtask' ? target.itemId : null)
        lastScrolledSubtaskId.current = null
        setFocusItemId(null)
      } else {
        setSelectedAttachmentTaskId(null)
        setFocusSubtaskId(null)
        setFocusItemId(target.itemId)
        lastScrolledItemId.current = null
      }
      setView('list')
    },
    []
  )

  const refreshNotificationState = useCallback(async () => {
    const [noticesResult, unreadResult] = await Promise.all([
      api.reminders.listNotifications(),
      api.reminders.getUnreadCount()
    ])
    if (noticesResult.ok) setNotifications(noticesResult.data)
    else setError(noticesResult.error.message)
    if (unreadResult.ok) setUnreadNotificationCount(unreadResult.data)
    else setError(unreadResult.error.message)
  }, [api])

  async function openReminderNotification(notice: ReminderNotification): Promise<void> {
    if (!notice.isRead) {
      const result = await api.reminders.markNotificationRead({ id: notice.id })
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      setNotifications((current) =>
        current.map((item) => (item.id === notice.id ? { ...item, isRead: true } : item))
      )
      setUnreadNotificationCount((current) => Math.max(0, current - 1))
    }
    openItem(notice)
  }

  async function dismissReminderNotification(notice: ReminderNotification): Promise<void> {
    const result = await api.reminders.dismissNotification({ id: notice.id })
    if (!result.ok) {
      setError(result.error.message)
      return
    }
    setNotifications((current) => current.filter((item) => item.id !== notice.id))
    if (!notice.isRead) setUnreadNotificationCount((current) => Math.max(0, current - 1))
  }

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme
  }, [settings.theme])

  const loadGroups = useCallback(async () => {
    setLoading(true)
    const [groupResult, settingsResult] = await Promise.all([api.groups.list(), api.settings.get()])
    if (groupResult.ok) {
      setGroups(groupResult.data)
      if (settingsResult.ok) setSettings(settingsResult.data)
      setSelectedGroupId((current) =>
        current && groupResult.data.some((group) => group.id === current)
          ? current
          : settingsResult.ok &&
              groupResult.data.some((group) => group.id === settingsResult.data.lastSelectedGroupId)
            ? settingsResult.data.lastSelectedGroupId
            : (groupResult.data[0]?.id ?? null)
      )
    } else setError(groupResult.error.message)
    setLoading(false)
  }, [api])

  const loadCountdowns = useCallback(async () => {
    const result = await api.countdowns.list()
    if (result.ok) setCountdowns(result.data)
    else setError(result.error.message)
  }, [api])

  async function saveCountdown(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    const form = event.currentTarget
    const formData = new FormData(form)
    const input = {
      title: String(formData.get('title') ?? ''),
      targetDate: String(formData.get('targetDate') ?? ''),
      yearly: formData.get('yearly') === 'on',
      note: String(formData.get('note') ?? ''),
      style: String(formData.get('style') ?? 'ocean') as CountdownStyle
    }
    const result =
      dialog?.kind === 'countdown' && dialog.countdown
        ? await api.countdowns.update({ id: dialog.countdown.id, ...input })
        : await api.countdowns.create(input)
    if (!result.ok) {
      setError(result.error.message)
      return
    }
    setCountdowns((current) => {
      const exists = current.some(({ id }) => id === result.data.id)
      return exists
        ? current.map((countdown) => (countdown.id === result.data.id ? result.data : countdown))
        : [...current, result.data]
    })
    setError('')
    setDialog(null)
  }

  async function removeCountdown(countdown: Countdown): Promise<void> {
    const result = await api.countdowns.delete({ id: countdown.id })
    if (!result.ok) {
      setError(result.error.message)
      return
    }
    setCountdowns((current) => current.filter(({ id }) => id !== countdown.id))
    setDialog(null)
  }

  async function saveCountdownOrder(next: Countdown[]): Promise<void> {
    setCountdowns(next)
    const result = await api.countdowns.reorder({ orderedIds: next.map(({ id }) => id) })
    if (!result.ok) {
      setError(result.error.message)
      void loadCountdowns()
    }
  }

  useEffect(() => {
    void Promise.resolve().then(loadGroups)
  }, [loadGroups])

  useEffect(
    () => {
      void Promise.resolve().then(refreshNotificationState)
      return api.reminders.onNotificationsChanged(() => void refreshNotificationState())
    },
    [api, refreshNotificationState]
  )

  const loadItems = useCallback(
    async (groupId: string) => {
      const result = await api.temporaryItems.list({ groupId })
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      setItems(result.data)
      const tagResults = await Promise.all(
        result.data.map((item) =>
          api.tags.listForTarget({ targetType: 'temporaryItem', targetId: item.id })
        )
      )
      setTemporaryItemTags((current) => ({
        ...current,
        ...Object.fromEntries(
          result.data.flatMap((item, index) => {
            const tags = tagResults[index]
            return tags?.ok ? [[item.id, tags.data]] : []
          })
        )
      }))
    },
    [api]
  )

  const loadAttachmentTasks = useCallback(
    async (groupId: string) => {
      const result = await api.attachmentTasks.list({ groupId })
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      setAttachmentTasks(result.data)
      const [tagResults, subtaskResults] = await Promise.all([
        Promise.all(result.data.map((task) => api.tags.listForTask({ taskId: task.id }))),
        Promise.all(result.data.map((task) => api.subtasks.list({ taskId: task.id })))
      ])
      setAttachmentTaskTags((current) => ({
        ...current,
        ...Object.fromEntries(
          result.data.flatMap((task, index) => {
            const tags = tagResults[index]
            return tags?.ok ? [[task.id, tags.data]] : []
          })
        )
      }))
      setUnfinishedSubtaskCounts(
        Object.fromEntries(
          result.data.flatMap((task, index) => {
            const subtasks = subtaskResults[index]
            if (!subtasks?.ok) {
              if (subtasks) setError(subtasks.error.message)
              return []
            }
            return [[task.id, subtasks.data.filter((subtask) => !subtask.completedAt).length]]
          })
        )
      )
    },
    [api]
  )

  useEffect(() => {
    void api.tags.list().then((result) => {
      if (result.ok) setAvailableTags(result.data)
      else setError(result.error.message)
    })
  }, [api])

  const loadAttachmentDetails = useCallback(
    async (taskId: string) => {
      const [subtaskResult, fileResult, tagResult, linkResult] = await Promise.all([
        api.subtasks.list({ taskId }),
        api.files.list({ taskId }),
        api.tags.listForTask({ taskId }),
        api.taskLinks.list({ taskId })
      ])
      if (subtaskResult.ok) setSubtasks(subtaskResult.data)
      else setError(subtaskResult.error.message)
      if (fileResult.ok) {
        setTaskAttachments(fileResult.data)
        const previews = await Promise.all(
          fileResult.data
            .filter((attachment) => attachment.mediaType === 'image')
            .map(async (attachment) => {
              const preview = await api.files.previewImage({ id: attachment.id })
              return preview.ok ? ([attachment.id, preview.data.dataUrl] as const) : null
            })
        )
        setImagePreviews(Object.fromEntries(previews.filter((entry) => entry !== null)))
      } else setError(fileResult.error.message)
      if (tagResult.ok)
        setAttachmentTaskTags((current) => ({ ...current, [taskId]: tagResult.data }))
      else setError(tagResult.error.message)
      if (linkResult.ok) setTaskLinks(linkResult.data)
      else setError(linkResult.error.message)
      if (subtaskResult.ok) {
        const subtaskTagResults = await Promise.all(
          subtaskResult.data.map((subtask) =>
            api.tags.listForTarget({ targetType: 'subtask', targetId: subtask.id })
          )
        )
        setSubtaskTags((current) => ({
          ...current,
          ...Object.fromEntries(
            subtaskResult.data.flatMap((subtask, index) => {
              const tags = subtaskTagResults[index]
              return tags?.ok ? [[subtask.id, tags.data]] : []
            })
          )
        }))
      }
    },
    [api]
  )

  const loadAttachmentArchives = useCallback(async () => {
    const visibleGroups = archiveGroupId
      ? groups.filter((group) => group.id === archiveGroupId)
      : groups
    const results = await Promise.all(
      visibleGroups.map((group) =>
        api.attachmentTasks.list({ groupId: group.id, includeArchived: true })
      )
    )
    const failure = results.find((result) => !result.ok)
    if (failure && !failure.ok) {
      setError(failure.error.message)
      return
    }
    setAttachmentArchives(
      results
        .flatMap((result) => (result.ok ? result.data : []))
        .filter((task) => task.archivedAt !== null)
        .sort((left, right) => right.archivedAt!.localeCompare(left.archivedAt!))
    )
  }, [api, archiveGroupId, groups])

  useEffect(() => {
    if (view === 'list' && selectedGroupId)
      void Promise.resolve().then(() => loadItems(selectedGroupId))
  }, [view, selectedGroupId, loadItems])

  useEffect(() => {
    if (view === 'list' && selectedGroupId)
      void Promise.resolve().then(() => loadAttachmentTasks(selectedGroupId))
  }, [view, selectedGroupId, loadAttachmentTasks])

  useEffect(() => {
    if (view === 'list' && selectedAttachmentTaskId)
      void Promise.resolve().then(() => loadAttachmentDetails(selectedAttachmentTaskId))
  }, [view, selectedAttachmentTaskId, loadAttachmentDetails])

  useEffect(() => {
    if (view !== 'calendar') return
    void api.calendar.list(getCalendarRange(calendarDate, calendarMode)).then((result) => {
      if (result.ok) setCalendarEntries(result.data)
      else setError(result.error.message)
    })
  }, [api, view, calendarDate, calendarMode])

  useEffect(() => {
    if (view !== 'quadrants') return
    const input = {
      ...(quadrantGroupFilter ? { groupId: quadrantGroupFilter } : {}),
      ...(quadrantTypeFilter ? { targetType: quadrantTypeFilter as TaskTargetType } : {}),
      ...(quadrantTagFilter ? { tagId: quadrantTagFilter } : {})
    }
    void api.quadrants.list(input).then((result) => {
      if (result.ok) setQuadrantEntries(result.data)
      else setError(result.error.message)
    })
  }, [api, view, quadrantGroupFilter, quadrantTypeFilter, quadrantTagFilter])

  useEffect(() => {
    if (!quadrantMenu) return
    quadrantMenuRef.current?.querySelector<HTMLButtonElement>('button')?.focus()
    const close = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setQuadrantMenu(null)
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [quadrantMenu])

  useEffect(() => {
    if (!groupMenuId) return
    groupMenuRef.current?.querySelector<HTMLButtonElement>('button')?.focus()
    const close = (event: KeyboardEvent): void => {
      if (event.key === 'Escape') setGroupMenuId(null)
    }
    window.addEventListener('keydown', close)
    return () => window.removeEventListener('keydown', close)
  }, [groupMenuId])

  useEffect(() => {
    if (
      !focusSubtaskId ||
      focusSubtaskId === lastScrolledSubtaskId.current ||
      !subtasks.some((subtask) => subtask.id === focusSubtaskId)
    )
      return
    document
      .getElementById(`subtask-${focusSubtaskId}`)
      ?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
    lastScrolledSubtaskId.current = focusSubtaskId
  }, [focusSubtaskId, subtasks])

  useEffect(() => {
    if (
      !focusItemId ||
      focusItemId === lastScrolledItemId.current ||
      !items.some((item) => item.id === focusItemId)
    )
      return
    document
      .getElementById(`item-${focusItemId}`)
      ?.scrollIntoView?.({ behavior: 'smooth', block: 'center' })
    lastScrolledItemId.current = focusItemId
  }, [items, focusItemId])

  useEffect(() => {
    if (
      !focusArchiveTaskId ||
      focusArchiveTaskId === lastScrolledArchiveTaskId.current ||
      !attachmentArchives.some((task) => task.id === focusArchiveTaskId)
    )
      return
    document.getElementById(`archive-task-${focusArchiveTaskId}`)?.scrollIntoView?.({
      behavior: 'smooth',
      block: 'center'
    })
    lastScrolledArchiveTaskId.current = focusArchiveTaskId
  }, [attachmentArchives, focusArchiveTaskId])

  useEffect(() => {
    if (view === 'archive' && archiveKind === 'temporary') {
      const input = archiveGroupId ? { groupId: archiveGroupId } : undefined
      void api.archives.listTemporary(input).then((result) => {
        if (result.ok) setArchives(result.data)
        else setError(result.error.message)
      })
    }
    if (view === 'archive' && archiveKind === 'attachment')
      void Promise.resolve().then(loadAttachmentArchives)
    if (view === 'notifications') {
      void Promise.resolve().then(refreshNotificationState)
    }
    if (view === 'settings') {
      void api.settings.get().then((result) => {
        if (result.ok) setSettings(result.data)
        else setError(result.error.message)
      })
    }
  }, [view, api, archiveGroupId, archiveKind, loadAttachmentArchives, refreshNotificationState])

  const orderedItems = unfinishedFirst(items)
  const orderedAttachmentTasks = unfinishedFirst(attachmentTasks)

  async function saveGroupsOrder(next: Group[]): Promise<void> {
    const result = await api.groups.reorder({ orderedIds: next.map(({ id }) => id) })
    if (result.ok) setGroups(next)
    else setError(result.error.message)
  }

  async function saveItemsOrder(next: TemporaryItem[]): Promise<void> {
    if (!selectedGroupId) return
    const result = await api.temporaryItems.reorder({
      groupId: selectedGroupId,
      orderedIds: next.map(({ id }) => id)
    })
    if (result.ok) setItems(next)
    else setError(result.error.message)
  }

  async function saveAttachmentTasksOrder(next: AttachmentTask[]): Promise<void> {
    if (!selectedGroupId) return
    const result = await api.attachmentTasks.reorder({
      groupId: selectedGroupId,
      orderedIds: next.map(({ id }) => id)
    })
    if (result.ok) setAttachmentTasks(next)
    else setError(result.error.message)
  }

  function startReorderDrag(event: React.DragEvent, type: string, id: string): void {
    event.dataTransfer.effectAllowed = 'move'
    event.dataTransfer.setData('application/x-taskhelper-order', type)
    event.dataTransfer.setData('text/plain', id)
  }

  async function openCalendarEntry(entry: CalendarEntry): Promise<void> {
    setError('')
    const parentTaskId = entry.kind === 'subtask' ? entry.parentTaskId : entry.id
    if ((entry.kind === 'attachmentTask' || entry.kind === 'subtask') && entry.archivedAt) {
      setArchiveKind('attachment')
      setArchiveGroupId(entry.groupId)
      setFocusArchiveTaskId(parentTaskId ?? entry.id)
      lastScrolledArchiveTaskId.current = null
      setView('archive')
      return
    }
    setSelectedGroupId(entry.groupId)
    setView('list')
    if (entry.kind === 'attachmentTask' || entry.kind === 'subtask') {
      if (!parentTaskId) {
        setError('找不到子任务所属的附件任务。')
        return
      }
      setSelectedAttachmentTaskId(parentTaskId)
      return
    }
    const result = await api.temporaryItems.list({ groupId: entry.groupId })
    if (!result.ok) {
      setError(result.error.message)
      return
    }
    setItems(result.data)
    const item = result.data.find(({ id }) => id === entry.id)
    if (item) {
      await openItemDialog(item)
    }
  }

  async function openQuadrantEntry(entry: QuadrantEntry): Promise<void> {
    setError('')
    setView('list')
    setSelectedGroupId(entry.groupId)
    if (entry.targetType === 'temporaryItem') {
      setSelectedAttachmentTaskId(null)
      const result = await api.temporaryItems.list({ groupId: entry.groupId })
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      setItems(result.data)
      const item = result.data.find(({ id }) => id === entry.id)
      if (!item) return setError('找不到这个临时事项。')
      await openItemDialog(item)
      return
    }
    const taskId = entry.targetType === 'subtask' ? entry.parentTaskId : entry.id
    if (!taskId) return setError('找不到子任务所属的附件任务。')
    setSelectedAttachmentTaskId(taskId)
    setFocusSubtaskId(entry.targetType === 'subtask' ? entry.id : null)
    lastScrolledSubtaskId.current = null
  }

  async function openItemDialog(item?: TemporaryItem): Promise<void> {
    setReminderEnabled(Boolean(item?.reminderAt))
    setSelectedTagIds([])
    setDialogQuadrant('')
    if (item) {
      const [tagResult, quadrantResult] = await Promise.all([
        api.tags.listForTarget({ targetType: 'temporaryItem', targetId: item.id }),
        api.quadrants.list({ groupId: item.groupId, targetType: 'temporaryItem' })
      ])
      if (tagResult.ok) setSelectedTagIds(tagResult.data.map(({ id }) => id))
      else setError(tagResult.error.message)
      if (quadrantResult.ok)
        setDialogQuadrant(quadrantResult.data.find(({ id }) => id === item.id)?.quadrant ?? '')
      else setError(quadrantResult.error.message)
    }
    setDialog({ kind: 'item', item })
  }

  async function setEntryQuadrant(entry: QuadrantEntry, quadrant: Quadrant | null): Promise<void> {
    const result = await api.quadrants.set({
      targetType: entry.targetType,
      targetId: entry.id,
      quadrant
    })
    setQuadrantMenu(null)
    if (!result.ok) {
      setError(result.error.message)
      return
    }
    setQuadrantEntries((current) =>
      quadrant === null
        ? current.filter(
            (candidate) => candidate.id !== entry.id || candidate.targetType !== entry.targetType
          )
        : current.map((candidate) =>
            candidate.id === entry.id && candidate.targetType === entry.targetType
              ? { ...candidate, quadrant }
              : candidate
          )
    )
  }

  const monthTitle = new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long' }).format(
    calendarDate
  )
  const calendarRange = getCalendarRange(calendarDate, calendarMode)
  const calendarDays = datesInRange(calendarRange)
  const calendarRangeStart = new Date(calendarRange.startAt)
  const calendarRangeEnd = new Date(calendarRange.endAt)
  const calendarEntriesByDay = new Map<string, CalendarEntry[]>()
  for (const entry of calendarEntries) {
    const key = localDayKey(new Date(entry.dueAt))
    calendarEntriesByDay.set(key, [...(calendarEntriesByDay.get(key) ?? []), entry])
  }
  const calendarTitle = (() => {
    switch (calendarMode) {
      case 'day':
        return new Intl.DateTimeFormat('zh-CN', {
          year: 'numeric',
          month: 'long',
          day: 'numeric',
          weekday: 'long'
        }).format(calendarDate)
      case 'week':
        return formatDateRange(calendarRangeStart, calendarRangeEnd)
      case 'month':
        return monthTitle
      case 'year':
        return `${calendarDate.getFullYear()}年`
      case 'agenda':
        return `${monthTitle}日程`
      case 'multi-day':
      case 'multi-week':
        return formatDateRange(calendarRangeStart, calendarRangeEnd)
    }
  })()
  const navigationLabels: Record<CalendarMode, { previous: string; next: string }> = {
    day: { previous: '前一天', next: '后一天' },
    week: { previous: '上一周', next: '下一周' },
    month: { previous: '上个月', next: '下个月' },
    year: { previous: '上一年', next: '下一年' },
    agenda: { previous: '上个月', next: '下个月' },
    'multi-day': { previous: '前五天', next: '后五天' },
    'multi-week': { previous: '前两周', next: '后两周' }
  }

  function renderCalendarEntry(entry: CalendarEntry, showTime = false): React.JSX.Element {
    const isSubtask = entry.kind === 'subtask'
    const tooltipKey = `${entry.kind}-${entry.id}`
    const tooltipText = `${entry.groupName} · ${isSubtask ? `主任务：${entry.parentTaskTitle ?? '主任务'} · 子任务：${entry.title}` : entry.title}`
    const createTooltip = (element: HTMLButtonElement): NonNullable<CalendarTooltip> => {
      const bounds = element.getBoundingClientRect()
      const tooltipWidth = Math.min(360, window.innerWidth - 24)
      const placement =
        bounds.bottom + 130 < window.innerHeight || bounds.top < 130 ? 'below' : 'above'
      return {
        key: tooltipKey,
        text: tooltipText,
        left: Math.max(12, Math.min(bounds.left, window.innerWidth - tooltipWidth - 12)),
        top: placement === 'below' ? bounds.bottom + 8 : bounds.top - 8,
        placement
      }
    }
    return (
      <button
        key={`${entry.kind}-${entry.id}`}
        className={`calendar-entry ${isSubtask ? 'calendar-entry-subtask' : ''} ${showTime ? 'calendar-timeline-entry' : ''} ${entry.completedAt ? 'is-complete' : ''}`}
        aria-label={`${entry.completedAt ? '已完成，' : ''}${isSubtask ? '子任务，' : ''}${entry.groupName}，${isSubtask ? `${entry.parentTaskTitle ?? '主任务'}，` : ''}${entry.title}`}
        aria-describedby={
          calendarTooltip?.key === tooltipKey ? 'calendar-entry-tooltip' : undefined
        }
        onMouseEnter={(event) => setHoveredCalendarTooltip(createTooltip(event.currentTarget))}
        onMouseLeave={() => setHoveredCalendarTooltip(null)}
        onFocus={(event) => setFocusedCalendarTooltip(createTooltip(event.currentTarget))}
        onBlur={() => setFocusedCalendarTooltip(null)}
        onClick={() => {
          setHoveredCalendarTooltip(null)
          setFocusedCalendarTooltip(null)
          void openCalendarEntry(entry)
        }}
      >
        {showTime && (
          <time className="calendar-entry-time">
            {new Intl.DateTimeFormat('zh-CN', { hour: '2-digit', minute: '2-digit' }).format(
              new Date(entry.dueAt)
            )}
          </time>
        )}
        <span className="calendar-entry-group">{entry.groupName}</span>
        {isSubtask && (
          <span className="calendar-entry-parent">↳ {entry.parentTaskTitle ?? '主任务'}</span>
        )}
        <span className="calendar-entry-title">{entry.title}</span>
      </button>
    )
  }

  async function saveGroup(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const name = String(form.get('name') ?? '').trim()
    const result =
      dialog?.kind === 'group' && dialog.group
        ? await api.groups.rename({ id: dialog.group.id, name })
        : await api.groups.create({ name })
    if (!result.ok) {
      setError(result.error.message)
      return
    }
    setError('')
    const isNewGroup = dialog?.kind !== 'group' || !dialog.group
    if (isNewGroup) {
      setSelectedGroupId(result.data.id)
      await api.settings.setLastSelectedGroup({ groupId: result.data.id })
    }
    await loadGroups()
    setView('list')
    setDialog(null)
  }

  async function selectGroup(groupId: string): Promise<void> {
    setSelectedAttachmentTaskId(null)
    setSelectedGroupId(groupId)
    setView('list')
    setError('')
    const result = await api.settings.setLastSelectedGroup({ groupId })
    if (!result.ok) setError(result.error.message)
  }

  async function saveItem(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (!selectedGroup) return
    const form = new FormData(event.currentTarget)
    const title = String(form.get('title') ?? '').trim()
    const dueValue = String(form.get('dueAt') ?? '')
    const reminderValue = String(form.get('reminderAt') ?? '')
    if (!title || !dueValue) {
      setError('请填写事项名称和截止日期、时间。')
      return
    }
    const input = {
      title,
      dueAt: new Date(dueValue).toISOString(),
      reminderAt: reminderEnabled && reminderValue ? new Date(reminderValue).toISOString() : null
    }
    const result =
      dialog?.kind === 'item' && dialog.item
        ? await api.temporaryItems.update({ id: dialog.item.id, ...input })
        : await api.temporaryItems.create({ groupId: selectedGroup.id, ...input })
    if (!result.ok) {
      setError(result.error.message)
      return
    }
    let saveError = ''
    const [tagsResult, quadrantResult] = await Promise.all([
      api.tags.setForTarget({
        targetType: 'temporaryItem',
        targetId: result.data.id,
        tagIds: selectedTagIds
      }),
      result.data.completedAt
        ? Promise.resolve({ ok: true as const, data: undefined })
        : api.quadrants.set({
            targetType: 'temporaryItem',
            targetId: result.data.id,
            quadrant: dialogQuadrant || null
          })
    ])
    if (!quadrantResult.ok) saveError = quadrantResult.error.message
    if (!tagsResult.ok) saveError = tagsResult.error.message
    else setTemporaryItemTags((current) => ({ ...current, [result.data.id]: tagsResult.data }))
    setItems((current) =>
      dialog?.kind === 'item' && dialog.item
        ? current.map((item) => (item.id === result.data.id ? result.data : item))
        : [...current, result.data]
    )
    setError(saveError)
    setDialog(null)
  }

  function prepareItemConversion(form: HTMLFormElement | null): void {
    if (dialog?.kind !== 'item' || !dialog.item || dialog.item.completedAt || !form) return
    const values = new FormData(form)
    const title = String(values.get('title') ?? '').trim()
    const dueValue = String(values.get('dueAt') ?? '')
    const reminderValue = String(values.get('reminderAt') ?? '')
    if (!title || !dueValue || (reminderEnabled && !reminderValue)) {
      setError('请先填写事项名称、截止日期和已启用的提醒时间。')
      return
    }
    setError('')
    setAttachmentRootUnavailable(false)
    setDialog({
      kind: 'convert-item',
      item: dialog.item,
      input: {
        title,
        dueAt: new Date(dueValue).toISOString(),
        reminderAt: reminderEnabled ? new Date(reminderValue).toISOString() : null,
        tagIds: selectedTagIds,
        quadrant: dialogQuadrant || null
      }
    })
  }

  async function confirmItemConversion(): Promise<void> {
    if (dialog?.kind !== 'convert-item' || convertingItem) return
    setConvertingItem(true)
    const { item, input } = dialog
    const result = await api.temporaryItems.convertToAttachmentTask({ id: item.id, ...input })
    setConvertingItem(false)
    if (!result.ok) {
      setError(result.error.message)
      setAttachmentRootUnavailable(
        result.error.code === 'ROOT_NOT_SET' ||
          (result.error.code === 'NOT_FOUND' && result.error.message.includes('附件根目录'))
      )
      return
    }
    setItems((current) => current.filter(({ id }) => id !== item.id))
    setTemporaryItemTags((current) => {
      const next = { ...current }
      delete next[item.id]
      return next
    })
    setAttachmentTasks((current) =>
      current.some(({ id }) => id === result.data.id) ? current : [...current, result.data]
    )
    setAttachmentTaskTags((current) => ({
      ...current,
      [result.data.id]: availableTags.filter(({ id }) => input.tagIds.includes(id))
    }))
    setAttachmentRootUnavailable(false)
    setError('')
    setDialog(null)
  }

  async function beginAttachmentTask(input?: {
    initialTitle: string
    files?: File[]
    paths?: string[]
  }): Promise<void> {
    setError('')
    if (!settings.attachmentRootDirectory) {
      if (!(await chooseAttachmentRootDirectory())) return
    }
    const tags = await api.tags.list()
    if (!tags.ok) {
      setError(tags.error.message)
      return
    }
    setAvailableTags(tags.data)
    setSelectedTagIds([])
    setDialogQuadrant('')
    setTagManagerOpen(false)
    setEditingTag(null)
    setTagToDelete(null)
    setReminderEnabled(false)
    setPendingAttachmentFiles(input?.files ?? [])
    setPendingAttachmentPaths(input?.paths ?? [])
    setDialog({ kind: 'attachment-task', initialTitle: input?.initialTitle })
  }

  async function chooseAttachmentRootDirectory(): Promise<boolean> {
    const result = await api.files.chooseRootDirectory()
    if (!result.ok) {
      setError(result.error.message)
      return false
    }
    setSettings(result.data)
    if (!result.data.attachmentRootDirectory) {
      setError('创建附件任务前，请先选择资料目录。')
      return false
    }
    setAttachmentRootUnavailable(false)
    setError('')
    return true
  }

  async function handleFilePasteShortcut(
    event: React.KeyboardEvent<HTMLElement>,
    taskId?: string
  ): Promise<void> {
    if (!event.metaKey || event.key.toLowerCase() !== 'v') return
    if (
      event.target instanceof HTMLElement &&
      event.target.closest('input, textarea, select, [contenteditable="true"]')
    )
      return
    event.preventDefault()
    const result = await api.files.readClipboardFiles()
    if (!result.ok) {
      setError(result.error.message)
      return
    }
    if (result.data.length === 0) return
    if (taskId) {
      const imported = await api.files.addPathsToTask({
        taskId,
        paths: result.data.map((file) => file.path)
      })
      if (!imported.ok) setError(imported.error.message)
      else {
        setError(
          imported.data.failed.map((failure) => `${failure.path}：${failure.message}`).join('；')
        )
        await loadAttachmentDetails(taskId)
      }
      return
    }
    const firstFile: ClipboardFile = result.data[0]
    await beginAttachmentTask({
      initialTitle: attachmentTaskTitle(firstFile.name),
      paths: result.data.map((file) => file.path)
    })
  }

  async function editAttachmentTask(task: AttachmentTask): Promise<void> {
    const [allTags, taskTags, quadrantResult] = await Promise.all([
      api.tags.list(),
      api.tags.listForTask({ taskId: task.id }),
      api.quadrants.list({ groupId: task.groupId, targetType: 'attachmentTask' })
    ])
    if (!allTags.ok || !taskTags.ok || !quadrantResult.ok) {
      setError(
        !allTags.ok
          ? allTags.error.message
          : !taskTags.ok
            ? taskTags.error.message
            : !quadrantResult.ok
              ? quadrantResult.error.message
              : ''
      )
      return
    }
    setAvailableTags(allTags.data)
    setSelectedTagIds(taskTags.data.map((tag) => tag.id))
    setDialogQuadrant(quadrantResult.data.find(({ id }) => id === task.id)?.quadrant ?? '')
    setTagManagerOpen(false)
    setEditingTag(null)
    setTagToDelete(null)
    setReminderEnabled(Boolean(task.reminderAt))
    setDialog({ kind: 'attachment-task', task })
  }

  async function createTag(): Promise<void> {
    const result = await api.tags.create({ name: newTagName, color: newTagColor })
    if (!result.ok) {
      setError(result.error.message)
      return
    }
    setAvailableTags((current) =>
      [...current, result.data].sort((left, right) => left.name.localeCompare(right.name, 'zh-CN'))
    )
    setSelectedTagIds((current) => [...new Set([...current, result.data.id])])
    setNewTagName('')
    setError('')
  }

  async function saveTagName(): Promise<void> {
    if (!editingTag) return
    const result = await api.tags.rename({ id: editingTag.id, name: editingTagName })
    if (!result.ok) {
      setError(result.error.message)
      return
    }
    setAvailableTags((current) =>
      current.map((tag) => (tag.id === result.data.id ? result.data : tag))
    )
    setAttachmentTaskTags((current) =>
      Object.fromEntries(
        Object.entries(current).map(([taskId, tags]) => [
          taskId,
          tags.map((tag) => (tag.id === result.data.id ? result.data : tag))
        ])
      )
    )
    setTemporaryItemTags((current) =>
      Object.fromEntries(
        Object.entries(current).map(([id, tags]) => [
          id,
          tags.map((tag) => (tag.id === result.data.id ? result.data : tag))
        ])
      )
    )
    setSubtaskTags((current) =>
      Object.fromEntries(
        Object.entries(current).map(([id, tags]) => [
          id,
          tags.map((tag) => (tag.id === result.data.id ? result.data : tag))
        ])
      )
    )
    setEditingTag(null)
    setError('')
  }

  async function confirmDeleteTag(): Promise<void> {
    if (!tagToDelete) return
    const result = await api.tags.delete({ id: tagToDelete.id })
    if (!result.ok) {
      setError(result.error.message)
      return
    }
    setAvailableTags((current) => current.filter((tag) => tag.id !== tagToDelete.id))
    setAttachmentTaskTags((current) =>
      Object.fromEntries(
        Object.entries(current).map(([taskId, tags]) => [
          taskId,
          tags.filter((tag) => tag.id !== tagToDelete.id)
        ])
      )
    )
    setTemporaryItemTags((current) =>
      Object.fromEntries(
        Object.entries(current).map(([id, tags]) => [
          id,
          tags.filter((tag) => tag.id !== tagToDelete.id)
        ])
      )
    )
    setSubtaskTags((current) =>
      Object.fromEntries(
        Object.entries(current).map(([id, tags]) => [
          id,
          tags.filter((tag) => tag.id !== tagToDelete.id)
        ])
      )
    )
    setSelectedTagIds((current) => current.filter((id) => id !== tagToDelete.id))
    setTagToDelete(null)
    setError('')
  }

  async function saveAttachmentTask(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (!selectedGroup) return
    const form = new FormData(event.currentTarget)
    const title = String(form.get('title') ?? '').trim()
    const dueValue = String(form.get('dueAt') ?? '')
    const reminderValue = String(form.get('reminderAt') ?? '')
    const introduction = String(form.get('introduction') ?? '')
    const content = String(form.get('content') ?? '')
    if (!title || !dueValue) {
      setError('请填写任务名称和截止日期、时间。')
      return
    }
    const input = {
      title,
      introduction,
      content,
      dueAt: new Date(dueValue).toISOString(),
      reminderAt: reminderEnabled && reminderValue ? new Date(reminderValue).toISOString() : null
    }
    const result =
      dialog?.kind === 'attachment-task' && dialog.task
        ? await api.attachmentTasks.update({ id: dialog.task.id, ...input })
        : await api.attachmentTasks.create({ groupId: selectedGroup.id, ...input })
    if (!result.ok) {
      setAttachmentRootUnavailable(
        result.error.code === 'NOT_FOUND' && result.error.message.includes('附件根目录')
      )
      setError(result.error.message)
      return
    }
    const [tagResult, quadrantResult] = await Promise.all([
      api.tags.setForTarget({
        targetType: 'attachmentTask',
        targetId: result.data.id,
        tagIds: selectedTagIds
      }),
      result.data.completedAt
        ? Promise.resolve({ ok: true as const, data: undefined })
        : api.quadrants.set({
            targetType: 'attachmentTask',
            targetId: result.data.id,
            quadrant: dialogQuadrant || null
          })
    ])
    setAttachmentTasks((current) =>
      dialog?.kind === 'attachment-task' && dialog.task
        ? current.map((task) => (task.id === result.data.id ? result.data : task))
        : [...current, result.data]
    )
    if (!tagResult.ok) setError(tagResult.error.message)
    else {
      setAttachmentTaskTags((current) => ({ ...current, [result.data.id]: tagResult.data }))
      if (!quadrantResult.ok) setError(quadrantResult.error.message)
      else setError(result.warning ?? '')
    }
    setDialog(null)
    if (dialog?.kind === 'attachment-task' && !dialog.task && pendingAttachmentFiles.length > 0) {
      const files = pendingAttachmentFiles
      setPendingAttachmentFiles([])
      setSelectedAttachmentTaskId(result.data.id)
      const imported = await api.files.addDroppedToTask({ taskId: result.data.id, files })
      if (!imported.ok) setError(imported.error.message)
      else
        setError(
          imported.data.failed.map((failure) => `${failure.path}：${failure.message}`).join('；')
        )
      await loadAttachmentDetails(result.data.id)
    }
    if (dialog?.kind === 'attachment-task' && !dialog.task && pendingAttachmentPaths.length > 0) {
      const paths = pendingAttachmentPaths
      setPendingAttachmentPaths([])
      setSelectedAttachmentTaskId(result.data.id)
      const imported = await api.files.addPathsToTask({ taskId: result.data.id, paths })
      if (!imported.ok) setError(imported.error.message)
      else
        setError(
          imported.data.failed.map((failure) => `${failure.path}：${failure.message}`).join('；')
        )
      await loadAttachmentDetails(result.data.id)
    }
  }

  async function saveSubtask(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (dialog?.kind !== 'subtask') return
    const form = new FormData(event.currentTarget)
    const title = String(form.get('title') ?? '').trim()
    const dueValue = String(form.get('dueAt') ?? '')
    const reminderValue = String(form.get('reminderAt') ?? '')
    if (!title || !dueValue) {
      setError('请填写子任务名称和截止日期、时间。')
      return
    }
    const input = {
      title,
      dueAt: new Date(dueValue).toISOString(),
      reminderAt: reminderEnabled && reminderValue ? new Date(reminderValue).toISOString() : null
    }
    const result = dialog.subtask
      ? await api.subtasks.update({ id: dialog.subtask.id, ...input })
      : await api.subtasks.create({ taskId: dialog.taskId, ...input })
    if (!result.ok) {
      setError(result.error.message)
      return
    }
    let saveError = ''
    const [tagResult, quadrantResult] = await Promise.all([
      api.tags.setForTarget({
        targetType: 'subtask',
        targetId: result.data.id,
        tagIds: selectedTagIds
      }),
      result.data.completedAt
        ? Promise.resolve({ ok: true as const, data: undefined })
        : api.quadrants.set({
            targetType: 'subtask',
            targetId: result.data.id,
            quadrant: dialogQuadrant || null
          })
    ])
    if (!quadrantResult.ok) saveError = quadrantResult.error.message
    if (!tagResult.ok) saveError = tagResult.error.message
    else setSubtaskTags((current) => ({ ...current, [result.data.id]: tagResult.data }))
    setSubtasks((current) =>
      dialog.subtask
        ? current.map((subtask) => (subtask.id === result.data.id ? result.data : subtask))
        : [...current, result.data]
    )
    const savedTags = await api.tags.listForTarget({
      targetType: 'subtask',
      targetId: result.data.id
    })
    if (savedTags.ok)
      setSubtaskTags((current) => ({ ...current, [result.data.id]: savedTags.data }))
    else saveError = savedTags.error.message
    setDialog(null)
    setError(saveError || result.warning || '')
  }

  async function openSubtaskDialog(taskId: string, subtask?: AttachmentSubtask): Promise<void> {
    setReminderEnabled(Boolean(subtask?.reminderAt))
    setSelectedTagIds([])
    setDialogQuadrant('')
    if (subtask) {
      const [allTags, taskTags, quadrantResult] = await Promise.all([
        api.tags.list(),
        api.tags.listForTarget({ targetType: 'subtask', targetId: subtask.id }),
        api.quadrants.list({
          ...(selectedGroupId ? { groupId: selectedGroupId } : {}),
          targetType: 'subtask'
        })
      ])
      if (allTags.ok) setAvailableTags(allTags.data)
      else setError(allTags.error.message)
      if (taskTags.ok) setSelectedTagIds(taskTags.data.map(({ id }) => id))
      else setError(taskTags.error.message)
      if (quadrantResult.ok)
        setDialogQuadrant(quadrantResult.data.find(({ id }) => id === subtask.id)?.quadrant ?? '')
      else setError(quadrantResult.error.message)
    } else {
      const allTags = await api.tags.list()
      if (allTags.ok) setAvailableTags(allTags.data)
      else setError(allTags.error.message)
    }
    setDialog({ kind: 'subtask', taskId, subtask })
  }

  async function toggleAttachmentTask(task: AttachmentTask): Promise<void> {
    const result = await api.attachmentTasks.setCompleted({
      id: task.id,
      completed: !task.completedAt
    })
    if (!result.ok) {
      setError(result.error.message)
      return
    }
    setAttachmentTasks((current) =>
      current.map((entry) => (entry.id === task.id ? result.data : entry))
    )
    setError(result.warning ?? '')
  }

  async function toggleSubtask(subtask: AttachmentSubtask): Promise<void> {
    const result = await api.subtasks.setCompleted({
      id: subtask.id,
      completed: !subtask.completedAt
    })
    if (!result.ok) {
      setError(result.error.message)
      return
    }
    setSubtasks((current) =>
      current.map((entry) => (entry.id === subtask.id ? result.data : entry))
    )
    setError(result.warning ?? '')
  }

  async function removeSubtask(subtask: AttachmentSubtask): Promise<void> {
    const result = await api.subtasks.delete({ id: subtask.id })
    if (!result.ok) {
      setError(result.error.message)
      return
    }
    setSubtasks((current) => current.filter((entry) => entry.id !== subtask.id))
    setDialog(null)
    setError(result.warning ?? '')
  }

  async function addTaskFiles(taskId: string): Promise<void> {
    const result = await api.files.chooseAndAddToTask({ taskId })
    if (!result.ok) {
      setError(result.error.message)
      return
    }
    if (result.data.canceled) return
    const failedMessage = result.data.failed.map((failure) => `${failure.path}：${failure.message}`)
    setError(failedMessage.join('；') || result.warning || '')
    await loadAttachmentDetails(taskId)
  }

  async function addDroppedTaskFiles(taskId: string, files: File[]): Promise<void> {
    if (files.length === 0) return
    const result = await api.files.addDroppedToTask({ taskId, files })
    if (!result.ok) {
      setError(result.error.message)
      return
    }
    const failedMessage = result.data.failed.map((failure) => `${failure.path}：${failure.message}`)
    setError(failedMessage.join('；') || result.warning || '')
    await loadAttachmentDetails(taskId)
  }

  async function openTaskFolder(taskId: string): Promise<void> {
    const result = await api.files.openTaskFolder({ taskId })
    if (!result.ok) setError(result.error.message)
  }

  async function openAttachmentFile(id: string): Promise<void> {
    const result = await api.files.open({ id })
    if (!result.ok) setError(result.error.message)
  }

  async function showAttachmentInFolder(id: string): Promise<void> {
    const result = await api.files.showInFolder({ id })
    if (!result.ok) setError(result.error.message)
  }

  async function removeAttachment(attachment: Attachment): Promise<void> {
    const result = await api.files.remove({ id: attachment.id })
    if (!result.ok) {
      setError(result.error.message)
      setDialog(null)
      return
    }
    setTaskAttachments((current) => current.filter((entry) => entry.id !== attachment.id))
    setImagePreviews((current) => {
      const next = { ...current }
      delete next[attachment.id]
      return next
    })
    setDialog(null)
    setError(result.warning ?? '')
  }

  async function saveTaskLink(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    if (dialog?.kind !== 'task-link') return
    const formData = new FormData(event.currentTarget)
    const title = String(formData.get('title') ?? '').trim()
    const url = String(formData.get('url') ?? '').trim()
    const note = String(formData.get('note') ?? '').trim()
    try {
      const parsedUrl = new URL(url)
      if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:')
        throw new Error('网址必须以 http:// 或 https:// 开头。')
    } catch (cause) {
      setTaskLinkFormError(
        cause instanceof Error && cause.message.includes('必须')
          ? cause.message
          : '请输入有效的网址。'
      )
      return
    }
    const result = dialog.link
      ? await api.taskLinks.update({ id: dialog.link.id, title, url, note })
      : await api.taskLinks.create({ taskId: dialog.taskId, title, url, note })
    if (!result.ok) {
      setTaskLinkFormError(result.error.message)
      return
    }
    setTaskLinkFormError('')
    setDialog(null)
    setError(result.warning ?? '')
    await loadAttachmentDetails(dialog.taskId)
  }

  async function removeTaskLink(link: TaskLink): Promise<void> {
    const result = await api.taskLinks.remove({ id: link.id })
    if (!result.ok) {
      setError(result.error.message)
      setDialog(null)
      return
    }
    setDialog(null)
    setError(result.warning ?? '')
    await loadAttachmentDetails(link.taskId)
  }

  async function openTaskLink(link: TaskLink): Promise<void> {
    const result = await api.taskLinks.open({ id: link.id })
    if (!result.ok) setError(result.error.message)
  }

  async function archiveAttachmentTask(task: AttachmentTask): Promise<void> {
    const result = await api.attachmentTasks.archive({ id: task.id })
    if (!result.ok) {
      setError(result.error.message)
      setDialog(null)
      return
    }
    setAttachmentTasks((current) => current.filter((entry) => entry.id !== task.id))
    setSelectedAttachmentTaskId(null)
    setDialog(null)
    setError(result.warning ?? '')
  }

  async function toggleItem(item: TemporaryItem): Promise<void> {
    const result = await api.temporaryItems.setCompleted({
      id: item.id,
      completed: !item.completedAt
    })
    if (!result.ok) {
      setError(result.error.message)
      return
    }
    setItems((current) => current.map((entry) => (entry.id === item.id ? result.data : entry)))
  }

  async function removeItem(item: TemporaryItem): Promise<void> {
    const result = await api.temporaryItems.delete({ id: item.id })
    if (!result.ok) {
      setError(result.error.message)
      return
    }
    setItems((current) => current.filter((entry) => entry.id !== item.id))
    setDialog(null)
  }

  async function removeGroup(group: Group): Promise<void> {
    const result = await api.groups.delete({ id: group.id })
    if (!result.ok) {
      setError(result.error.message)
      setDialog(null)
      return
    }
    setGroups((current) => current.filter((entry) => entry.id !== group.id))
    const fallbackGroupId = groups.find((entry) => entry.id !== group.id)?.id ?? null
    setSelectedGroupId((current) => (current === group.id ? fallbackGroupId : current))
    if (selectedGroupId === group.id)
      await api.settings.setLastSelectedGroup({ groupId: fallbackGroupId })
    setDialog(null)
  }

  async function restoreItem(item: TemporaryItem): Promise<void> {
    const result = await api.archives.restoreTemporary({ id: item.id })
    if (!result.ok) {
      setError(result.error.message)
      return
    }
    setArchives((current) => current.filter((entry) => entry.id !== item.id))
  }

  async function restoreAttachmentTask(task: AttachmentTask): Promise<void> {
    const result = await api.attachmentTasks.restore({ id: task.id })
    if (!result.ok) {
      setError(result.error.message)
      return
    }
    setError('')
    setAttachmentArchives((current) => current.filter((entry) => entry.id !== task.id))
    setError(result.warning ?? '')
  }

  async function setLaunchAtLogin(enabled: boolean): Promise<void> {
    const result = await api.settings.setLaunchAtLogin({ enabled })
    if (!result.ok) {
      setError(result.error.message)
      return
    }
    setSettings(result.data)
  }

  async function setTheme(theme: ThemePreference): Promise<void> {
    const result = await api.settings.setTheme({ theme })
    if (!result.ok) {
      setError(result.error.message)
      return
    }
    setSettings((current) => ({ ...current, theme: result.data.theme }))
    setError('')
  }

  const orderedMaterials = [
    ...taskAttachments.map((attachment) => ({
      kind: 'file' as const,
      createdAt: attachment.createdAt,
      attachment
    })),
    ...taskLinks.map((link) => ({ kind: 'link' as const, createdAt: link.createdAt, link }))
  ].sort((left, right) => left.createdAt.localeCompare(right.createdAt))

  return (
    <div className="app-shell">
      <aside className="sidebar" aria-label="主导航">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">
            T
          </span>
          <span>TaskHelper</span>
        </div>
        <div className="side-section-head">
          <span>分组</span>
          <button
            className="icon-button"
            aria-label="创建分组"
            onClick={() => setDialog({ kind: 'group' })}
          >
            ＋
          </button>
        </div>
        <nav className="group-nav" aria-label="任务分组">
          {groups.map((group, index) => (
            <div
              className="group-nav-item"
              key={group.id}
              onDragOver={(event) => {
                if (event.dataTransfer.types.includes('application/x-taskhelper-order'))
                  event.preventDefault()
              }}
              onDrop={(event) => {
                event.preventDefault()
                if (event.dataTransfer.getData('application/x-taskhelper-order') === 'group')
                  void saveGroupsOrder(
                    moveBefore(groups, event.dataTransfer.getData('text/plain'), group.id)
                  )
              }}
            >
              <button
                className={`nav-row ${view === 'list' && selectedGroupId === group.id ? 'selected' : ''}`}
                onClick={() => void selectGroup(group.id)}
              >
                <span className="group-dot" aria-hidden="true" />
                {group.name}
              </button>
              <button
                className="order-drag-handle"
                draggable
                aria-label={`拖动分组：${group.name}`}
                onDragStart={(event) => startReorderDrag(event, 'group', group.id)}
              >
                ⋮⋮
              </button>
              <span className="order-keyboard-actions">
                <button
                  className="order-button"
                  aria-label={`上移分组：${group.name}`}
                  disabled={index === 0}
                  onClick={() => void saveGroupsOrder(moveBy(groups, index, -1))}
                >
                  ↑
                </button>
                <button
                  className="order-button"
                  aria-label={`下移分组：${group.name}`}
                  disabled={index === groups.length - 1}
                  onClick={() => void saveGroupsOrder(moveBy(groups, index, 1))}
                >
                  ↓
                </button>
              </span>
              <button
                className="group-menu-trigger"
                aria-label={`更多分组选项：${group.name}`}
                aria-haspopup="menu"
                aria-expanded={groupMenuId === group.id}
                onClick={() =>
                  setGroupMenuId((current) => (current === group.id ? null : group.id))
                }
              >
                ···
              </button>
              {groupMenuId === group.id && (
                <div
                  className="group-actions-menu"
                  role="menu"
                  aria-label={`分组操作：${group.name}`}
                  ref={groupMenuRef}
                >
                  <button
                    role="menuitem"
                    onClick={() => {
                      setGroupMenuId(null)
                      setError('')
                      setDialog({ kind: 'group', group })
                    }}
                  >
                    重命名
                  </button>
                  <button
                    role="menuitem"
                    className="danger-text"
                    onClick={() => {
                      setGroupMenuId(null)
                      setDialog({ kind: 'delete-group', group })
                    }}
                  >
                    删除分组
                  </button>
                </div>
              )}
            </div>
          ))}
          {!loading && groups.length === 0 && (
            <p className="sidebar-hint">创建一个分组，开始整理任务。</p>
          )}
        </nav>
        <div className="global-nav" aria-label="其他页面">
          <button
            className={`nav-row ${view === 'quadrants' ? 'selected' : ''}`}
            aria-label="四象限"
            onClick={() => {
              setView('quadrants')
              setQuadrantMenu(null)
              setError('')
            }}
          >
            <span className="nav-glyph">▦</span>四象限
          </button>
          <button
            className={`nav-row ${view === 'calendar' ? 'selected' : ''}`}
            aria-label="日历"
            onClick={() => {
              setView('calendar')
              setError('')
            }}
          >
            <span className="nav-glyph">▦</span>日历
          </button>
          <button
            className={`nav-row ${view === 'countdowns' ? 'selected' : ''}`}
            aria-label="倒数日"
            onClick={() => {
              setView('countdowns')
              setError('')
              void loadCountdowns()
            }}
          >
            <span className="nav-glyph">◷</span>倒数日
          </button>
          <button
            className={`nav-row ${view === 'focus' ? 'selected' : ''}`}
            aria-label="专注"
            onClick={() => {
              setView('focus')
              setError('')
            }}
          >
            <span className="nav-glyph">◉</span>专注
          </button>
          <button
            className={`nav-row ${view === 'habits' ? 'selected' : ''}`}
            aria-label="习惯"
            onClick={() => {
              setView('habits')
              setError('')
            }}
          >
            <span className="nav-glyph">✓</span>习惯
          </button>
          <button
            className={`nav-row ${view === 'archive' ? 'selected' : ''}`}
            onClick={() => {
              setView('archive')
              setError('')
            }}
          >
            <span className="nav-glyph">▤</span>归档
          </button>
          <button
            className={`nav-row ${view === 'notifications' ? 'selected' : ''}`}
            aria-label={
              unreadNotificationCount > 0
                ? `通知，${unreadNotificationCount} 条未读`
                : '通知'
            }
            onClick={() => {
              setView('notifications')
              setError('')
            }}
          >
            <span className="nav-glyph">◉</span>
            <span>通知</span>
            {unreadNotificationCount > 0 && (
              <span className="notification-badge" aria-hidden="true">
                {unreadNotificationCount > 99 ? '99+' : unreadNotificationCount}
              </span>
            )}
          </button>
          <button
            className={`nav-row ${view === 'tags' ? 'selected' : ''}`}
            aria-label="标签"
            onClick={() => {
              setView('tags')
              setError('')
            }}
          >
            <span className="nav-glyph">◇</span>标签
          </button>
          <button
            className={`nav-row ${view === 'settings' ? 'selected' : ''}`}
            onClick={() => {
              setView('settings')
              setError('')
            }}
          >
            <span className="nav-glyph">⚙</span>设置
          </button>
        </div>
        <div className="sidebar-foot">仅保存在这台 Mac 上</div>
      </aside>

      <main
        ref={workspaceRef}
        id="workspace-content"
        className={`workspace ${view === 'list' && selectedGroup ? 'workspace-workbench' : ''}`}
        aria-label="工作区"
        tabIndex={0}
      >
        {error && (
          <div className="notice-error" role="alert">
            <span>{error}</span>
            <button aria-label="关闭提示" onClick={() => setError('')}>
              ×
            </button>
          </div>
        )}
        {loading && (
          <div className="loading-state" role="status">
            正在读取本机清单…
          </div>
        )}
        {!loading && view === 'list' && !selectedGroup && (
          <section className="welcome-state">
            <span className="welcome-mark" aria-hidden="true">
              ＋
            </span>
            <h1>创建第一个分组</h1>
            <p>分组可以整理不同场景中的临时事项。</p>
            <button className="primary-button" onClick={() => setDialog({ kind: 'group' })}>
              创建分组
            </button>
          </section>
        )}
        {!loading && view === 'countdowns' && (
          <section className="global-page countdowns-page">
            <header className="page-header">
              <div>
                <div className="eyebrow">重要日期</div>
                <h1>倒数日</h1>
              </div>
              <button className="primary-button" onClick={() => setDialog({ kind: 'countdown' })}>
                新建倒数日
              </button>
            </header>
            {countdowns.length === 0 ? (
              <div className="empty-list">
                <span className="empty-rule" />
                <p>还没有倒数日。添加一个重要日期开始记录。</p>
                <button className="text-button" onClick={() => setDialog({ kind: 'countdown' })}>
                  添加日期
                </button>
              </div>
            ) : (
              <div className="countdown-grid" aria-label="倒数日列表">
                {countdowns.map((countdown, index) => {
                  const state = getCountdownDateState(
                    countdown.targetDate,
                    countdown.yearly,
                    localDayKey(new Date(now))
                  )
                  return (
                    <article
                      className={`countdown-card countdown-${countdown.style}`}
                      key={countdown.id}
                      onDragOver={(event) => event.preventDefault()}
                      onDrop={(event) => {
                        event.preventDefault()
                        const draggedId = event.dataTransfer.getData('text/plain')
                        if (draggedId)
                          void saveCountdownOrder(moveBefore(countdowns, draggedId, countdown.id))
                      }}
                    >
                      <div className="countdown-card-top">
                        <div>
                          <h2>{countdown.title}</h2>
                          <p>{countdown.yearly ? '每年纪念' : '重要日期'}</p>
                        </div>
                        <div className="countdown-card-actions">
                          <button
                            className="order-drag-handle"
                            aria-label={`拖动倒数日：${countdown.title}`}
                            draggable
                            onDragStart={(event) => {
                              event.dataTransfer.effectAllowed = 'move'
                              event.dataTransfer.setData('text/plain', countdown.id)
                            }}
                          >
                            ⠿
                          </button>
                          <button
                            className="order-button"
                            aria-label={`编辑倒数日：${countdown.title}`}
                            onClick={() => setDialog({ kind: 'countdown', countdown })}
                          >
                            编辑
                          </button>
                          <button
                            className="order-button"
                            aria-label={`上移倒数日：${countdown.title}`}
                            disabled={index === 0}
                            onClick={() => void saveCountdownOrder(moveBy(countdowns, index, -1))}
                          >
                            ↑
                          </button>
                          <button
                            className="order-button"
                            aria-label={`下移倒数日：${countdown.title}`}
                            disabled={index === countdowns.length - 1}
                            onClick={() => void saveCountdownOrder(moveBy(countdowns, index, 1))}
                          >
                            ↓
                          </button>
                          <button
                            className="order-button countdown-delete"
                            aria-label={`删除倒数日：${countdown.title}`}
                            onClick={() => setDialog({ kind: 'delete-countdown', countdown })}
                          >
                            删除
                          </button>
                        </div>
                      </div>
                      <div
                        className="countdown-number"
                        aria-label={
                          state.kind === 'today'
                            ? '今天'
                            : `${state.kind === 'elapsed' ? '已过' : '还有'} ${state.days} 天`
                        }
                      >
                        {state.kind === 'today' ? '今天' : state.days}
                        {state.kind !== 'today' && <span>天</span>}
                      </div>
                      <p className="countdown-date-line">
                        {state.kind === 'elapsed'
                          ? `距 ${state.nextDate} 已过`
                          : `目标日期 ${state.nextDate}`}
                        {state.kind === 'elapsed' ? ` ${state.days} 天` : ''}
                      </p>
                      {countdown.note && <p className="countdown-note">{countdown.note}</p>}
                    </article>
                  )
                })}
              </div>
            )}
          </section>
        )}
        {!loading && view === 'focus' && <FocusPage api={api} />}
        {!loading && view === 'habits' && <HabitsPage api={api} />}
        {!loading && view === 'quadrants' && (
          <section className="global-page quadrants-page">
            <header className="page-header quadrants-header">
              <div>
                <div className="eyebrow">待处理任务</div>
                <h1>四象限</h1>
              </div>
              <div className="quadrant-filters" aria-label="四象限筛选">
                <label>
                  分组
                  <select
                    aria-label="按分组筛选"
                    value={quadrantGroupFilter}
                    onChange={(event) => setQuadrantGroupFilter(event.target.value)}
                  >
                    <option value="">所有分组</option>
                    {groups.map((group) => (
                      <option value={group.id} key={group.id}>
                        {group.name}
                      </option>
                    ))}
                  </select>
                </label>
                <label>
                  类型
                  <select
                    aria-label="按任务类型筛选"
                    value={quadrantTypeFilter}
                    onChange={(event) => setQuadrantTypeFilter(event.target.value)}
                  >
                    <option value="">全部类型</option>
                    <option value="temporaryItem">临时事项</option>
                    <option value="attachmentTask">附件任务</option>
                    <option value="subtask">子任务</option>
                  </select>
                </label>
                <label>
                  标签
                  <select
                    aria-label="按分类标签筛选"
                    value={quadrantTagFilter}
                    onChange={(event) => setQuadrantTagFilter(event.target.value)}
                  >
                    <option value="">全部标签</option>
                    {availableTags.map((tag) => (
                      <option value={tag.id} key={tag.id}>
                        {tag.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
            </header>
            <div className="quadrant-board">
              {quadrants.map((quadrant) => {
                const entries = quadrantEntries.filter((entry) => entry.quadrant === quadrant.value)
                return (
                  <section
                    className={`quadrant-panel quadrant-${quadrant.value}`}
                    key={quadrant.value}
                    aria-label={quadrant.label}
                  >
                    <header>
                      <h2>{quadrant.label}</h2>
                      <span>{entries.length} 项</span>
                    </header>
                    {entries.length === 0 ? (
                      <p className="quadrant-empty">暂无任务</p>
                    ) : (
                      <ul className="quadrant-list">
                        {entries.map((entry) => (
                          <li key={`${entry.targetType}-${entry.id}`}>
                            <button
                              className="quadrant-card"
                              aria-label={`${entry.title}，${entry.groupName}，${entry.targetType === 'temporaryItem' ? '临时事项' : entry.targetType === 'attachmentTask' ? '附件任务' : '子任务'}，截止 ${displayDate(entry.dueAt)}${entry.parentTaskTitle ? `，主任务 ${entry.parentTaskTitle}` : ''}`}
                              onClick={() => void openQuadrantEntry(entry)}
                              onContextMenu={(event) => {
                                event.preventDefault()
                                setQuadrantMenu({
                                  entry,
                                  left: Math.min(event.clientX, window.innerWidth - 244),
                                  top: Math.min(event.clientY, window.innerHeight - 260)
                                })
                              }}
                              onKeyDown={(event) => {
                                if (
                                  event.key === 'ContextMenu' ||
                                  (event.shiftKey && event.key === 'F10')
                                ) {
                                  event.preventDefault()
                                  const bounds = event.currentTarget.getBoundingClientRect()
                                  setQuadrantMenu({
                                    entry,
                                    left: Math.min(bounds.left, window.innerWidth - 244),
                                    top: Math.min(bounds.bottom, window.innerHeight - 260)
                                  })
                                }
                              }}
                            >
                              <span className="quadrant-card-title">{entry.title}</span>
                              {entry.parentTaskTitle && (
                                <span className="quadrant-card-parent">
                                  ↳ 主任务：{entry.parentTaskTitle}
                                </span>
                              )}
                              <span className="quadrant-card-meta">
                                {entry.groupName} ·{' '}
                                {entry.targetType === 'temporaryItem'
                                  ? '临时事项'
                                  : entry.targetType === 'attachmentTask'
                                    ? '附件任务'
                                    : '子任务'}{' '}
                                · 截止 {displayDate(entry.dueAt)}
                              </span>
                              {entry.tags.length > 0 && (
                                <span
                                  className="task-tag-list"
                                  aria-label={`${entry.title}的分类标签`}
                                >
                                  {entry.tags.map((tag) => (
                                    <span
                                      className="task-tag-chip"
                                      key={tag.id}
                                      style={{ '--tag-color': tag.color } as React.CSSProperties}
                                    >
                                      {tag.name}
                                    </span>
                                  ))}
                                </span>
                              )}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </section>
                )
              })}
            </div>
            {quadrantMenu && (
              <div
                className="quadrant-context-menu"
                role="menu"
                aria-label={`设置${quadrantMenu.entry.title}的四象限`}
                style={{ left: quadrantMenu.left, top: quadrantMenu.top }}
                ref={quadrantMenuRef}
                onMouseLeave={() => setQuadrantMenu(null)}
              >
                {quadrants.map((quadrant) => (
                  <button
                    role="menuitem"
                    key={quadrant.value}
                    aria-current={
                      quadrant.value === quadrantMenu.entry.quadrant ? 'true' : undefined
                    }
                    onClick={() => void setEntryQuadrant(quadrantMenu.entry, quadrant.value)}
                  >
                    {quadrant.label}
                    {quadrant.value === quadrantMenu.entry.quadrant && (
                      <span aria-hidden="true">✓</span>
                    )}
                  </button>
                ))}
                <button
                  role="menuitem"
                  className="quadrant-clear"
                  onClick={() => void setEntryQuadrant(quadrantMenu.entry, null)}
                >
                  清除象限分类
                </button>
              </div>
            )}
          </section>
        )}
        {!loading && view === 'calendar' && (
          <section className="global-page calendar-page">
            <header className="page-header calendar-header">
              <div>
                <div className="eyebrow">全部分组</div>
                <h1>{calendarTitle}</h1>
              </div>
              <div className="calendar-toolbar">
                <select
                  className="calendar-view-select"
                  aria-label="日历视图"
                  value={calendarMode}
                  onChange={(event) => {
                    setCalendarMode(event.target.value as CalendarMode)
                    setError('')
                  }}
                >
                  {calendarModes.map((mode) => (
                    <option value={mode.value} key={mode.value}>
                      {mode.label}
                    </option>
                  ))}
                </select>
                <div className="calendar-navigation" aria-label="日历导航">
                  <button
                    className="quiet-button"
                    aria-label={navigationLabels[calendarMode].previous}
                    onClick={() =>
                      setCalendarDate((date) => shiftCalendarDate(date, calendarMode, -1))
                    }
                  >
                    ‹
                  </button>
                  <button
                    className="quiet-button"
                    aria-label="今天"
                    onClick={() => setCalendarDate(new Date())}
                  >
                    今天
                  </button>
                  <button
                    className="quiet-button"
                    aria-label={navigationLabels[calendarMode].next}
                    onClick={() =>
                      setCalendarDate((date) => shiftCalendarDate(date, calendarMode, 1))
                    }
                  >
                    ›
                  </button>
                </div>
              </div>
            </header>
            {calendarMode === 'month' && (
              <>
                <div className="calendar-weekdays" aria-hidden="true">
                  {['周日', '周一', '周二', '周三', '周四', '周五', '周六'].map((weekday) => (
                    <span key={weekday}>{weekday}</span>
                  ))}
                </div>
                <div className="calendar-grid" role="grid" aria-label={`${monthTitle}月历`}>
                  {calendarDays.map((day) => {
                    const key = localDayKey(day)
                    const today = key === localDayKey(new Date())
                    return (
                      <div
                        className={`calendar-day ${day.getMonth() === calendarDate.getMonth() ? '' : 'is-adjacent'} ${today ? 'is-today' : ''}`}
                        role="gridcell"
                        key={key}
                      >
                        <span className="calendar-day-number">{day.getDate()}</span>
                        <div className="calendar-day-entries">
                          {(calendarEntriesByDay.get(key) ?? []).map((entry) =>
                            renderCalendarEntry(entry)
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </>
            )}
            {calendarMode === 'multi-week' && (
              <>
                <div className="calendar-weekdays" aria-hidden="true">
                  {['周日', '周一', '周二', '周三', '周四', '周五', '周六'].map((weekday) => (
                    <span key={weekday}>{weekday}</span>
                  ))}
                </div>
                <div
                  className="calendar-grid calendar-two-week-grid"
                  role="grid"
                  aria-label={`${calendarTitle}两周日历`}
                >
                  {calendarDays.map((day) => {
                    const key = localDayKey(day)
                    const today = key === localDayKey(new Date())
                    const dayLabel =
                      day.getMonth() === calendarDate.getMonth()
                        ? String(day.getDate())
                        : `${day.getMonth() + 1}/${day.getDate()}`
                    return (
                      <div
                        className={`calendar-day ${today ? 'is-today' : ''}`}
                        role="gridcell"
                        key={key}
                      >
                        <span className="calendar-day-number">{dayLabel}</span>
                        <div className="calendar-day-entries">
                          {(calendarEntriesByDay.get(key) ?? []).map((entry) =>
                            renderCalendarEntry(entry, true)
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              </>
            )}
            {(calendarMode === 'day' ||
              calendarMode === 'week' ||
              calendarMode === 'multi-day') && (
              <div className="calendar-time-scroll">
                <div
                  className="calendar-time-grid"
                  role="region"
                  aria-label={`${calendarTitle}日程`}
                  style={{ '--calendar-columns': calendarDays.length } as React.CSSProperties}
                >
                  {calendarDays.map((day) => {
                    const key = localDayKey(day)
                    const dayEntries = calendarEntriesByDay.get(key) ?? []
                    const today = key === localDayKey(new Date())
                    return (
                      <section
                        className={`calendar-time-day ${today ? 'is-today' : ''}`}
                        key={key}
                        aria-label={new Intl.DateTimeFormat('zh-CN', {
                          month: 'long',
                          day: 'numeric',
                          weekday: 'long'
                        }).format(day)}
                      >
                        <header className="calendar-time-day-header">
                          <span>
                            {new Intl.DateTimeFormat('zh-CN', { weekday: 'short' }).format(day)}
                          </span>
                          <strong>{day.getDate()}</strong>
                        </header>
                        {Array.from({ length: 24 }, (_, hour) => (
                          <div className="calendar-hour-slot" role="row" key={hour}>
                            <time>{String(hour).padStart(2, '0')}:00</time>
                            <div className="calendar-hour-entries">
                              {dayEntries
                                .filter((entry) => new Date(entry.dueAt).getHours() === hour)
                                .map((entry) => renderCalendarEntry(entry, true))}
                            </div>
                          </div>
                        ))}
                      </section>
                    )
                  })}
                </div>
              </div>
            )}
            {calendarMode === 'year' && (
              <div
                className="calendar-year-grid"
                aria-label={`${calendarDate.getFullYear()}年全年概览`}
              >
                {Array.from({ length: 12 }, (_, month) => {
                  const first = new Date(calendarDate.getFullYear(), month, 1)
                  const days = Array.from(
                    { length: new Date(calendarDate.getFullYear(), month + 1, 0).getDate() },
                    (_, index) => new Date(calendarDate.getFullYear(), month, index + 1)
                  )
                  return (
                    <section
                      className="calendar-year-month"
                      key={month}
                      aria-label={`${month + 1}月`}
                    >
                      <h2>{month + 1}月</h2>
                      <div className="calendar-year-days">
                        {Array.from({ length: first.getDay() }, (_, index) => (
                          <span
                            className="calendar-year-day-placeholder"
                            aria-hidden="true"
                            key={`blank-${index}`}
                          />
                        ))}
                        {days.map((day) => {
                          const entries = calendarEntriesByDay.get(localDayKey(day)) ?? []
                          return (
                            <button
                              className={`calendar-year-day ${entries.length > 0 && entries.every((entry) => entry.completedAt) ? 'is-complete' : ''}`}
                              aria-label={`${new Intl.DateTimeFormat('zh-CN', { year: 'numeric', month: 'long', day: 'numeric' }).format(day)}，${entries.length}项任务`}
                              title={
                                entries
                                  .map(({ groupName, title }) => `${groupName}：${title}`)
                                  .join('；') || undefined
                              }
                              key={localDayKey(day)}
                              onClick={() => {
                                setCalendarDate(day)
                                setCalendarMode('day')
                              }}
                            >
                              <span>{day.getDate()}</span>
                              {entries.length > 0 && <small>{entries.length}</small>}
                            </button>
                          )
                        })}
                      </div>
                    </section>
                  )
                })}
              </div>
            )}
            {calendarMode === 'agenda' && (
              <div className="calendar-agenda" aria-label={`${monthTitle}日程列表`}>
                {calendarDays
                  .filter((day) => (calendarEntriesByDay.get(localDayKey(day)) ?? []).length > 0)
                  .map((day) => {
                    const key = localDayKey(day)
                    return (
                      <section className="calendar-agenda-day" key={key}>
                        <h2>
                          {new Intl.DateTimeFormat('zh-CN', {
                            month: 'long',
                            day: 'numeric',
                            weekday: 'long'
                          }).format(day)}
                        </h2>
                        <div>
                          {(calendarEntriesByDay.get(key) ?? []).map((entry) =>
                            renderCalendarEntry(entry, true)
                          )}
                        </div>
                      </section>
                    )
                  })}
                {!calendarEntries.some((entry) => {
                  const date = new Date(entry.dueAt)
                  return date >= calendarRangeStart && date < calendarRangeEnd
                }) && <p className="calendar-empty">本月没有到期任务。</p>}
              </div>
            )}
          </section>
        )}
        {!loading && view === 'list' && selectedGroup && !selectedAttachmentTask && (
          <>
            <header className="page-header">
              <div>
                <div className="eyebrow">分组工作台</div>
                <h1>{selectedGroup.name}</h1>
              </div>
              <div className="header-actions">
                <button
                  className="quiet-button"
                  onClick={() => setDialog({ kind: 'group', group: selectedGroup })}
                >
                  重命名
                </button>
                <button
                  className="quiet-button danger-text"
                  onClick={() => setDialog({ kind: 'delete-group', group: selectedGroup })}
                >
                  删除分组
                </button>
                <button
                  className="quiet-button"
                  onClick={() => {
                    setError('')
                    void openItemDialog()
                  }}
                >
                  ＋ 添加事项
                </button>
                <button className="primary-button" onClick={() => void beginAttachmentTask()}>
                  ＋ 新建附件任务
                </button>
              </div>
            </header>
            <div className="workbench-grid">
              <section
                className={`workbench-column temporary-drop-zone ${fileDropActive ? 'is-drop-active' : ''}`}
                aria-label="临时清单"
                tabIndex={0}
                onKeyDown={(event) => void handleFilePasteShortcut(event)}
                onDragOver={(event) => {
                  if (event.dataTransfer.types.includes('Files')) {
                    event.preventDefault()
                    setFileDropActive(true)
                  }
                }}
                onDragLeave={(event) => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node | null))
                    setFileDropActive(false)
                }}
                onDrop={(event) => {
                  event.preventDefault()
                  setFileDropActive(false)
                  const files = Array.from(event.dataTransfer.files)
                  if (files.length > 0)
                    void beginAttachmentTask({
                      initialTitle: attachmentTaskTitle(files[0].name),
                      files
                    })
                }}
                onPaste={(event) => {
                  const files = Array.from(event.clipboardData.files)
                  if (files.length === 0) return
                  event.preventDefault()
                  void beginAttachmentTask({
                    initialTitle: attachmentTaskTitle(files[0].name),
                    files
                  })
                }}
              >
                <div className="list-heading">
                  <h2>事项</h2>
                  <span>{items.length} 项</span>
                </div>
                <p className="file-drop-hint" aria-live="polite">
                  {fileDropActive ? '松开鼠标以创建附件任务' : '拖放或粘贴资料以新建附件任务'}
                </p>
                {orderedItems.length === 0 ? (
                  <div className="empty-list">
                    <span className="empty-rule" />
                    <p>这里还没有事项。</p>
                    <button
                      className="text-button"
                      onClick={() => {
                        void openItemDialog()
                      }}
                    >
                      添加第一项
                    </button>
                  </div>
                ) : (
                  <ul className="item-list">
                    {orderedItems.map((item, index) => (
                      <li
                        id={`item-${item.id}`}
                        className={`item-row ${item.completedAt ? 'is-complete' : ''} ${isOverdue(item.dueAt, item.completedAt) ? 'is-overdue' : ''}`}
                        key={item.id}
                        onDragOver={(event) => {
                          if (event.dataTransfer.types.includes('application/x-taskhelper-order'))
                            event.preventDefault()
                        }}
                        onDrop={(event) => {
                          if (
                            event.dataTransfer.getData('application/x-taskhelper-order') !== 'item'
                          )
                            return
                          event.preventDefault()
                          const sourceItem = orderedItems.find(
                            ({ id }) => id === event.dataTransfer.getData('text/plain')
                          )
                          if (
                            !sourceItem ||
                            Boolean(sourceItem.completedAt) !== Boolean(item.completedAt)
                          )
                            return
                          void saveItemsOrder(
                            moveBefore(
                              orderedItems,
                              event.dataTransfer.getData('text/plain'),
                              item.id
                            )
                          )
                        }}
                      >
                        <button
                          className={`check-button ${item.completedAt ? 'checked' : ''} ${isOverdue(item.dueAt, item.completedAt) ? 'overdue-check-offset' : ''}`}
                          aria-label={item.completedAt ? `恢复${item.title}` : `完成${item.title}`}
                          onClick={() => void toggleItem(item)}
                        >
                          {item.completedAt ? '✓' : ''}
                        </button>
                        <div className="item-copy">
                          <div className="item-title">{item.title}</div>
                          <div className="item-meta">
                            {item.completedAt
                              ? `完成于 ${displayDate(item.completedAt)}`
                              : item.reminderAt
                                ? `提醒于 ${displayDate(item.reminderAt)}`
                                : '未设置提醒'}
                          </div>
                          <div className="task-tag-list" aria-label={`${item.title}的标签`}>
                            {(temporaryItemTags[item.id] ?? []).map((tag) => (
                              <span
                                className="task-tag-chip"
                                key={tag.id}
                                style={{ '--tag-color': tag.color } as React.CSSProperties}
                              >
                                {tag.name}
                              </span>
                            ))}
                          </div>
                        </div>
                        <div className="item-date">
                          <span>{isOverdue(item.dueAt, item.completedAt) ? '已逾期' : '截止'}</span>
                          {displayDate(item.dueAt)}
                        </div>
                        <div className="item-actions">
                          <button
                            className="order-drag-handle"
                            draggable
                            aria-label={`拖动事项：${item.title}`}
                            onDragStart={(event) => startReorderDrag(event, 'item', item.id)}
                          >
                            ⋮⋮
                          </button>
                          <button
                            className="order-button"
                            aria-label={`上移事项：${item.title}`}
                            disabled={
                              index === 0 ||
                              Boolean(item.completedAt) !==
                                Boolean(orderedItems[index - 1]?.completedAt)
                            }
                            onClick={() => void saveItemsOrder(moveBy(orderedItems, index, -1))}
                          >
                            ↑
                          </button>
                          <button
                            className="order-button"
                            aria-label={`下移事项：${item.title}`}
                            disabled={
                              index === orderedItems.length - 1 ||
                              Boolean(item.completedAt) !==
                                Boolean(orderedItems[index + 1]?.completedAt)
                            }
                            onClick={() => void saveItemsOrder(moveBy(orderedItems, index, 1))}
                          >
                            ↓
                          </button>
                          <button
                            className="icon-button"
                            aria-label={`编辑${item.title}`}
                            onClick={() => {
                              void openItemDialog(item)
                            }}
                          >
                            编辑
                          </button>
                          <button
                            className="icon-button danger-text"
                            aria-label={`删除${item.title}`}
                            onClick={() => setDialog({ kind: 'delete-item', item })}
                          >
                            删除
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
              <section className="workbench-column" aria-label="附件任务">
                <div className="list-heading">
                  <h2>附件任务</h2>
                  <span>{attachmentTasks.length} 项</span>
                </div>
                {attachmentTasks.length === 0 ? (
                  <div className="empty-list">
                    <span className="empty-rule" />
                    <p>此分组还没有附件任务。</p>
                    <button className="text-button" onClick={() => void beginAttachmentTask()}>
                      新建附件任务
                    </button>
                  </div>
                ) : (
                  <ul className="attachment-task-list">
                    {orderedAttachmentTasks.map((task, index) => (
                      <li
                        className={`attachment-task-row ${task.completedAt ? 'is-complete' : ''} ${isOverdue(task.dueAt, task.completedAt) ? 'is-overdue' : ''}`}
                        key={task.id}
                        onDragOver={(event) => {
                          if (event.dataTransfer.types.includes('application/x-taskhelper-order'))
                            event.preventDefault()
                        }}
                        onDrop={(event) => {
                          if (
                            event.dataTransfer.getData('application/x-taskhelper-order') !==
                            'attachment-task'
                          )
                            return
                          event.preventDefault()
                          const sourceTask = orderedAttachmentTasks.find(
                            ({ id }) => id === event.dataTransfer.getData('text/plain')
                          )
                          if (
                            !sourceTask ||
                            Boolean(sourceTask.completedAt) !== Boolean(task.completedAt)
                          )
                            return
                          void saveAttachmentTasksOrder(
                            moveBefore(
                              orderedAttachmentTasks,
                              event.dataTransfer.getData('text/plain'),
                              task.id
                            )
                          )
                        }}
                      >
                        <button
                          className={`check-button ${task.completedAt ? 'checked' : ''} ${isOverdue(task.dueAt, task.completedAt) ? 'overdue-check-offset' : ''}`}
                          aria-label={task.completedAt ? `恢复${task.title}` : `完成${task.title}`}
                          onClick={() => void toggleAttachmentTask(task)}
                        >
                          {task.completedAt ? '✓' : ''}
                        </button>
                        <div className="item-copy">
                          <button
                            className={`attachment-task-link item-title ${task.completedAt ? 'completed-title' : ''}`}
                            aria-label={`打开附件任务：${task.title}`}
                            onClick={() => setSelectedAttachmentTaskId(task.id)}
                          >
                            {task.title}
                          </button>
                          <div className="item-meta">{task.introduction || '暂无介绍'}</div>
                          <div className="task-tag-list" aria-label={`${task.title}的标签`}>
                            {(attachmentTaskTags[task.id] ?? []).map((tag) => (
                              <span
                                className="task-tag-chip"
                                key={tag.id}
                                style={{ '--tag-color': tag.color } as React.CSSProperties}
                              >
                                {tag.name}
                              </span>
                            ))}
                          </div>
                        </div>
                        <div className="item-date">
                          <span>{isOverdue(task.dueAt, task.completedAt) ? '已逾期' : '截止'}</span>
                          {displayDate(task.dueAt)}
                        </div>
                        <div className="item-actions">
                          <button
                            className="order-drag-handle"
                            draggable
                            aria-label={`拖动附件任务：${task.title}`}
                            onDragStart={(event) =>
                              startReorderDrag(event, 'attachment-task', task.id)
                            }
                          >
                            ⋮⋮
                          </button>
                          <button
                            className="order-button"
                            aria-label={`上移附件任务：${task.title}`}
                            disabled={
                              index === 0 ||
                              Boolean(task.completedAt) !==
                                Boolean(orderedAttachmentTasks[index - 1]?.completedAt)
                            }
                            onClick={() =>
                              void saveAttachmentTasksOrder(
                                moveBy(orderedAttachmentTasks, index, -1)
                              )
                            }
                          >
                            ↑
                          </button>
                          <button
                            className="order-button"
                            aria-label={`下移附件任务：${task.title}`}
                            disabled={
                              index === orderedAttachmentTasks.length - 1 ||
                              Boolean(task.completedAt) !==
                                Boolean(orderedAttachmentTasks[index + 1]?.completedAt)
                            }
                            onClick={() =>
                              void saveAttachmentTasksOrder(
                                moveBy(orderedAttachmentTasks, index, 1)
                              )
                            }
                          >
                            ↓
                          </button>
                          {task.completedAt && unfinishedSubtaskCounts[task.id] !== undefined && (
                            <button
                              className="quiet-button"
                              aria-label={
                                unfinishedSubtaskCounts[task.id] === 0
                                  ? `归档任务：${task.title}`
                                  : `归档任务：${task.title}（还有 ${unfinishedSubtaskCounts[task.id]} 项子任务未完成）`
                              }
                              disabled={unfinishedSubtaskCounts[task.id] > 0}
                              onClick={() => setDialog({ kind: 'archive-attachment-task', task })}
                            >
                              {unfinishedSubtaskCounts[task.id] === 0
                                ? '归档'
                                : `还有 ${unfinishedSubtaskCounts[task.id]} 项子任务未完成`}
                            </button>
                          )}
                        </div>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          </>
        )}
        {!loading && view === 'list' && selectedAttachmentTask && (
          <section className="attachment-detail">
            <header className="page-header">
              <div>
                <button className="back-link" onClick={() => setSelectedAttachmentTaskId(null)}>
                  ‹ 返回 {selectedGroup?.name ?? '分组工作台'}
                </button>
                <h1>{selectedAttachmentTask.title}</h1>
                <div className="item-meta detail-deadline">
                  截止 {displayDate(selectedAttachmentTask.dueAt)}
                  {selectedAttachmentTask.reminderAt &&
                    ` · 提醒于 ${displayDate(selectedAttachmentTask.reminderAt)}`}
                </div>
                <div className="task-tag-list detail-tags" aria-label="附件任务标签">
                  {(attachmentTaskTags[selectedAttachmentTask.id] ?? []).map((tag) => (
                    <span
                      className="task-tag-chip"
                      key={tag.id}
                      style={{ '--tag-color': tag.color } as React.CSSProperties}
                    >
                      {tag.name}
                    </span>
                  ))}
                </div>
              </div>
              <div className="header-actions">
                <button
                  className="quiet-button"
                  onClick={() => void editAttachmentTask(selectedAttachmentTask)}
                >
                  编辑任务
                </button>
                <button
                  className="quiet-button"
                  onClick={() => void openTaskFolder(selectedAttachmentTask.id)}
                >
                  打开任务文件夹
                </button>
                <button
                  className={`check-button ${selectedAttachmentTask.completedAt ? 'checked' : ''}`}
                  aria-label={
                    selectedAttachmentTask.completedAt
                      ? `恢复${selectedAttachmentTask.title}`
                      : `完成${selectedAttachmentTask.title}`
                  }
                  onClick={() => void toggleAttachmentTask(selectedAttachmentTask)}
                >
                  {selectedAttachmentTask.completedAt ? '✓' : ''}
                </button>
              </div>
            </header>
            <section className="detail-section task-description" aria-label="任务介绍和内容">
              <h2>任务说明</h2>
              <p>{selectedAttachmentTask.introduction || '暂无介绍。'}</p>
              <div className="task-content">
                {selectedAttachmentTask.content || '暂无任务内容。'}
              </div>
            </section>
            <section className="detail-section" aria-label="子任务">
              <div className="detail-section-heading">
                <div>
                  <h2>子任务</h2>
                  <span>
                    {subtasks.filter((subtask) => subtask.completedAt).length} / {subtasks.length}{' '}
                    已完成
                  </span>
                </div>
                <button
                  className="quiet-button"
                  onClick={() => {
                    void openSubtaskDialog(selectedAttachmentTask.id)
                  }}
                >
                  ＋ 添加子任务
                </button>
              </div>
              {subtasks.length === 0 ? (
                <p className="detail-empty">还没有子任务。</p>
              ) : (
                <ul className="subtask-list">
                  {subtasks.map((subtask) => (
                    <li
                      className={`subtask-row ${subtask.completedAt ? 'is-complete' : ''} ${isOverdue(subtask.dueAt, subtask.completedAt) ? 'is-overdue' : ''}`}
                      id={`subtask-${subtask.id}`}
                      key={subtask.id}
                    >
                      <button
                        className={`check-button ${subtask.completedAt ? 'checked' : ''} ${isOverdue(subtask.dueAt, subtask.completedAt) ? 'overdue-check-offset' : ''}`}
                        aria-label={
                          subtask.completedAt ? `恢复${subtask.title}` : `完成${subtask.title}`
                        }
                        onClick={() => void toggleSubtask(subtask)}
                      >
                        {subtask.completedAt ? '✓' : ''}
                      </button>
                      <div className="item-copy">
                        <div
                          className={`item-title ${subtask.completedAt ? 'completed-title' : ''}`}
                        >
                          {subtask.title}
                        </div>
                        <div className="item-meta">
                          {subtask.completedAt
                            ? `完成于 ${displayDate(subtask.completedAt)}`
                            : isOverdue(subtask.dueAt, subtask.completedAt)
                              ? `已逾期 · 截止 ${displayDate(subtask.dueAt)}`
                              : `截止 ${displayDate(subtask.dueAt)}`}
                          {subtask.reminderAt && ` · 提醒于 ${displayDate(subtask.reminderAt)}`}
                        </div>
                        <div className="task-tag-list" aria-label={`${subtask.title}的标签`}>
                          {(subtaskTags[subtask.id] ?? []).map((tag) => (
                            <span
                              className="task-tag-chip"
                              key={tag.id}
                              style={{ '--tag-color': tag.color } as React.CSSProperties}
                            >
                              {tag.name}
                            </span>
                          ))}
                        </div>
                      </div>
                      <button
                        className="icon-button"
                        aria-label={`编辑${subtask.title}`}
                        onClick={() => {
                          void openSubtaskDialog(selectedAttachmentTask.id, subtask)
                        }}
                      >
                        编辑
                      </button>
                      <button
                        className="icon-button danger-text"
                        aria-label={`删除${subtask.title}`}
                        onClick={() => setDialog({ kind: 'delete-subtask', subtask })}
                      >
                        删除
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            <section
              className={`detail-section file-drop-zone ${fileDropActive ? 'is-drop-active' : ''}`}
              aria-label="资料"
              tabIndex={0}
              onKeyDown={(event) => void handleFilePasteShortcut(event, selectedAttachmentTask.id)}
              onDragOver={(event) => {
                if (event.dataTransfer.types.includes('Files')) {
                  event.preventDefault()
                  setFileDropActive(true)
                }
              }}
              onDragLeave={(event) => {
                if (!event.currentTarget.contains(event.relatedTarget as Node | null))
                  setFileDropActive(false)
              }}
              onDrop={(event) => {
                event.preventDefault()
                setFileDropActive(false)
                void addDroppedTaskFiles(
                  selectedAttachmentTask.id,
                  Array.from(event.dataTransfer.files)
                )
              }}
              onPaste={(event) => {
                const files = Array.from(event.clipboardData.files)
                if (files.length === 0) return
                event.preventDefault()
                void addDroppedTaskFiles(selectedAttachmentTask.id, files)
              }}
            >
              <div className="detail-section-heading">
                <div>
                  <h2>资料</h2>
                  <span>{orderedMaterials.length} 个资料</span>
                </div>
                <div className="materials-add-menu">
                  <button
                    className="quiet-button"
                    aria-haspopup="menu"
                    aria-expanded={materialsMenuOpen}
                    aria-label="添加资料"
                    onClick={() => setMaterialsMenuOpen((open) => !open)}
                  >
                    ＋ 添加资料
                  </button>
                  {materialsMenuOpen && (
                    <div className="materials-menu" role="menu" aria-label="添加资料选项">
                      <button
                        role="menuitem"
                        onClick={() => {
                          setMaterialsMenuOpen(false)
                          void addTaskFiles(selectedAttachmentTask.id)
                        }}
                      >
                        添加文件
                      </button>
                      <button
                        role="menuitem"
                        onClick={() => {
                          setMaterialsMenuOpen(false)
                          setTaskLinkFormError('')
                          setDialog({ kind: 'task-link', taskId: selectedAttachmentTask.id })
                        }}
                      >
                        添加网络链接
                      </button>
                    </div>
                  )}
                </div>
              </div>
              <p className="file-drop-hint" aria-live="polite">
                {fileDropActive ? '松开鼠标以添加资料' : '可将文件拖放到此处，或复制后粘贴'}
              </p>
              {orderedMaterials.length === 0 ? (
                <p className="detail-empty">暂无资料</p>
              ) : (
                <ul className="attachment-file-list">
                  {orderedMaterials.map((material) =>
                    material.kind === 'file' ? (
                      <li className="attachment-file-row" key={`file:${material.attachment.id}`}>
                        {material.attachment.mediaType === 'image' &&
                          imagePreviews[material.attachment.id] && (
                            <img
                              src={imagePreviews[material.attachment.id]}
                              alt={material.attachment.fileName}
                            />
                          )}
                        <button
                          className="attachment-file-link"
                          onClick={() => void openAttachmentFile(material.attachment.id)}
                        >
                          {material.attachment.fileName}
                        </button>
                        <div className="attachment-file-actions">
                          <button
                            className="quiet-button"
                            aria-label={`显示资料所在文件夹：${material.attachment.fileName}`}
                            onClick={() => void showAttachmentInFolder(material.attachment.id)}
                          >
                            显示所在文件夹
                          </button>
                          <button
                            className="quiet-button danger-text"
                            aria-label={`删除资料：${material.attachment.fileName}`}
                            onClick={() =>
                              setDialog({
                                kind: 'delete-attachment',
                                attachment: material.attachment
                              })
                            }
                          >
                            删除
                          </button>
                        </div>
                      </li>
                    ) : (
                      <li
                        className="attachment-file-row task-link-row"
                        key={`link:${material.link.id}`}
                      >
                        <div className="task-link-content">
                          <strong>{material.link.title}</strong>
                          <button
                            className="task-link-url"
                            title={material.link.url}
                            aria-label={`打开网址：${material.link.title}`}
                            onClick={() => void openTaskLink(material.link)}
                          >
                            {material.link.url}
                          </button>
                          {material.link.note && (
                            <span className="task-link-note">{material.link.note}</span>
                          )}
                        </div>
                        <div className="attachment-file-actions">
                          <button
                            className="quiet-button"
                            aria-label={`打开链接：${material.link.title}`}
                            onClick={() => void openTaskLink(material.link)}
                          >
                            打开链接
                          </button>
                          <button
                            className="quiet-button"
                            aria-label={`编辑链接：${material.link.title}`}
                            onClick={() => {
                              setTaskLinkFormError('')
                              setDialog({
                                kind: 'task-link',
                                taskId: material.link.taskId,
                                link: material.link
                              })
                            }}
                          >
                            编辑
                          </button>
                          <button
                            className="quiet-button danger-text"
                            aria-label={`删除链接：${material.link.title}`}
                            onClick={() =>
                              setDialog({ kind: 'delete-task-link', link: material.link })
                            }
                          >
                            删除
                          </button>
                        </div>
                      </li>
                    )
                  )}
                </ul>
              )}
            </section>
            {selectedAttachmentTask.completedAt &&
              subtasks.every((subtask) => subtask.completedAt) && (
                <div className="detail-footer">
                  <button
                    className="quiet-button"
                    onClick={() =>
                      setDialog({ kind: 'archive-attachment-task', task: selectedAttachmentTask })
                    }
                  >
                    归档任务
                  </button>
                </div>
              )}
          </section>
        )}
        {!loading && view === 'archive' && (
          <section className="global-page">
            <header className="page-header archive-header">
              <div>
                <div className="eyebrow">已完成</div>
                <h1>归档</h1>
              </div>
              <label className="archive-filter">
                按分组筛选
                <select
                  aria-label="按分组筛选"
                  value={archiveGroupId}
                  onChange={(event) => setArchiveGroupId(event.target.value)}
                >
                  <option value="">所有分组</option>
                  {groups.map((group) => (
                    <option key={group.id} value={group.id}>
                      {group.name}
                    </option>
                  ))}
                </select>
              </label>
            </header>
            <div className="archive-kind-switch" role="group" aria-label="归档类型">
              <button
                className={`quiet-button ${archiveKind === 'temporary' ? 'selected' : ''}`}
                aria-pressed={archiveKind === 'temporary'}
                onClick={() => setArchiveKind('temporary')}
              >
                临时清单
              </button>
              <button
                className={`quiet-button ${archiveKind === 'attachment' ? 'selected' : ''}`}
                aria-pressed={archiveKind === 'attachment'}
                onClick={() => setArchiveKind('attachment')}
              >
                附件任务
              </button>
            </div>
            {archiveKind === 'temporary' ? (
              archives.length === 0 ? (
                <div className="empty-list">
                  <span className="empty-rule" />
                  <p>还没有已完成的事项。</p>
                </div>
              ) : (
                <ul className="item-list">
                  {archives.map((item) => (
                    <li className="item-row is-complete" key={item.id}>
                      <span className="check-button checked" aria-hidden="true">
                        ✓
                      </span>
                      <div className="item-copy">
                        <div className="item-title">{item.title}</div>
                        <div className="item-meta">
                          {groups.find((group) => group.id === item.groupId)?.name ?? '已删除分组'}{' '}
                          · 完成于 {displayDate(item.completedAt!)}
                        </div>
                      </div>
                      <button className="quiet-button" onClick={() => void restoreItem(item)}>
                        恢复
                      </button>
                    </li>
                  ))}
                </ul>
              )
            ) : attachmentArchives.length === 0 ? (
              <div className="empty-list">
                <span className="empty-rule" />
                <p>还没有已归档的附件任务。</p>
              </div>
            ) : (
              <ul className="item-list">
                {attachmentArchives.map((task) => (
                  <li className="item-row is-complete" id={`archive-task-${task.id}`} key={task.id}>
                    <span className="check-button checked" aria-hidden="true">
                      ✓
                    </span>
                    <div className="item-copy">
                      <div className="item-title">{task.title}</div>
                      <div className="item-meta">
                        {groups.find((group) => group.id === task.groupId)?.name ?? '已删除分组'} ·
                        归档于 {displayDate(task.archivedAt!)}
                      </div>
                    </div>
                    <button
                      className="quiet-button"
                      aria-label="恢复任务"
                      onClick={() => void restoreAttachmentTask(task)}
                    >
                      恢复
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
        {!loading && view === 'notifications' && (
          <section className="global-page">
            <header className="page-header">
              <div>
                <div className="eyebrow">提醒记录</div>
                <h1>通知</h1>
              </div>
            </header>
            {notifications.length === 0 ? (
              <div className="empty-list">
                <span className="empty-rule" />
                <p>目前没有待处理的提醒。</p>
              </div>
            ) : (
              <ul className="item-list">
                {notifications.map((notice) => (
                  <li className={`item-row notice-row ${notice.isRead ? '' : 'is-unread'}`} key={notice.id}>
                    <span className={`notice-dot ${notice.isRead ? '' : 'is-unread'}`} />
                    <button
                      className="notice-link"
                      aria-label={`打开提醒：${notice.itemTitle}`}
                      onClick={() => void openReminderNotification(notice)}
                    >
                      {!notice.isRead && <span className="notice-unread-label">未读</span>}
                      <span className="item-title">{notice.itemTitle}</span>
                      <span className="item-meta">
                        {notice.groupName} · 提醒于 {displayDate(notice.triggeredAt)}
                      </span>
                    </button>
                    <button
                      className="quiet-button notice-dismiss"
                      aria-label={`清除通知：${notice.itemTitle}`}
                      onClick={() => void dismissReminderNotification(notice)}
                    >
                      清除
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        )}
        {!loading && view === 'tags' && (
          <section className="global-page tag-library-page">
            <header className="page-header">
              <div>
                <div className="eyebrow">全局分类</div>
                <h1>标签</h1>
              </div>
            </header>
            <p className="tag-library-description">
              创建后可在临时事项、附件任务和子任务中选择；附件任务原有的标签管理方式仍可继续使用。
            </p>
            <form
              className="tag-create-row tag-library-create"
              aria-label="创建标签"
              onSubmit={(event) => {
                event.preventDefault()
                void createTag()
              }}
            >
              <input
                aria-label="新标签名称"
                maxLength={40}
                placeholder="输入标签名称"
                required
                value={newTagName}
                onChange={(event) => setNewTagName(event.target.value)}
              />
              <select
                aria-label="新标签颜色"
                value={newTagColor}
                onChange={(event) => setNewTagColor(event.target.value)}
              >
                {tagColorOptions.map((option) => (
                  <option key={option.color} value={option.color}>
                    {option.name}
                  </option>
                ))}
              </select>
              <button type="submit" className="primary-button">
                创建标签
              </button>
            </form>
            <section className="tag-library-list" aria-label="已有标签">
              <h2>
                已有标签 <span>{availableTags.length} 个</span>
              </h2>
              {availableTags.length === 0 ? (
                <div className="empty-list">
                  <span className="empty-rule" />
                  <p>还没有标签。创建后即可在临时事项和附件任务中使用。</p>
                </div>
              ) : (
                availableTags.map((tag) => (
                  <div className="tag-library-row" key={tag.id}>
                    {editingTag?.id === tag.id ? (
                      <>
                        <input
                          aria-label={`标签名称 ${tag.name}`}
                          maxLength={40}
                          value={editingTagName}
                          onChange={(event) => setEditingTagName(event.target.value)}
                        />
                        <button
                          type="button"
                          className="quiet-button"
                          onClick={() => void saveTagName()}
                        >
                          保存名称
                        </button>
                        <button
                          type="button"
                          className="quiet-button"
                          onClick={() => setEditingTag(null)}
                        >
                          取消
                        </button>
                      </>
                    ) : (
                      <>
                        <span
                          className="task-tag-chip"
                          style={{ '--tag-color': tag.color } as React.CSSProperties}
                        >
                          {tag.name}
                        </span>
                        <div className="tag-library-actions">
                          <button
                            type="button"
                            className="quiet-button"
                            aria-label={`改名标签：${tag.name}`}
                            onClick={() => {
                              setEditingTag(tag)
                              setEditingTagName(tag.name)
                            }}
                          >
                            改名
                          </button>
                          <button
                            type="button"
                            className="quiet-button danger-text"
                            aria-label={`删除标签：${tag.name}`}
                            onClick={() => setTagToDelete(tag)}
                          >
                            删除
                          </button>
                        </div>
                      </>
                    )}
                    {tagToDelete?.id === tag.id && (
                      <div
                        className="tag-delete-confirm"
                        role="alertdialog"
                        aria-label={`确认删除标签 ${tagToDelete.name}`}
                      >
                        <p>
                          删除“{tagToDelete.name}
                          ”会从使用它的任务中解除关联，不会删除任务、子任务或资料。
                        </p>
                        <button
                          type="button"
                          className="quiet-button danger-text"
                          onClick={() => void confirmDeleteTag()}
                        >
                          确认删除标签
                        </button>
                        <button
                          type="button"
                          className="quiet-button"
                          onClick={() => setTagToDelete(null)}
                        >
                          取消
                        </button>
                      </div>
                    )}
                  </div>
                ))
              )}
            </section>
          </section>
        )}
        {!loading && view === 'settings' && (
          <section className="global-page">
            <header className="page-header">
              <div>
                <div className="eyebrow">应用偏好</div>
                <h1>设置</h1>
              </div>
            </header>
            <div className="settings-row">
              <div>
                <h2>登录时启动</h2>
                <p>关闭窗口后，TaskHelper 仍会在后台处理提醒。</p>
              </div>
              <input
                aria-label="登录时启动"
                type="checkbox"
                checked={settings.launchAtLogin}
                onChange={(event) => void setLaunchAtLogin(event.target.checked)}
              />
            </div>
            <div className="settings-row settings-theme-row">
              <div>
                <h2>外观</h2>
                <p>选择 TaskHelper 的颜色显示方式。</p>
              </div>
              <select
                aria-label="外观"
                value={settings.theme}
                onChange={(event) => void setTheme(event.target.value as ThemePreference)}
              >
                <option value="system">跟随系统</option>
                <option value="light">浅色</option>
                <option value="dark">深色</option>
              </select>
            </div>
            <div className="settings-row">
              <div>
                <h2>附件资料目录</h2>
                <p>{settings.attachmentRootDirectory ?? '尚未选择资料目录'}</p>
                <p>更改后仅用于新建任务，已有任务文件夹不会移动。</p>
              </div>
              <button
                type="button"
                className="quiet-button"
                onClick={() => void chooseAttachmentRootDirectory()}
              >
                更改资料目录
              </button>
            </div>
            <div className="settings-note">
              提醒到期后仅显示在 TaskHelper 的“通知”列表中，不发送系统通知。
            </div>
          </section>
        )}
      </main>
      <WorkspaceScrollbar viewportRef={workspaceRef} />

      {dialog && (
        <div
          className="modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) {
              setPendingAttachmentFiles([])
              setDialog(null)
            }
          }}
        >
          {dialog.kind === 'group' && (
            <form
              className="dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="group-dialog-title"
              onSubmit={(event) => void saveGroup(event)}
            >
              <h2 id="group-dialog-title">{dialog.group ? '重命名分组' : '新建分组'}</h2>
              <label>
                分组名称
                <input
                  autoFocus
                  name="name"
                  aria-label="分组名称"
                  required
                  maxLength={60}
                  defaultValue={dialog.group?.name ?? ''}
                />
              </label>
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
              <div className="dialog-actions">
                <button type="button" className="quiet-button" onClick={() => setDialog(null)}>
                  取消
                </button>
                <button className="primary-button" type="submit">
                  保存分组
                </button>
              </div>
            </form>
          )}
          {dialog.kind === 'countdown' && (
            <form
              className="dialog countdown-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="countdown-dialog-title"
              onSubmit={(event) => void saveCountdown(event)}
            >
              <h2 id="countdown-dialog-title">{dialog.countdown ? '编辑倒数日' : '新建倒数日'}</h2>
              <label>
                名称
                <input
                  autoFocus
                  name="title"
                  aria-label="倒数日名称"
                  required
                  maxLength={80}
                  defaultValue={dialog.countdown?.title ?? ''}
                />
              </label>
              <label>
                目标日期
                <input
                  name="targetDate"
                  aria-label="目标日期"
                  type="date"
                  required
                  defaultValue={dialog.countdown?.targetDate ?? ''}
                />
              </label>
              <label className="countdown-repeat-option">
                <input
                  name="yearly"
                  type="checkbox"
                  defaultChecked={dialog.countdown?.yearly ?? false}
                />
                每年重复
              </label>
              <label>
                卡片颜色
                <select
                  name="style"
                  aria-label="卡片颜色"
                  defaultValue={dialog.countdown?.style ?? 'ocean'}
                >
                  <option value="ocean">海湾青</option>
                  <option value="sunrise">晨光橙</option>
                  <option value="forest">森林绿</option>
                  <option value="plum">暮紫</option>
                  <option value="graphite">石墨灰</option>
                </select>
              </label>
              <label>
                备注
                <textarea name="note" maxLength={240} defaultValue={dialog.countdown?.note ?? ''} />
              </label>
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
              <div className="dialog-actions">
                <button type="button" className="quiet-button" onClick={() => setDialog(null)}>
                  取消
                </button>
                <button className="primary-button" type="submit">
                  保存倒数日
                </button>
              </div>
            </form>
          )}
          {dialog.kind === 'item' && (
            <form
              className="dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="item-dialog-title"
              onSubmit={(event) => void saveItem(event)}
            >
              <h2 id="item-dialog-title">{dialog.item ? '编辑事项' : '添加事项'}</h2>
              <label>
                事项名称
                <input
                  autoFocus
                  name="title"
                  aria-label="事项名称"
                  required
                  maxLength={160}
                  defaultValue={dialog.draft?.title ?? dialog.item?.title ?? ''}
                />
              </label>
              <label>
                截止日期和时间
                <DateTimePicker
                  name="dueAt"
                  label="截止日期和时间"
                  required
                  defaultValue={
                    dialog.draft
                      ? localDateTime(dialog.draft.dueAt)
                      : dialog.item
                        ? localDateTime(dialog.item.dueAt)
                        : ''
                  }
                />
              </label>
              <label>
                四象限分类
                <select
                  aria-label="四象限分类"
                  value={dialogQuadrant}
                  onChange={(event) => setDialogQuadrant(event.target.value as Quadrant | '')}
                  disabled={Boolean(dialog.item?.completedAt)}
                >
                  <option value="">不加入四象限</option>
                  {quadrants.map((quadrant) => (
                    <option value={quadrant.value} key={quadrant.value}>
                      {quadrant.label}
                    </option>
                  ))}
                </select>
              </label>
              <fieldset className="task-tag-editor">
                <legend>分类标签</legend>
                {availableTags.length === 0 ? (
                  <p className="detail-empty">还没有分类标签。</p>
                ) : (
                  <div className="tag-selection-list">
                    {availableTags.map((tag) => (
                      <label className="tag-choice" key={tag.id}>
                        <input
                          type="checkbox"
                          aria-label={`使用标签：${tag.name}`}
                          checked={selectedTagIds.includes(tag.id)}
                          onChange={(event) =>
                            setSelectedTagIds((current) =>
                              event.target.checked
                                ? [...new Set([...current, tag.id])]
                                : current.filter((id) => id !== tag.id)
                            )
                          }
                        />
                        <span
                          className="task-tag-chip"
                          style={{ '--tag-color': tag.color } as React.CSSProperties}
                        >
                          {tag.name}
                        </span>
                      </label>
                    ))}
                  </div>
                )}
              </fieldset>
              <label className="reminder-toggle">
                <input
                  type="checkbox"
                  checked={reminderEnabled}
                  onChange={(event) => setReminderEnabled(event.target.checked)}
                />
                设置提醒
              </label>
              {reminderEnabled && (
                <label>
                  提醒时间
                  <DateTimePicker
                    name="reminderAt"
                    label="提醒时间"
                    required
                    defaultValue={
                      dialog.draft?.reminderAt
                        ? localDateTime(dialog.draft.reminderAt)
                        : dialog.item?.reminderAt
                          ? localDateTime(dialog.item.reminderAt)
                          : ''
                    }
                  />
                </label>
              )}
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
              <div className="dialog-actions">
                {dialog.item && !dialog.item.completedAt && (
                  <button
                    type="button"
                    className="quiet-button"
                    onClick={(event) => prepareItemConversion(event.currentTarget.form)}
                  >
                    转为附件任务
                  </button>
                )}
                <button type="button" className="quiet-button" onClick={() => setDialog(null)}>
                  取消
                </button>
                <button className="primary-button" type="submit">
                  保存事项
                </button>
              </div>
            </form>
          )}
          {dialog.kind === 'convert-item' && (
            <div
              className="dialog"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="convert-item-title"
            >
              <h2 id="convert-item-title">确认转换为附件任务</h2>
              <p>
                “{dialog.input.title}”将移入“{selectedGroup?.name ?? '当前分组'}”的附件任务。
              </p>
              <p>转换成功后，原临时事项会移除；截止时间、提醒、分类标签和四象限会一并保留。</p>
              {error && (
                <div className="form-error" role="alert">
                  <p>{error}</p>
                  {attachmentRootUnavailable && (
                    <button
                      type="button"
                      className="quiet-button"
                      onClick={() => void chooseAttachmentRootDirectory()}
                    >
                      重新选择资料目录
                    </button>
                  )}
                </div>
              )}
              <div className="dialog-actions">
                <button
                  type="button"
                  className="quiet-button"
                  disabled={convertingItem}
                  onClick={() => {
                    setError('')
                    setAttachmentRootUnavailable(false)
                    setDialog({
                      kind: 'item',
                      item: dialog.item,
                      draft: {
                        title: dialog.input.title,
                        dueAt: dialog.input.dueAt,
                        reminderAt: dialog.input.reminderAt
                      }
                    })
                  }}
                >
                  返回编辑
                </button>
                <button
                  type="button"
                  className="quiet-button"
                  disabled={convertingItem}
                  onClick={() => setDialog(null)}
                >
                  取消
                </button>
                <button
                  type="button"
                  className="primary-button"
                  disabled={convertingItem}
                  onClick={() => void confirmItemConversion()}
                >
                  {convertingItem ? '正在转换…' : '确认转换'}
                </button>
              </div>
            </div>
          )}
          {dialog.kind === 'attachment-task' && (
            <form
              className="dialog task-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="attachment-task-dialog-title"
              onSubmit={(event) => void saveAttachmentTask(event)}
            >
              <h2 id="attachment-task-dialog-title">
                {dialog.task ? '编辑附件任务' : '新建附件任务'}
              </h2>
              <label>
                任务名称
                <input
                  autoFocus
                  name="title"
                  aria-label="任务名称"
                  required
                  maxLength={160}
                  defaultValue={dialog.task?.title ?? dialog.initialTitle ?? ''}
                />
              </label>
              <label>
                介绍
                <textarea
                  name="introduction"
                  aria-label="介绍"
                  rows={2}
                  maxLength={2000}
                  defaultValue={dialog.task?.introduction ?? ''}
                />
              </label>
              <label>
                任务内容
                <textarea
                  name="content"
                  aria-label="任务内容"
                  rows={4}
                  defaultValue={dialog.task?.content ?? ''}
                />
              </label>
              <label>
                截止日期和时间
                <DateTimePicker
                  name="dueAt"
                  label="截止日期和时间"
                  required
                  defaultValue={dialog.task ? localDateTime(dialog.task.dueAt) : ''}
                />
              </label>
              <label>
                四象限分类
                <select
                  aria-label="四象限分类"
                  value={dialogQuadrant}
                  onChange={(event) => setDialogQuadrant(event.target.value as Quadrant | '')}
                  disabled={Boolean(dialog.task?.completedAt)}
                >
                  <option value="">不加入四象限</option>
                  {quadrants.map((quadrant) => (
                    <option value={quadrant.value} key={quadrant.value}>
                      {quadrant.label}
                    </option>
                  ))}
                </select>
              </label>
              <fieldset className="task-tag-editor">
                <legend>任务标签</legend>
                <div className="tag-editor-heading">
                  <button
                    type="button"
                    className="text-button"
                    onClick={() => setTagManagerOpen((open) => !open)}
                  >
                    {tagManagerOpen ? '收起管理' : '管理标签'}
                  </button>
                </div>
                {availableTags.length === 0 ? (
                  <p className="detail-empty">还没有标签，可以在管理中创建。</p>
                ) : (
                  <div className="tag-selection-list">
                    {availableTags.map((tag) => (
                      <label className="tag-choice" key={tag.id}>
                        <input
                          type="checkbox"
                          aria-label={`使用标签：${tag.name}`}
                          checked={selectedTagIds.includes(tag.id)}
                          onChange={(event) =>
                            setSelectedTagIds((current) =>
                              event.target.checked
                                ? [...new Set([...current, tag.id])]
                                : current.filter((id) => id !== tag.id)
                            )
                          }
                        />
                        <span
                          className="task-tag-chip"
                          style={{ '--tag-color': tag.color } as React.CSSProperties}
                        >
                          {tag.name}
                        </span>
                      </label>
                    ))}
                  </div>
                )}
                {tagManagerOpen && (
                  <section className="tag-manager" aria-label="标签管理">
                    <div className="tag-create-row">
                      <input
                        aria-label="新标签名称"
                        maxLength={40}
                        placeholder="输入标签名称"
                        value={newTagName}
                        onChange={(event) => setNewTagName(event.target.value)}
                      />
                      <select
                        aria-label="新标签颜色"
                        value={newTagColor}
                        onChange={(event) => setNewTagColor(event.target.value)}
                      >
                        {tagColorOptions.map((option) => (
                          <option key={option.color} value={option.color}>
                            {option.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        className="quiet-button"
                        onClick={() => void createTag()}
                      >
                        创建标签
                      </button>
                    </div>
                    {availableTags.map((tag) => (
                      <div className="tag-manager-row" key={tag.id}>
                        {editingTag?.id === tag.id ? (
                          <>
                            <input
                              aria-label={`标签名称 ${tag.name}`}
                              maxLength={40}
                              value={editingTagName}
                              onChange={(event) => setEditingTagName(event.target.value)}
                            />
                            <button
                              type="button"
                              className="quiet-button"
                              onClick={() => void saveTagName()}
                            >
                              保存名称
                            </button>
                            <button
                              type="button"
                              className="quiet-button"
                              onClick={() => setEditingTag(null)}
                            >
                              取消
                            </button>
                          </>
                        ) : (
                          <>
                            <span
                              className="task-tag-chip"
                              style={{ '--tag-color': tag.color } as React.CSSProperties}
                            >
                              {tag.name}
                            </span>
                            <button
                              type="button"
                              className="quiet-button"
                              onClick={() => {
                                setEditingTag(tag)
                                setEditingTagName(tag.name)
                              }}
                            >
                              改名
                            </button>
                            <button
                              type="button"
                              className="quiet-button danger-text"
                              onClick={() => setTagToDelete(tag)}
                            >
                              删除
                            </button>
                          </>
                        )}
                      </div>
                    ))}
                    {tagToDelete && (
                      <div
                        className="tag-delete-confirm"
                        role="alertdialog"
                        aria-label={`确认删除标签 ${tagToDelete.name}`}
                      >
                        <p>
                          删除“{tagToDelete.name}
                          ”会从使用它的任务中解除关联，不会删除任务、子任务或资料。
                        </p>
                        <button
                          type="button"
                          className="quiet-button danger-text"
                          onClick={() => void confirmDeleteTag()}
                        >
                          确认删除标签
                        </button>
                        <button
                          type="button"
                          className="quiet-button"
                          onClick={() => setTagToDelete(null)}
                        >
                          取消
                        </button>
                      </div>
                    )}
                  </section>
                )}
              </fieldset>
              <label className="reminder-toggle">
                <input
                  type="checkbox"
                  checked={reminderEnabled}
                  onChange={(event) => setReminderEnabled(event.target.checked)}
                />
                设置提醒
              </label>
              {reminderEnabled && (
                <label>
                  提醒时间
                  <DateTimePicker
                    name="reminderAt"
                    label="提醒时间"
                    required
                    defaultValue={
                      dialog.task?.reminderAt ? localDateTime(dialog.task.reminderAt) : ''
                    }
                  />
                </label>
              )}
              {error && (
                <div className="form-error" role="alert">
                  <p>{error}</p>
                  {attachmentRootUnavailable && (
                    <button
                      type="button"
                      className="quiet-button"
                      onClick={async () => {
                        if (await chooseAttachmentRootDirectory()) {
                          setError('资料目录已更新，请再次保存任务。')
                        }
                      }}
                    >
                      重新选择资料目录
                    </button>
                  )}
                </div>
              )}
              <div className="dialog-actions">
                <button
                  type="button"
                  className="quiet-button"
                  onClick={() => {
                    setPendingAttachmentFiles([])
                    setDialog(null)
                  }}
                >
                  取消
                </button>
                <button className="primary-button" type="submit">
                  保存任务
                </button>
              </div>
            </form>
          )}
          {dialog.kind === 'subtask' && (
            <form
              className="dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="subtask-dialog-title"
              onSubmit={(event) => void saveSubtask(event)}
            >
              <h2 id="subtask-dialog-title">{dialog.subtask ? '编辑子任务' : '添加子任务'}</h2>
              <label>
                子任务名称
                <input
                  autoFocus
                  name="title"
                  aria-label="子任务名称"
                  required
                  maxLength={160}
                  defaultValue={dialog.subtask?.title ?? ''}
                />
              </label>
              <label>
                截止日期和时间
                <DateTimePicker
                  name="dueAt"
                  label="截止日期和时间"
                  required
                  defaultValue={dialog.subtask ? localDateTime(dialog.subtask.dueAt) : ''}
                />
              </label>
              <label>
                四象限分类
                <select
                  aria-label="四象限分类"
                  value={dialogQuadrant}
                  onChange={(event) => setDialogQuadrant(event.target.value as Quadrant | '')}
                  disabled={Boolean(dialog.subtask?.completedAt)}
                >
                  <option value="">不加入四象限</option>
                  {quadrants.map((quadrant) => (
                    <option value={quadrant.value} key={quadrant.value}>
                      {quadrant.label}
                    </option>
                  ))}
                </select>
              </label>
              <fieldset className="task-tag-editor">
                <legend>分类标签</legend>
                {availableTags.length === 0 ? (
                  <p className="detail-empty">还没有分类标签。</p>
                ) : (
                  <div className="tag-selection-list">
                    {availableTags.map((tag) => (
                      <label className="tag-choice" key={tag.id}>
                        <input
                          type="checkbox"
                          aria-label={`使用标签：${tag.name}`}
                          checked={selectedTagIds.includes(tag.id)}
                          onChange={(event) =>
                            setSelectedTagIds((current) =>
                              event.target.checked
                                ? [...new Set([...current, tag.id])]
                                : current.filter((id) => id !== tag.id)
                            )
                          }
                        />
                        <span
                          className="task-tag-chip"
                          style={{ '--tag-color': tag.color } as React.CSSProperties}
                        >
                          {tag.name}
                        </span>
                      </label>
                    ))}
                  </div>
                )}
              </fieldset>
              <label className="reminder-toggle">
                <input
                  type="checkbox"
                  checked={reminderEnabled}
                  onChange={(event) => setReminderEnabled(event.target.checked)}
                />
                设置提醒
              </label>
              {reminderEnabled && (
                <label>
                  提醒时间
                  <DateTimePicker
                    name="reminderAt"
                    label="提醒时间"
                    required
                    defaultValue={
                      dialog.subtask?.reminderAt ? localDateTime(dialog.subtask.reminderAt) : ''
                    }
                  />
                </label>
              )}
              {error && (
                <p className="form-error" role="alert">
                  {error}
                </p>
              )}
              <div className="dialog-actions">
                <button type="button" className="quiet-button" onClick={() => setDialog(null)}>
                  取消
                </button>
                <button className="primary-button" type="submit">
                  保存子任务
                </button>
              </div>
            </form>
          )}
          {dialog.kind === 'delete-item' && (
            <div
              className="dialog"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="delete-item-title"
            >
              <h2 id="delete-item-title">永久删除事项？</h2>
              <p>“{dialog.item.title}”及其提醒记录将被删除。</p>
              <div className="dialog-actions">
                <button className="quiet-button" onClick={() => setDialog(null)}>
                  取消
                </button>
                <button
                  className="primary-button destructive-button"
                  onClick={() => void removeItem(dialog.item)}
                >
                  确认删除
                </button>
              </div>
            </div>
          )}
          {dialog.kind === 'delete-countdown' && (
            <div
              className="dialog"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="delete-countdown-title"
            >
              <h2 id="delete-countdown-title">删除倒数日？</h2>
              <p>“{dialog.countdown.title}”将从倒数日中永久移除。</p>
              <div className="dialog-actions">
                <button className="quiet-button" onClick={() => setDialog(null)}>
                  取消
                </button>
                <button
                  className="primary-button destructive-button"
                  onClick={() => void removeCountdown(dialog.countdown)}
                >
                  确认删除
                </button>
              </div>
            </div>
          )}
          {dialog.kind === 'delete-group' && (
            <div
              className="dialog"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="delete-group-title"
            >
              <h2 id="delete-group-title">删除分组？</h2>
              <p>只有没有事项的分组可以删除。分组“{dialog.group.name}”将被移除。</p>
              <div className="dialog-actions">
                <button className="quiet-button" onClick={() => setDialog(null)}>
                  取消
                </button>
                <button
                  className="primary-button destructive-button"
                  onClick={() => void removeGroup(dialog.group)}
                >
                  确认删除
                </button>
              </div>
            </div>
          )}
          {dialog.kind === 'delete-subtask' && (
            <div
              className="dialog"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="delete-subtask-title"
            >
              <h2 id="delete-subtask-title">删除子任务？</h2>
              <p>“{dialog.subtask.title}”将从附件任务中移除。</p>
              <div className="dialog-actions">
                <button className="quiet-button" onClick={() => setDialog(null)}>
                  取消
                </button>
                <button
                  className="primary-button destructive-button"
                  onClick={() => void removeSubtask(dialog.subtask)}
                >
                  确认删除
                </button>
              </div>
            </div>
          )}
          {dialog.kind === 'delete-attachment' && (
            <div
              className="dialog"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="delete-attachment-title"
            >
              <h2 id="delete-attachment-title">删除资料？</h2>
              <p>“{dialog.attachment.fileName}”的本机副本和清单索引将被删除，原始文件不受影响。</p>
              <div className="dialog-actions">
                <button className="quiet-button" onClick={() => setDialog(null)}>
                  取消
                </button>
                <button
                  className="primary-button destructive-button"
                  onClick={() => void removeAttachment(dialog.attachment)}
                >
                  确认删除
                </button>
              </div>
            </div>
          )}
          {dialog.kind === 'task-link' && (
            <form
              className="dialog task-link-dialog"
              role="dialog"
              aria-modal="true"
              aria-labelledby="task-link-dialog-title"
              onSubmit={(event) => void saveTaskLink(event)}
            >
              <h2 id="task-link-dialog-title">{dialog.link ? '编辑网络链接' : '添加网络链接'}</h2>
              <label>
                资料标题
                <input
                  autoFocus
                  name="title"
                  aria-label="资料标题"
                  required
                  maxLength={160}
                  defaultValue={dialog.link?.title ?? ''}
                />
              </label>
              <label>
                网址
                <input
                  name="url"
                  type="url"
                  aria-label="网址"
                  placeholder="https://example.com"
                  required
                  maxLength={2048}
                  defaultValue={dialog.link?.url ?? ''}
                />
              </label>
              <label>
                备注
                <textarea
                  name="note"
                  aria-label="备注"
                  maxLength={1000}
                  defaultValue={dialog.link?.note ?? ''}
                />
              </label>
              {taskLinkFormError && <p className="form-error">{taskLinkFormError}</p>}
              <div className="dialog-actions">
                <button type="button" className="quiet-button" onClick={() => setDialog(null)}>
                  取消
                </button>
                <button type="submit" className="primary-button">
                  保存链接
                </button>
              </div>
            </form>
          )}
          {dialog.kind === 'delete-task-link' && (
            <div
              className="dialog"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="delete-task-link-title"
            >
              <h2 id="delete-task-link-title">删除网络链接？</h2>
              <p>
                “{dialog.link.title}
                ”只会删除本机保存的链接记录和任务说明中的引用，不会删除网页内容。
              </p>
              <div className="dialog-actions">
                <button className="quiet-button" onClick={() => setDialog(null)}>
                  取消
                </button>
                <button
                  className="primary-button destructive-button"
                  onClick={() => void removeTaskLink(dialog.link)}
                >
                  确认删除链接
                </button>
              </div>
            </div>
          )}
          {dialog.kind === 'archive-attachment-task' && (
            <div
              className="dialog"
              role="alertdialog"
              aria-modal="true"
              aria-labelledby="archive-attachment-task-title"
            >
              <h2 id="archive-attachment-task-title">归档附件任务？</h2>
              <p>“{dialog.task.title}”将进入归档，任务文件夹和资料会保留在原位置。</p>
              <div className="dialog-actions">
                <button className="quiet-button" onClick={() => setDialog(null)}>
                  取消
                </button>
                <button
                  className="primary-button"
                  onClick={() => void archiveAttachmentTask(dialog.task)}
                >
                  确认归档
                </button>
              </div>
            </div>
          )}
        </div>
      )}
      {calendarTooltip && (
        <div
          id="calendar-entry-tooltip"
          className={`calendar-entry-tooltip is-${calendarTooltip.placement}`}
          role="tooltip"
          style={{ left: calendarTooltip.left, top: calendarTooltip.top }}
        >
          {calendarTooltip.text}
        </div>
      )}
    </div>
  )
}

export default App
