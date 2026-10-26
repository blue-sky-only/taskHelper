# TaskHelper 完整项目实施计划

## 目标与顺序

按 `docs/requirements.md` 与 `DESIGN.md` 完成个人本机任务管理应用。先收尾已实现的 macOS MVP 验收，再按数据依赖推进附件任务、文件资料、标签和主题，最后完成 Windows 系统外壳与双平台验收。每一阶段均以可演示功能、行为测试、真实页面检查和中文 Git 提交结束。

## 里程碑

| 优先级 | 阶段              | 状态   | 交付                                                                                                                                                            |
| ------ | ----------------- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| P0     | macOS MVP 收尾    | 进行中 | 真实事项闭环、系统提醒触发与点击跳转、登录启动设置、签名与未公证边界记录。                                                                                      |
| P1     | 附件任务数据/API  | 已完成 | SQLite v3 迁移、附件任务/子任务服务、类型化 preload/IPC 和主进程目录创建工作流已实现。                                                                          |
| P2     | 任务文件夹与资料  | 进行中 | 根目录选择、独立任务目录、复制与重名处理、资料列表、默认应用打开、目录打开、安全图片预览、附件详情导入及临时清单拖放/粘贴创建任务已接入；真实系统交互验收待做。 |
| P3     | 附件任务工作台    | 已完成 | 双列工作区、任务创建/编辑/详情、子任务维护、资料预览、任务/子任务提醒、满足条件后的确认归档、任务说明同步及归档筛选/恢复已实现。                                |
| P4     | Markdown 任务说明 | 已完成 | 主进程从数据库生成 `任务说明.md`，随任务、子任务和资料变更重写；仅使用任务文件夹内的相对资料链接，不读取外部修改。                                              |
| P5     | 全局标签          | 待做   | 唯一名称、预设色彩、多选、跨分组复用、改名同步和确认删除。                                                                                                      |
| P6     | 手动主题          | 待做   | 跟随系统、浅色、深色三种模式，覆盖页面、弹层、状态、焦点与标签对比度。                                                                                          |
| P7     | Windows 平台      | 待做   | 托盘驻留、通知、登录启动、文件选择/打开/路径行为及 Windows arm64/x64 打包验收。                                                                                 |
| P8     | 完整产品交付      | 待做   | 按完整需求逐条验收；更新文档、进度与发布产物，记录无法在当前机器验证的项目。                                                                                    |

## 类型化 API 方向

- `attachmentTasks.list({ groupId, includeArchived? })`、`get({ id })`、`create(input)`、`update(input)`、`setCompleted({ id, completed })`、`archive({ id })`、`restore({ id })`。
- `subtasks.list({ taskId })`、`create(input)`、`update(input)`、`delete({ id })`、`setCompleted({ id, completed })`。
- `files.chooseRootDirectory()`、`files.getRootDirectory()`、`files.setRootDirectory({ path })`、`files.addToTask({ taskId, paths })`、`files.open({ attachmentId })`、`files.openTaskFolder({ taskId })`、`files.getImagePreview({ attachmentId })`。
- `tags.list()`、`create({ name, color })`、`rename({ id, name })`、`delete({ id })`、`attachmentTasks.setTags({ taskId, tagIds })`。
- `settings.get()`、`settings.setTheme({ theme: 'system' | 'light' | 'dark' })`；保留现有登录启动与上次分组字段。
- `temporaryItems` 的系统文件拖放/粘贴只启动附件任务创建流程；不得把资料挂到临时事项。

所有 IPC 返回统一结构化结果；数据库与文件系统只由主进程访问。文件操作使用系统绝对路径，不让 renderer 直接调用 Node.js。数据库迁移按版本顺序执行，并保留既有 v1 数据。

## 验收原则

- 每个业务规则先写行为测试并确认测试失败，再实现。
- 文件操作在临时目录测试复制、重名、失败与路径约束；Markdown 测试生成内容、相对链接、外部修改隔离和越界路径拒绝；真实页面再验证系统对话框、两处拖放/粘贴、临时清单建任务和系统默认应用打开。
- macOS 与 Windows 分别验证系统托盘/关窗、通知、登录启动和路径行为；当前机器无法运行的 Windows 场景明确标为未验证，不以模拟测试代替平台验收。
- 每完成一个可独立验收的阶段后，以单独的中文提交交付，并同步更新 `docs/MVP_TODO.md`、`PROGRESS.md`、`MEMORY.md`、`docs/requirements.md` 或 `DESIGN.md`。
