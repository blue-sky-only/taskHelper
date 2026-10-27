# TaskHelper macOS MVP 设计说明

**提醒方式（已确认）：** 提醒仅进入应用内“通知”列表；macOS 和 Windows 均不发送系统通知。

**状态：** 待用户审阅
**日期：** 2026-10-27

## 目标与背景

TaskHelper 的完整需求包含临时清单、附件任务、资料目录、子任务、提醒和标签。本阶段先交付可独立使用的 macOS 版本，让个人用户能在分组中维护临时事项，记录截止时间，收到提醒，并完成、查看归档或恢复事项。项目当前没有应用代码，因此实施从 Electron、React、TypeScript、Vite 基础结构开始。

## 目标、非目标与约束

### 目标

- 为用户提供本机分组与每组固定的临时清单。
- 支持分组创建、改名和删除；只有空分组可以删除。
- 支持临时事项创建、编辑、确认后永久删除、完成和恢复。
- 事项必须设置截止日期和时间，可选设置一个提醒。
- 完成事项保留在清单并出现在归档；恢复后回到未完成状态。
- macOS 关闭主窗口后继续处理提醒；下次启动时补发退出期间错过的一次性提醒。
- 在文档中维护可跟踪的 MVP 与后续产品待办。

### 非目标

- MVP 不支持 Windows、附件任务、子任务、资料文件夹与文件操作、Markdown 资料、全局标签或手动主题切换。
- 不做账号、云同步、多人协作、移动端、内置备份和恢复。

### 约束

- 保留 Electron + TypeScript、React + Vite 技术栈。
- 业务数据和提醒状态保存在当前 macOS 用户的本机 SQLite 数据库中，路径位于 Electron `userData` 目录。
- UI、通知、项目文档和注释使用中文；数据库时间戳和接口时间值统一使用 ISO 8601。
- 业务行为采用 TDD；macOS UI 必须通过真实 Electron 页面验证。

## 方案比较与选择

1. **SQLite + Electron 主进程领域接口（选择）：** 数据事务和后台提醒由主进程统一管理，渲染进程通过类型化 preload/IPC 调用。实现前期需要建立数据库和迁移，但可为归档、通知状态和后续功能提供一致的数据边界。
2. **JSON 文件 + Electron 主进程接口：** 初期实现简单、数据易读；随着提醒历史和关联实体增加，写入原子性、并发与格式升级都需自行处理。
3. **渲染进程本地存储：** React 可直接读写浏览器存储，但主进程后台提醒需要与其同步任务状态，数据和行为边界分散。

## 结构与接口

### 进程职责

- Electron 主进程拥有 SQLite 访问权、数据校验、事务、提醒调度、应用内通知记录、开机启动设置和窗口生命周期；不发送系统通知。
- preload 仅暴露窄而类型化的 Promise API；React 不直接访问数据库、Node.js 或文件系统。
- 渲染进程负责中文界面、表单交互、路由/视图状态，以及按结构化错误展示反馈。

### 对外 API 草案

