# TaskHelper 完整项目实施计划

## 目标与顺序

按 `docs/requirements.md` 与 `DESIGN.md` 完成个人本机任务管理应用。先收尾已实现的 macOS MVP 验收，再按数据依赖推进附件任务、文件资料、标签和主题，最后完成 Windows 系统外壳与双平台验收。每一阶段均以可演示功能、行为测试、真实页面检查和中文 Git 提交结束。

## 里程碑

| 优先级 | 阶段              | 状态   | 交付                                                                                                                                                            |
| ------ | ----------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0     | macOS MVP 收尾    | 进行中 | 当前源码签名包真实事项闭环、提醒调度和应用内通知跳转已验证；完整退出期间错过后启动补发已真实验证且再次重启不重复。仍待观察系统通知中心、系统通知点击和注销/登录启动。 |
| P1     | 附件任务数据/API  | 已完成 | SQLite v1→v4 迁移、附件任务/子任务服务、类型化 preload/IPC 和主进程目录创建工作流已实现。                                                                       |
| P2     | 任务文件夹与资料  | 进行中 | 当前源码签名包已通过根目录选择、任务目录/说明生成、文本和图片导入、哈希副本核对、重名自动改名、图片行内展示、默认应用打开及文件管理器打开目录验收；当前源码 Electron 页面已验证临时清单拖放及粘贴事件处理、任务创建和资料导入。Finder 复制文件后主进程剪贴板含 `text/uri-list` 文件 URL，但自动化快捷键未触发页面粘贴处理；原生剪贴板快捷键端到端仍待复测。 |
| P3     | 附件任务工作台    | 已完成 | 双列工作区、任务创建/编辑/详情、子任务维护、资料预览、任务/子任务提醒、满足条件后的确认归档、任务说明同步及归档筛选/恢复已实现。                                |
| P4     | Markdown 任务说明 | 已完成 | 主进程从数据库生成 `任务说明.md`，随任务、子任务和资料变更重写；仅使用任务文件夹内的相对资料链接，不读取外部修改。                                              |
| P5     | 全局标签          | 已完成 | 标签服务与类型化 API 已接入；附件任务编辑页可多选、创建、改名和二次确认删除，删除仅解除关联，标签显示在任务列表与详情。                                         |
| P6     | 手动主题          | 已完成 | 设置可选择并保存跟随系统、浅色、深色；系统模式即时响应系统外观，CSS 令牌控制页面、弹层、标签和焦点颜色。                                                        |
| P7     | Windows 平台      | 进行中 | 关闭主窗口转托盘、托盘双击/菜单重新打开、菜单退出和登录启动失败时的 Windows 中文指引已实现并通过行为测试；x64/ARM64 NSIS 安装包已交叉构建，仍需 Windows 实机验收安装、通知、登录启动、文件操作与托盘交互。 |
| P8     | 完整产品交付      | 待做   | 按完整需求逐条验收；更新文档、进度与发布产物，记录无法在当前机器验证的项目。                                                                                    |

## 类型化 API 方向

- `attachmentTasks.list({ groupId, includeArchived? })`、`get({ id })`、`create(input)`、`update(input)`、`setCompleted({ id, completed })`、`archive({ id })`、`restore({ id })`。
- `subtasks.list({ taskId })`、`create(input)`、`update(input)`、`delete({ id })`、`setCompleted({ id, completed })`。
- `files.chooseRootDirectory()`、`files.getRootDirectory()`、`files.setRootDirectory({ path })`、`files.addToTask({ taskId, paths })`、`files.open({ attachmentId })`、`files.openTaskFolder({ taskId })`、`files.getImagePreview({ attachmentId })`。
- `tags.list()`、`create({ name, color })`、`rename({ id, name })`、`delete({ id })`、`listForTask({ taskId })`、`attachmentTasks.setTags({ taskId, tagIds })`。
- `settings.get()`、`settings.setTheme({ theme: 'system' | 'light' | 'dark' })`；保留现有登录启动与上次分组字段。
- `temporaryItems` 的系统文件拖放/粘贴只启动附件任务创建流程；不得把资料挂到临时事项。

所有 IPC 返回统一结构化结果；数据库与文件系统只由主进程访问。文件操作使用系统绝对路径，不让 renderer 直接调用 Node.js。数据库迁移按版本顺序执行，并保留既有 v1 数据。

## 验收原则

- 每个业务规则先写行为测试并确认测试失败，再实现。
- 文件操作在临时目录测试复制、重名、失败与路径约束；Markdown 测试生成内容、相对链接、外部修改隔离和越界路径拒绝；真实页面再验证系统对话框、两处拖放/粘贴、临时清单建任务和系统默认应用打开。
- macOS 与 Windows 分别验证系统托盘/关窗、通知、登录启动和路径行为；当前机器无法运行的 Windows 场景明确标为未验证，不以模拟测试代替平台验收。
- 每完成一个可独立验收的阶段后，以单独的中文提交交付，并同步更新 `docs/MVP_TODO.md`、`PROGRESS.md`、`MEMORY.md`、`docs/requirements.md` 或 `DESIGN.md`。
