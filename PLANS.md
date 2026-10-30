# TaskHelper 完整项目实施计划

## 目标与顺序

按 `docs/requirements.md` 与 `DESIGN.md` 完成个人本机任务管理应用。当前按用户批准的待办推进 macOS 验收；Windows 按用户决定暂缓。每一阶段均以可演示功能、行为测试、真实页面检查和中文 Git 提交结束。

## 里程碑

| 优先级 | 阶段              | 状态                      | 交付                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| ------ | ----------------- | ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0     | macOS MVP 收尾    | 已完成                    | 当前源码签名包真实事项闭环、应用内提醒列表、提醒跳转和列表即时刷新已验证；完整退出期间错过后启动补发已真实验证且再次重启不重复。开机启动不是当前 MVP 验收要求。                                                                                                                                                                                                                                                                       |
| P1     | 附件任务数据/API  | 已完成                    | SQLite v1→v4 迁移、附件任务/子任务服务、类型化 preload/IPC 和主进程目录创建工作流已实现。                                                                                                                                                                                                                                                                                                                                             |
| P2     | 任务文件夹与资料  | 已完成                    | 当前源码签名包已通过根目录选择、任务目录/说明生成、文本和图片导入、哈希副本核对、重名自动改名、图片行内展示、默认应用打开及文件管理器打开目录验收；当前源码 Electron 页面已通过 Finder 复制、Command+V、临时清单创建、资料导入和哈希核对完成端到端验收，资料详情区粘贴也已验证。Windows 原生粘贴列入 P7 实机验收。                                                                                                                    |
| P3     | 附件任务工作台    | 已完成                    | 双列工作区、任务创建/编辑/详情、子任务维护、资料预览、任务/子任务提醒、满足条件后的确认归档、任务说明同步及归档筛选/恢复已实现。                                                                                                                                                                                                                                                                                                      |
| P4     | Markdown 任务说明 | 已完成                    | 主进程从数据库生成 `任务说明.md`，随任务、子任务和资料变更重写；仅使用任务文件夹内的相对资料链接，不读取外部修改。                                                                                                                                                                                                                                                                                                                    |
| P5     | 全局标签          | 已完成                    | 标签服务与类型化 API 已接入；附件任务编辑页可多选、创建、改名和二次确认删除，删除仅解除关联，标签显示在任务列表与详情。                                                                                                                                                                                                                                                                                                               |
| P6     | 手动主题          | 已完成                    | 设置可选择并保存跟随系统、浅色、深色；系统模式即时响应系统外观，CSS 令牌控制页面、弹层、标签和焦点颜色。                                                                                                                                                                                                                                                                                                                              |
| P7     | Windows 平台      | 搁置                      | Windows 托盘生命周期、登录启动失败指引和 x64/ARM64 NSIS 交叉构建已有记录；按用户决定暂缓 Windows 实机安装、提醒、登录启动、文件操作、Ctrl+V 粘贴与托盘验收。                                                                                                                                                                                                                                                                          |
| P8     | 完整产品交付      | 已完成（当前 macOS 范围） | 当前 macOS 需求、页面和提醒验收已完成；Windows 按用户决定搁置，开机启动不属于当前验收范围。                                                                                                                                                                                                                                                                                                                                           |
| P9     | 手动排序          | 已完成（macOS 首阶段）    | 分组、临时事项和附件任务分别支持拖拽及键盘调整；SQLite 持久化，服务测试验证关闭/重开后顺序保留，Electron 页面验证键盘调整。实施记录见 [`docs/superpowers/plans/2026-10-28-manual-ordering.md`](docs/superpowers/plans/2026-10-28-manual-ordering.md)。                                                                                                                                                                                |
| P10    | 全局日历          | 已完成                    | 汇总所有分组临时事项与附件任务；日、周、月、年、日程、多日（5 天）、多周（2 周）七种视图及导航已通过自动化和 Electron 页面验证，已完成任务（包括已归档附件任务）置灰。首阶段与扩展实施记录见 [`docs/superpowers/plans/2026-10-28-month-calendar.md`](docs/superpowers/plans/2026-10-28-month-calendar.md) 和 [`docs/superpowers/plans/2026-10-28-calendar-full-views.md`](docs/superpowers/plans/2026-10-28-calendar-full-views.md)。 |
| P11    | 倒数日            | 已完成（macOS）           | SQLite v7、类型化 API、一次性/每年日期计算（含闰日）、五种内置卡片主题、事件增改删、拖放/键盘持久排序和真实 Electron 页面验收；规则见 [`docs/superpowers/specs/2026-10-30-countdown-focus-habits-design.md`](docs/superpowers/specs/2026-10-30-countdown-focus-habits-design.md)。 |
| P12    | 番茄专注          | 已完成                    | SQLite v8 与主进程持久计时、三类任务关联、25/5 时长、恢复与结算、统计和历史已实现；macOS Electron 页面已验证开始、暂停、继续、结束和短时会话规则。 |
| P13    | 习惯打卡          | 已完成（macOS）           | SQLite v9、本地日期打卡、计划日连续统计、七日导航、历史补打/撤销、归档/恢复、确认删除及卡片拖放/键盘排序；macOS Electron 页面验收通过。 |