```ts
interface TaskHelperApi {
  groups: {
    list(): Promise<Result<Group[]>>
    create(input: { name: string }): Promise<Result<Group>>
    rename(input: { id: string; name: string }): Promise<Result<Group>>
    delete(input: { id: string }): Promise<Result<void>>
  }
  temporaryItems: {
    list(input: { groupId: string }): Promise<Result<TemporaryItem[]>>
    create(input: TemporaryItemInput): Promise<Result<TemporaryItem>>
    update(input: {
      id: string
      title: string
      dueAt: string
      reminderAt: string | null
    }): Promise<Result<TemporaryItem>>
    delete(input: { id: string }): Promise<Result<void>>
    setCompleted(input: { id: string; completed: boolean }): Promise<Result<TemporaryItem>>
  }
  archives: {
    listTemporary(input?: { groupId?: string }): Promise<Result<TemporaryItem[]>>
    restoreTemporary(input: { id: string }): Promise<Result<TemporaryItem>>
  }
  reminders: {
    listNotifications(): Promise<Result<ReminderNotification[]>>
    onOpenItem(listener: (target: ReminderOpenTarget) => void): () => void
  }
  settings: {
    get(): Promise<Result<AppSettings>>
    setLaunchAtLogin(input: { enabled: boolean }): Promise<Result<AppSettings>>
    setLastSelectedGroup(input: { groupId: string | null }): Promise<Result<AppSettings>>
  }
}

interface TemporaryItemInput {
  groupId: string
  title: string
  dueAt: string // ISO 8601
  reminderAt: string | null // ISO 8601 或 null
}

interface Group {
  id: string
  name: string
  createdAt: string
  updatedAt: string
}

interface TemporaryItem extends TemporaryItemInput {
  id: string
  completedAt: string | null
  createdAt: string
  updatedAt: string
}

interface ReminderNotification {
  id: string
  itemId: string
  triggeredAt: string
  groupId: string
  groupName: string
  itemTitle: string
}

interface ReminderOpenTarget {
  groupId: string
  itemId: string
}

interface AppSettings {
  launchAtLogin: boolean
  lastSelectedGroupId: string | null
}

type Result<T> = { ok: true; data: T } | { ok: false; error: { code: string; message: string } }
```

主进程校验必填名称、截止时间、分组存在性和分组删除约束。错误通过稳定错误码返回；界面使用中文提示。`GROUP_NOT_EMPTY`、`NOT_FOUND`、`VALIDATION` 和 `INTERNAL` 是首批错误码。删除事项前由界面确认，主进程执行永久删除。分组删除只允许该组没有任何事项。

## 关键行为

- 创建分组时逻辑上同时拥有一份临时清单；清单是该组事项的视图，不另建独立可删除对象。
- 新建和编辑事项均要求标题、截止日期与时间；提醒为可选的独立日期时间字段。
- `reminderAt` 设置为当前时间或过去时，主进程立即触发一次提醒并记录触发状态；已触发的提醒仍按通知保留规则处理。
- 完成事项写入完成时间，仍出现在清单，并作为归档视图的成员；恢复会清空完成时间。
- 完成事项前的待发送提醒会取消；触发后的通知记录保留，直到事项完成后随同完成操作一并移除。
- 删除事项同时删除其待处理提醒和应用内通知记录；点击应用内通知会打开对应分组和事项。
- 到期提醒只保存在应用内通知列表中；应用在后台驻留时继续调度，用户重新打开应用后可查看提醒。不请求或依赖 macOS 系统通知授权。
- 提醒调度状态持久化。应用启动时检查已过提醒时间、尚未完成且没有触发记录的事项，补发一次并持久化触发记录，避免后续重复。
- 关闭主窗口不退出应用；从 Dock 重新打开窗口。开机启动由 macOS 设置开关控制。应用退出时停止调度，启动时重新加载待处理提醒。
- 应用启动时回到上次打开的分组；上次分组已删除时打开第一个现存分组。
- 主页面包含分组导航和分组临时清单；全局入口包含临时事项归档、通知和设置。设置首版只提供开机启动，外观跟随系统。

## 验收与测试

- 单元/集成测试先描述并复现分组、事项、校验、归档恢复、删除约束和提醒调度的预期行为，再实现最小代码使其通过。
- 验证 SQLite 重启持久化、提醒状态事务、完成与提醒取消/通知清除之间的一致性，以及启动补发只发生一次。
- macOS 手工验收后台提醒写入应用内通知列表、关闭窗口驻留、Dock 重开和开机启动开关；在真实 Electron 页面检查主流程、空状态、错误提示、焦点与中文文案。
- Windows 不属于此 MVP 的验证范围，列入后续平台阶段。

## 后续扩展

保留既有完整产品需求：Windows 平台、附件任务与独立目录、拖放/粘贴资料、图片预览、Markdown 导出、子任务、全局标签及手动主题设置。扩展时沿用现有业务数据与主进程边界；具体接口在对应阶段补充。

## 决策记录

- 用户确认提醒只显示在应用内“通知”列表，不发送 macOS 系统通知。实现和验收以此决策为准。
- 其余 MVP 产品范围、删除规则、错过提醒补发规则和 API 边界已按本文作为开发基线。
