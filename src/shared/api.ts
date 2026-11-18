export type ApiResult<T> =
  | { ok: true; data: T; warning?: string }
  | { ok: false; error: { code: string; message: string } }

export interface Group {
  id: string
  name: string
  createdAt: string
  updatedAt: string
}

export interface TemporaryItemInput {
  groupId: string
  title: string
  dueAt: string
  reminderAt: string | null
}

export interface TemporaryItem extends TemporaryItemInput {
  id: string
  completedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface TemporaryItemConversionInput {
  id: string
  title: string
  dueAt: string
  reminderAt: string | null
  tagIds: string[]
  quadrant: Quadrant | null
}

export interface AttachmentTaskInput {
  groupId: string
  title: string
  introduction: string
  content: string
  dueAt: string
  reminderAt: string | null
}

export interface AttachmentTask extends AttachmentTaskInput {
  id: string
  completedAt: string | null
  archivedAt: string | null
  folderPath: string
  createdAt: string
  updatedAt: string
}

export interface AttachmentSubtaskInput {
  taskId: string
  title: string
  dueAt: string
  reminderAt: string | null
}

export interface AttachmentSubtask extends AttachmentSubtaskInput {
  id: string
  completedAt: string | null
  createdAt: string
  updatedAt: string
}

export interface Attachment {
  id: string
  taskId: string
  fileName: string
  relativePath: string
  mediaType: 'image' | 'file'
  createdAt: string
}

export interface TaskLinkInput {
  taskId: string
  title: string
  url: string
  note?: string
}

export interface TaskLink extends TaskLinkInput {
  id: string
  note: string
  createdAt: string
  updatedAt: string
}

export interface Tag {
  id: string
  name: string
  color: string
  createdAt: string
  updatedAt: string
}

export type CountdownStyle = 'ocean' | 'sunrise' | 'forest' | 'plum' | 'graphite'

export interface CountdownInput {
  title: string
  targetDate: string
  yearly: boolean
  note?: string
  style: CountdownStyle
}

export interface Countdown extends Required<CountdownInput> {
  id: string
  sortOrder: number
  createdAt: string
  updatedAt: string
}

export type TaskTargetType = 'temporaryItem' | 'attachmentTask' | 'subtask'
export interface FocusTaskTarget {
  type: TaskTargetType
  id: string
  title: string
  groupName: string
  parentTaskTitle?: string
}

export interface FocusSettings {
  focusMinutes: number
  breakMinutes: number
}

export interface FocusActive {
  id: string
  phase: 'focus' | 'break'
  status: 'running' | 'paused'
  startedAt: string
  durationMs: number
  elapsedMs: number
  remainingMs: number
  target: FocusTaskTarget | null
}

export interface FocusSnapshot {
  settings: FocusSettings
  active: FocusActive | null
}

export interface FocusSession {
  id: string
  startedAt: string
  endedAt: string
  durationSeconds: number
  completed: boolean
  target: FocusTaskTarget | null
}

export interface FocusStats {
  todayPomodoros: number
  todayMinutes: number
  totalPomodoros: number
  totalMinutes: number
}

export type HabitTimeSlot = 'morning' | 'afternoon' | 'evening' | 'other'
export type HabitIcon =
  '📚' | '🏃' | '🧘' | '💧' | '✍️' | '🎨' | '💪' | '🌱' | '🎵' | '💤' | '☀️' | '⭐'
export type HabitColor =
  '#368A82' | '#C64C4C' | '#A85F18' | '#5864B3' | '#76549A' | '#2E7293' | '#4E7D4A'

export interface HabitInput {
  name: string
  icon: HabitIcon
  color: HabitColor
  daysOfWeek: number[]
  timeSlot: HabitTimeSlot
}

export interface Habit extends HabitInput {
  id: string
  archivedAt: string | null
  sortOrder: number
  createdAt: string
  updatedAt: string
}

export interface HabitCheckIn {
  id: string
  habitId: string
  date: string
  createdAt: string
}

export interface HabitStats {
  currentStreak: number
  bestStreak: number
  totalCheckIns: number
  recentCheckIns: string[]
}

export type Quadrant =
  'urgentImportant' | 'importantNotUrgent' | 'notImportantUrgent' | 'notImportantNotUrgent'

export interface QuadrantEntry {
  id: string
  groupId: string
  groupName: string
  title: string
  targetType: TaskTargetType
  dueAt: string
  completedAt: string | null
  quadrant: Quadrant
  tags: Tag[]
  parentTaskId?: string
  parentTaskTitle?: string
}

export interface CalendarEntry {
  id: string
  groupId: string
  groupName: string
  title: string
  kind: 'temporaryItem' | 'attachmentTask' | 'subtask'
  dueAt: string
  completedAt: string | null
  archivedAt: string | null
  parentTaskId?: string
  parentTaskTitle?: string
}

export interface FileImportResult {
  canceled: boolean
  added: Attachment[]
  failed: Array<{ path: string; message: string }>
}

export interface ClipboardFile {
  name: string
  path: string
}

export interface ReminderNotification {
  id: string
  itemId: string
  targetType?: 'temporaryItem' | 'attachmentTask' | 'subtask'
  parentTaskId?: string | null
  triggeredAt: string
  groupId: string
  groupName: string
  itemTitle: string
  isRead: boolean
}

export interface AppSettings {
  launchAtLogin: boolean
  lastSelectedGroupId: string | null
  attachmentRootDirectory: string | null
  theme: ThemePreference
}

export type ThemePreference = 'system' | 'light' | 'dark'

export interface TaskHelperApi {
  countdowns: {
    list(): Promise<ApiResult<Countdown[]>>
    create(input: CountdownInput): Promise<ApiResult<Countdown>>
    update(input: CountdownInput & { id: string }): Promise<ApiResult<Countdown>>
    delete(input: { id: string }): Promise<ApiResult<void>>
    reorder(input: { orderedIds: string[] }): Promise<ApiResult<void>>
  }
  focus: {
    getState(): Promise<ApiResult<FocusSnapshot>>
    getTargets(): Promise<ApiResult<FocusTaskTarget[]>>
    start(input: {
      target?: { type: TaskTargetType; id: string } | null
    }): Promise<ApiResult<FocusSnapshot>>
    startBreak(): Promise<ApiResult<FocusSnapshot>>
    pause(): Promise<ApiResult<FocusSnapshot>>
    resume(): Promise<ApiResult<FocusSnapshot>>
    finish(): Promise<ApiResult<{ state: FocusSnapshot; session: FocusSession | null }>>
    setDurations(input: FocusSettings): Promise<ApiResult<FocusSettings>>
    listSessions(input: {
      startDate?: string
      endDate?: string
    }): Promise<ApiResult<FocusSession[]>>
    getStats(input: { asOfDate: string }): Promise<ApiResult<FocusStats>>
  }
  habits: {
    list(input?: { includeArchived?: boolean }): Promise<ApiResult<Habit[]>>
    create(input: HabitInput): Promise<ApiResult<Habit>>
    update(input: HabitInput & { id: string }): Promise<ApiResult<Habit>>
    archive(input: { id: string }): Promise<ApiResult<Habit>>
    restore(input: { id: string }): Promise<ApiResult<Habit>>
    delete(input: { id: string }): Promise<ApiResult<void>>
    reorder(input: { orderedIds: string[] }): Promise<ApiResult<void>>
    listCheckIns(input: { startDate: string; endDate: string }): Promise<ApiResult<HabitCheckIn[]>>
    toggleCheckIn(input: { habitId: string; date: string }): Promise<ApiResult<HabitCheckIn | null>>
    getStats(input: { habitId: string; asOfDate: string }): Promise<ApiResult<HabitStats>>
  }
  quadrants: {
    list(input?: {
      groupId?: string
      targetType?: TaskTargetType
      tagId?: string
    }): Promise<ApiResult<QuadrantEntry[]>>
    set(input: {
      targetType: TaskTargetType
      targetId: string
      quadrant: Quadrant | null
    }): Promise<ApiResult<void>>
  }
  groups: {
    list(): Promise<ApiResult<Group[]>>
    reorder(input: { orderedIds: string[] }): Promise<ApiResult<void>>
    create(input: { name: string }): Promise<ApiResult<Group>>
    rename(input: { id: string; name: string }): Promise<ApiResult<Group>>
    delete(input: { id: string }): Promise<ApiResult<void>>
  }
  temporaryItems: {
    list(input: { groupId: string }): Promise<ApiResult<TemporaryItem[]>>
    reorder(input: { groupId: string; orderedIds: string[] }): Promise<ApiResult<void>>
    create(input: TemporaryItemInput): Promise<ApiResult<TemporaryItem>>
    update(input: {
      id: string
      title: string
      dueAt: string
      reminderAt: string | null
    }): Promise<ApiResult<TemporaryItem>>
    convertToAttachmentTask(input: TemporaryItemConversionInput): Promise<ApiResult<AttachmentTask>>
    delete(input: { id: string }): Promise<ApiResult<void>>
    setCompleted(input: { id: string; completed: boolean }): Promise<ApiResult<TemporaryItem>>
  }
  attachmentTasks: {
    list(input: {
      groupId: string
      includeArchived?: boolean
    }): Promise<ApiResult<AttachmentTask[]>>
    reorder(input: { groupId: string; orderedIds: string[] }): Promise<ApiResult<void>>
    get(input: { id: string }): Promise<ApiResult<AttachmentTask>>
    create(input: AttachmentTaskInput): Promise<ApiResult<AttachmentTask>>
    update(
      input: Omit<AttachmentTaskInput, 'groupId'> & { id: string }
    ): Promise<ApiResult<AttachmentTask>>
    setCompleted(input: { id: string; completed: boolean }): Promise<ApiResult<AttachmentTask>>
    archive(input: { id: string }): Promise<ApiResult<AttachmentTask>>
    restore(input: { id: string }): Promise<ApiResult<AttachmentTask>>
    setTags(input: { taskId: string; tagIds: string[] }): Promise<ApiResult<Tag[]>>
  }
  subtasks: {
    list(input: { taskId: string }): Promise<ApiResult<AttachmentSubtask[]>>
    create(input: AttachmentSubtaskInput): Promise<ApiResult<AttachmentSubtask>>
    update(
      input: Omit<AttachmentSubtaskInput, 'taskId'> & { id: string }
    ): Promise<ApiResult<AttachmentSubtask>>
    setCompleted(input: { id: string; completed: boolean }): Promise<ApiResult<AttachmentSubtask>>
    delete(input: { id: string }): Promise<ApiResult<void>>
  }
  files: {
    chooseRootDirectory(): Promise<ApiResult<AppSettings>>
    chooseAndAddToTask(input: { taskId: string }): Promise<ApiResult<FileImportResult>>
    addDroppedToTask(input: { taskId: string; files: File[] }): Promise<ApiResult<FileImportResult>>
    addPathsToTask(input: { taskId: string; paths: string[] }): Promise<ApiResult<FileImportResult>>
    readClipboardFiles(): Promise<ApiResult<ClipboardFile[]>>
    list(input: { taskId: string }): Promise<ApiResult<Attachment[]>>
    previewImage(input: { id: string }): Promise<ApiResult<{ dataUrl: string }>>
    open(input: { id: string }): Promise<ApiResult<void>>
    showInFolder(input: { id: string }): Promise<ApiResult<void>>
    remove(input: { id: string }): Promise<ApiResult<void>>
    openTaskFolder(input: { taskId: string }): Promise<ApiResult<void>>
  }
  taskLinks: {
    list(input: { taskId: string }): Promise<ApiResult<TaskLink[]>>
    create(input: TaskLinkInput): Promise<ApiResult<TaskLink>>
    update(input: { id: string; title: string; url: string; note: string }): Promise<ApiResult<TaskLink>>
    remove(input: { id: string }): Promise<ApiResult<void>>
    open(input: { id: string }): Promise<ApiResult<void>>
  }
  tags: {
    list(): Promise<ApiResult<Tag[]>>
    create(input: { name: string; color: string }): Promise<ApiResult<Tag>>
    rename(input: { id: string; name: string }): Promise<ApiResult<Tag>>
    delete(input: { id: string }): Promise<ApiResult<void>>
    listForTask(input: { taskId: string }): Promise<ApiResult<Tag[]>>
    listForTarget(input: {
      targetType: TaskTargetType
      targetId: string
    }): Promise<ApiResult<Tag[]>>
    setForTarget(input: {
      targetType: TaskTargetType
      targetId: string
      tagIds: string[]
    }): Promise<ApiResult<Tag[]>>
  }
  archives: {
    listTemporary(input?: { groupId?: string }): Promise<ApiResult<TemporaryItem[]>>
    restoreTemporary(input: { id: string }): Promise<ApiResult<TemporaryItem>>
  }
  reminders: {
    listNotifications(): Promise<ApiResult<ReminderNotification[]>>
    getUnreadCount(): Promise<ApiResult<number>>
    markNotificationRead(input: { id: string }): Promise<ApiResult<void>>
    dismissNotification(input: { id: string }): Promise<ApiResult<void>>
    onNotificationsChanged(listener: () => void): () => void
  }
  settings: {
    get(): Promise<ApiResult<AppSettings>>
    setLaunchAtLogin(input: { enabled: boolean }): Promise<ApiResult<AppSettings>>
    setLastSelectedGroup(input: { groupId: string | null }): Promise<ApiResult<AppSettings>>
    setTheme(input: { theme: ThemePreference }): Promise<ApiResult<AppSettings>>
  }
  calendar: {
    list(input: { startAt: string; endAt: string }): Promise<ApiResult<CalendarEntry[]>>
  }
}

export type IpcInvoke = (channel: string, ...args: unknown[]) => Promise<unknown>
export type IpcVoidSubscribe = (listener: () => void) => () => void
export type IpcFilePathGetter = (file: File) => string

export function createTaskHelperApi(
  invoke: IpcInvoke,
  subscribeNotifications: IpcVoidSubscribe = () => () => undefined,
  getFilePath: IpcFilePathGetter = () => ''
): TaskHelperApi {
  async function addDroppedFiles(input: {
    taskId: string
    files: File[]
  }): Promise<ApiResult<FileImportResult>> {
    try {
      const paths = input.files.map(getFilePath)
      if (!input.taskId.trim() || paths.length === 0 || paths.some((path) => !path.trim())) {
        return { ok: false, error: { code: 'VALIDATION', message: '请选择要添加的本机文件。' } }
      }
      return (await invoke('files:add-to-task', {
        taskId: input.taskId,
        paths
      })) as ApiResult<FileImportResult>
    } catch {
      return { ok: false, error: { code: 'VALIDATION', message: '无法读取所选文件的本机路径。' } }
    }
  }

  async function addPaths(input: {
    taskId: string
    paths: string[]
  }): Promise<ApiResult<FileImportResult>> {
    if (
      typeof input?.taskId !== 'string' ||
      !input.taskId.trim() ||
      !Array.isArray(input.paths) ||
      input.paths.length === 0 ||
      input.paths.some((path) => typeof path !== 'string' || !path.trim())
    ) {
      return { ok: false, error: { code: 'VALIDATION', message: '请选择要添加的本机文件。' } }
    }
    return (await invoke('files:add-to-task', input)) as ApiResult<FileImportResult>
  }

  return {
    countdowns: {
      list: () => invoke('countdowns:list') as Promise<ApiResult<Countdown[]>>,
      create: (input) => invoke('countdowns:create', input) as Promise<ApiResult<Countdown>>,
      update: (input) => invoke('countdowns:update', input) as Promise<ApiResult<Countdown>>,
      delete: (input) => invoke('countdowns:delete', input) as Promise<ApiResult<void>>,
      reorder: (input) => invoke('countdowns:reorder', input) as Promise<ApiResult<void>>
    },
    focus: {
      getState: () => invoke('focus:get-state') as Promise<ApiResult<FocusSnapshot>>,
      getTargets: () => invoke('focus:get-targets') as Promise<ApiResult<FocusTaskTarget[]>>,
      start: (input) => invoke('focus:start', input) as Promise<ApiResult<FocusSnapshot>>,
      startBreak: () => invoke('focus:start-break') as Promise<ApiResult<FocusSnapshot>>,
      pause: () => invoke('focus:pause') as Promise<ApiResult<FocusSnapshot>>,
      resume: () => invoke('focus:resume') as Promise<ApiResult<FocusSnapshot>>,
      finish: () =>
        invoke('focus:finish') as Promise<
          ApiResult<{ state: FocusSnapshot; session: FocusSession | null }>
        >,
      setDurations: (input) =>
        invoke('focus:set-durations', input) as Promise<ApiResult<FocusSettings>>,
      listSessions: (input) =>
        invoke('focus:list-sessions', input) as Promise<ApiResult<FocusSession[]>>,
      getStats: (input) => invoke('focus:get-stats', input) as Promise<ApiResult<FocusStats>>
    },
    habits: {
      list: (input = {}) => invoke('habits:list', input) as Promise<ApiResult<Habit[]>>,
      create: (input) => invoke('habits:create', input) as Promise<ApiResult<Habit>>,
      update: (input) => invoke('habits:update', input) as Promise<ApiResult<Habit>>,
      archive: (input) => invoke('habits:archive', input) as Promise<ApiResult<Habit>>,
      restore: (input) => invoke('habits:restore', input) as Promise<ApiResult<Habit>>,
      delete: (input) => invoke('habits:delete', input) as Promise<ApiResult<void>>,
      reorder: (input) => invoke('habits:reorder', input) as Promise<ApiResult<void>>,
      listCheckIns: (input) =>
        invoke('habits:list-check-ins', input) as Promise<ApiResult<HabitCheckIn[]>>,
      toggleCheckIn: (input) =>
        invoke('habits:toggle-check-in', input) as Promise<ApiResult<HabitCheckIn | null>>,
      getStats: (input) => invoke('habits:get-stats', input) as Promise<ApiResult<HabitStats>>
    },
    quadrants: {
      list: (input) => invoke('quadrants:list', input) as Promise<ApiResult<QuadrantEntry[]>>,
      set: (input) => invoke('quadrants:set', input) as Promise<ApiResult<void>>
    },
    groups: {
      list: () => invoke('groups:list') as Promise<ApiResult<Group[]>>,
      reorder: (input) => invoke('groups:reorder', input) as Promise<ApiResult<void>>,
      create: (input) => invoke('groups:create', input) as Promise<ApiResult<Group>>,
      rename: (input) => invoke('groups:rename', input) as Promise<ApiResult<Group>>,
      delete: (input) => invoke('groups:delete', input) as Promise<ApiResult<void>>
    },
    temporaryItems: {
      list: (input) => invoke('temporary-items:list', input) as Promise<ApiResult<TemporaryItem[]>>,
      reorder: (input) => invoke('temporary-items:reorder', input) as Promise<ApiResult<void>>,
      create: (input) =>
        invoke('temporary-items:create', input) as Promise<ApiResult<TemporaryItem>>,
      update: (input) =>
        invoke('temporary-items:update', input) as Promise<ApiResult<TemporaryItem>>,
      convertToAttachmentTask: (input) =>
        invoke('temporary-items:convert-to-attachment-task', input) as Promise<
          ApiResult<AttachmentTask>
        >,
      delete: (input) => invoke('temporary-items:delete', input) as Promise<ApiResult<void>>,
      setCompleted: (input) =>
        invoke('temporary-items:set-completed', input) as Promise<ApiResult<TemporaryItem>>
    },
    attachmentTasks: {
      list: (input) =>
        invoke('attachment-tasks:list', input) as Promise<ApiResult<AttachmentTask[]>>,
      reorder: (input) => invoke('attachment-tasks:reorder', input) as Promise<ApiResult<void>>,
      get: (input) => invoke('attachment-tasks:get', input) as Promise<ApiResult<AttachmentTask>>,
      create: (input) =>
        invoke('attachment-tasks:create', input) as Promise<ApiResult<AttachmentTask>>,
      update: (input) =>
        invoke('attachment-tasks:update', input) as Promise<ApiResult<AttachmentTask>>,
      setCompleted: (input) =>
        invoke('attachment-tasks:set-completed', input) as Promise<ApiResult<AttachmentTask>>,
      archive: (input) =>
        invoke('attachment-tasks:archive', input) as Promise<ApiResult<AttachmentTask>>,
      restore: (input) =>
        invoke('attachment-tasks:restore', input) as Promise<ApiResult<AttachmentTask>>,
      setTags: (input) => invoke('attachment-tasks:tags:set', input) as Promise<ApiResult<Tag[]>>
    },
    subtasks: {
      list: (input) => invoke('subtasks:list', input) as Promise<ApiResult<AttachmentSubtask[]>>,
      create: (input) => invoke('subtasks:create', input) as Promise<ApiResult<AttachmentSubtask>>,
      update: (input) => invoke('subtasks:update', input) as Promise<ApiResult<AttachmentSubtask>>,
      setCompleted: (input) =>
        invoke('subtasks:set-completed', input) as Promise<ApiResult<AttachmentSubtask>>,
      delete: (input) => invoke('subtasks:delete', input) as Promise<ApiResult<void>>
    },
    files: {
      chooseRootDirectory: () =>
        invoke('files:choose-root-directory') as Promise<ApiResult<AppSettings>>,
      chooseAndAddToTask: (input) =>
        invoke('files:choose-and-add-to-task', input) as Promise<ApiResult<FileImportResult>>,
      addDroppedToTask: addDroppedFiles,
      addPathsToTask: addPaths,
      readClipboardFiles: () =>
        invoke('files:read-clipboard-files') as Promise<ApiResult<ClipboardFile[]>>,
      list: (input) => invoke('files:list', input) as Promise<ApiResult<Attachment[]>>,
      previewImage: (input) =>
        invoke('files:preview-image', input) as Promise<ApiResult<{ dataUrl: string }>>,
      open: (input) => invoke('files:open', input) as Promise<ApiResult<void>>,
      showInFolder: (input) => invoke('files:show-in-folder', input) as Promise<ApiResult<void>>,
      remove: (input) => invoke('files:remove', input) as Promise<ApiResult<void>>,
      openTaskFolder: (input) => invoke('files:open-task-folder', input) as Promise<ApiResult<void>>
    },
    taskLinks: {
      list: (input) => invoke('task-links:list', input) as Promise<ApiResult<TaskLink[]>>,
      create: (input) => invoke('task-links:create', input) as Promise<ApiResult<TaskLink>>,
      update: (input) => invoke('task-links:update', input) as Promise<ApiResult<TaskLink>>,
      remove: (input) => invoke('task-links:remove', input) as Promise<ApiResult<void>>,
      open: (input) => invoke('task-links:open', input) as Promise<ApiResult<void>>
    },
    tags: {
      list: () => invoke('tags:list') as Promise<ApiResult<Tag[]>>,
      create: (input) => invoke('tags:create', input) as Promise<ApiResult<Tag>>,
      rename: (input) => invoke('tags:rename', input) as Promise<ApiResult<Tag>>,
      delete: (input) => invoke('tags:delete', input) as Promise<ApiResult<void>>,
      listForTask: (input) => invoke('tags:list-for-task', input) as Promise<ApiResult<Tag[]>>,
      listForTarget: (input) => invoke('tags:list-for-target', input) as Promise<ApiResult<Tag[]>>,
      setForTarget: (input) => invoke('tags:set-for-target', input) as Promise<ApiResult<Tag[]>>
    },
    archives: {
      listTemporary: (input) =>
        invoke('archives:temporary:list', input) as Promise<ApiResult<TemporaryItem[]>>,
      restoreTemporary: (input) =>
        invoke('archives:temporary:restore', input) as Promise<ApiResult<TemporaryItem>>
    },
    reminders: {
      listNotifications: () =>
        invoke('reminders:notifications:list') as Promise<ApiResult<ReminderNotification[]>>,
      getUnreadCount: () =>
        invoke('reminders:notifications:unread-count') as Promise<ApiResult<number>>,
      markNotificationRead: (input) =>
        invoke('reminders:notifications:mark-read', input) as Promise<ApiResult<void>>,
      dismissNotification: (input) =>
        invoke('reminders:notifications:dismiss', input) as Promise<ApiResult<void>>,
      onNotificationsChanged: (listener) => subscribeNotifications(listener)
    },
    settings: {
      get: () => invoke('settings:get') as Promise<ApiResult<AppSettings>>,
      setLaunchAtLogin: (input) =>
        invoke('settings:launch-at-login:set', input) as Promise<ApiResult<AppSettings>>,
      setLastSelectedGroup: (input) =>
        invoke('settings:last-selected-group:set', input) as Promise<ApiResult<AppSettings>>,
      setTheme: (input) => invoke('settings:theme:set', input) as Promise<ApiResult<AppSettings>>
    },
    calendar: {
      list: (input) => invoke('calendar:list', input) as Promise<ApiResult<CalendarEntry[]>>
    }
  }
}