## 类型化 API 契约

接口的唯一实现基线是 [`src/shared/api.ts`](src/shared/api.ts) 中的 `TaskHelperApi`；preload 只暴露该类型覆盖的能力，IPC 成功或失败均使用 `ApiResult<T>` 结构。

- `groups.list()`、`create({ name })`、`rename({ id, name })`、`delete({ id })`。
- `groups.reorder({ orderedIds })`、`temporaryItems.reorder({ groupId, orderedIds })`、`attachmentTasks.reorder({ groupId, orderedIds })`。
- `temporaryItems.list({ groupId })`、`create({ groupId, title, dueAt, reminderAt })`、`update({ id, title, dueAt, reminderAt })`、`delete({ id })`、`setCompleted({ id, completed })`。
- `archives.listTemporary({ groupId? })`、`restoreTemporary({ id })`；应用内通知通过 `reminders.listNotifications()` 查询，并通过通知变化订阅刷新。
- `attachmentTasks.list({ groupId, includeArchived? })`、`get({ id })`、`create(input)`、`update(input)`、`setCompleted({ id, completed })`、`archive({ id })`、`restore({ id })`、`setTags({ taskId, tagIds })`。
- `subtasks.list({ taskId })`、`create(input)`、`update(input)`、`setCompleted({ id, completed })`、`delete({ id })`。
- `files.chooseRootDirectory()` 返回更新后的设置；`chooseAndAddToTask({ taskId })`、`addDroppedToTask({ taskId, files })`、`addPathsToTask({ taskId, paths })` 导入资料；`readClipboardFiles()` 读取本机文件剪贴板；`list({ taskId })`、`previewImage({ id })`、`open({ id })`、`openTaskFolder({ taskId })` 管理资料查看与打开。
- `tags.list()`、`create({ name, color })`、`rename({ id, name })`、`delete({ id })`、`listForTask({ taskId })`。
- `settings.get()`、`setLaunchAtLogin({ enabled })`、`setLastSelectedGroup({ groupId })`、`setTheme({ theme: 'system' | 'light' | 'dark' })`。
- `calendar.list({ startAt, endAt })` 查询本机时区可见月历网格范围，包含已归档附件任务。
- 新模块 API 草案为 `countdowns.{list,create,update,delete,reorder}`、`focus.{getState,start,pause,resume,finish,setDurations,listSessions,getStats}`、`habits.{list,create,update,archive,restore,delete,listCheckIns,toggleCheckIn,getStats}`；字段定义见 [`docs/superpowers/specs/2026-10-30-countdown-focus-habits-design.md`](docs/superpowers/specs/2026-10-30-countdown-focus-habits-design.md)。接口落地时复核 `TaskHelperApi`、`ApiResult<T>` 和 IPC 命名惯例。

时间字段统一传输 ISO 8601 字符串；数据库与文件系统只由主进程访问。renderer 不直接调用 Node.js；拖放文件由 preload 解析本机路径，剪贴板文件由主进程读取并经类型化 API 传递。临时清单的文件拖放/粘贴只启动附件任务创建流程，不把资料挂到临时事项。数据库迁移按版本顺序执行，并保留旧数据。

## 验收原则

- 每个业务规则先写行为测试并确认测试失败，再实现。
- 文件操作在临时目录测试复制、重名、失败与路径约束；Markdown 测试生成内容、相对链接、外部修改隔离和越界路径拒绝；真实页面再验证系统对话框、两处拖放/粘贴、临时清单建任务和系统默认应用打开。
- macOS 验证关窗驻留、应用内提醒列表和路径行为；Windows 后续阶段再验证托盘、提醒和路径行为，不以模拟测试代替平台验收。
- 每完成一个可独立验收的阶段后，以单独的中文提交交付，并同步更新 `docs/MVP_TODO.md`、`PROGRESS.md`、`MEMORY.md`、`docs/requirements.md` 或 `DESIGN.md`。
