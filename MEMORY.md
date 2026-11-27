# 项目记忆

## 架构决策

- 桌面应用使用 Electron、TypeScript、React、Vite；构建与开发热更新采用 `electron-vite`。
- 应用对外名称统一为“时间清单”，由 `src/shared/app-name.ts` 的 `APP_NAME` 定义；窗口标题、菜单栏应用名、托盘提示、启动失败弹窗、侧边栏品牌与设置文案共用该名称，界面文案不硬编码名称。
- 开发模式下运行的仍是 `Electron.app`，主进程必须调用 `app.setName(APP_NAME)`，否则系统菜单栏显示“Electron”；打包后由 `electron-builder.yml` 的 `productName: 时间清单` 决定 `.app` 名称。
- 名称改动不涉及内部标识：`appId`（com.taskhelper.app）、SQLite 文件名（taskhelper.sqlite）、npm 包名（taskhelper）、IPC 通道与 `TaskHelperApi` 类型名保持不变，避免已有本机数据迁移；构建产物的 `artifactName` 继续使用 ASCII 的 `${name}`。
- Electron 默认按应用名推导 `userData` 目录，改名会把既有本机数据留在旧目录（表现为数据“消失”）。主进程启动时用 `app.setPath('userData', resolveUserDataPath(app.getPath('appData')))` 固定目录名为 `taskhelper`（`src/main/user-data.ts`），开发与打包共用 `~/Library/Application Support/taskhelper`，改名不会再移动数据。
- 任务元数据与提醒状态使用 SQLite，数据库文件放在 Electron `app.getPath('userData')` 返回的目录内；主进程是数据库唯一访问方。
- SQLite 驱动选用 `better-sqlite3`。渲染进程通过 `contextBridge` 暴露的类型化 API 与主进程通信，不直接暴露 `ipcRenderer`、Node.js 或数据库访问能力。
- MVP 首发 macOS；Windows、附件任务和标签在后续阶段实现。
- 最近打开的分组 ID 与已实现的开机启动偏好保存在 SQLite 设置表；开机启动不是当前 MVP 需求，分组被删除后下次启动选择第一个现存分组。
- 提醒触发记录先持久化，然后只向应用内通知列表发送刷新事件；不发送 macOS 或 Windows 系统通知，也不请求系统通知权限。
- 应用内通知列表点击由 renderer 打开对应任务；preload 不暴露操作系统通知点击事件。
- 提醒通过本机 SQLite 和应用内列表处理；开机启动实现保留，但不列入当前 MVP 验收。
- SQLite schema_migrations 按版本追加；v2 新增附件任务、一级子任务、附件元数据、全局标签及多对多关联表，不重建或丢弃 v1 临时清单数据。
- 附件任务完成状态与归档时间分开保存；只有任务自身和全部一级子任务完成后才允许归档，恢复清空父任务完成/归档状态并保留资料目录与子任务记录。
- 附件根目录路径作为设置保存在 SQLite；每个附件任务由主进程在根目录下创建带任务 ID 的独立目录。导入资料采用复制而非移动，保存相对路径与媒体类型元数据，并通过排他复制为同名文件生成新名称。
- 附件任务、子任务的列表/创建/编辑/完成/归档/恢复 API 通过共享类型、preload 与主进程 IPC 暴露。附件任务创建工作流在主进程生成 ID、创建资料目录后写入数据库，数据库创建失败时清理空目录。
- `任务说明.md` 由主进程从 SQLite 生成，是单向导出；任务、子任务、完成/归档状态或资料改变后重新写入。资料链接相对任务目录生成，拒绝绝对路径和 `..` 越界；外部修改不会导入数据库。
- 附件根目录和资料文件通过 Electron 原生选择器获取；preload 不暴露任意目录路径写入或 Node 文件系统能力。打开附件与任务目录统一由主进程的 `shell.openPath` 和 `shell.showItemInFolder` 执行。
- 拖放资料时 preload 使用 Electron `webUtils.getPathForFile` 将 DOM `File` 转成本机路径，再交给主进程复制；macOS Command+V 粘贴由主进程读取 `text/uri-list` 并通过类型化 preload/IPC 进入同一主进程文件导入服务。renderer 不直接访问文件系统。
- macOS Finder 文件复制会以 `text/uri-list` 暴露 `file:` URL；用户聚焦临时清单或资料区按 Command+V 时，通过类型化 preload/IPC 由主进程读取系统剪贴板并复制文件。Windows 继续使用 renderer 收到的原生 `ClipboardEvent.files`，需在 Windows 实机完成验收。
- 全局标签和附件任务关系使用 SQLite `tags` 与 `attachment_task_tags`；标签删除依靠关联表外键级联解除关系，不删除任务。标签名称按大小写不敏感唯一，任务可多选且可跨分组复用。
- SQLite v4 为设置增加本机主题偏好 `system | light | dark`，默认 `system`；渲染进程写入 `documentElement.dataset.theme`，系统模式通过 `prefers-color-scheme` 即时变化，人工模式使用同一套 CSS 语义令牌覆盖系统外观。
- SQLite v5 为分组、临时事项和附件任务分别增加 `sort_order`；重排 API 携带该列表完整 ID 顺序，由主进程校验后在事务中保存。新对象和恢复后的附件任务追加至活动列表末尾。
- 全局日历通过主进程 `calendar.list({ startAt, endAt })` 按左闭右开范围查询所有分组的临时事项、附件任务和附件子任务；子任务按自己的截止时间作为独立日历条目，带 `parentTaskId`/`parentTaskTitle`，归属主任务已归档时沿用归档导航，完成项由 renderer 灰显。月、周、日、年、日程、多日和多周视图均展示子任务。
- 日历不提供改期、重复或外部同步；当前 Windows 实机开发与验收按用户决定暂缓。
- 分组工作台沿用 `DESIGN.md` 的双列信息结构，同时展示临时清单与附件任务；较窄窗口改为上下排列，保证任务类型入口始终可见。
- 图片预览由主进程读取规范化后的任务目录内文件并返回 data URL；只处理已标记为图片的资料，拒绝符号链接/相对路径越界，单张预览上限 10 MB。
- SQLite v3 将提醒通知由临时事项外键改为 `(target_type, target_id)` 唯一目标，迁移时保留既有临时事项通知；临时事项、附件任务和子任务共用至多一次调度，完成/归档时显式清除记录。
- SQLite v6 为临时事项、附件任务和子任务增加独立的可空四象限字段；四象限固定为四个枚举值，未分类对象不进入看板。看板由主进程一次聚合查询三类未完成、未归档任务；象限修改由类型化接口处理，清空分类后任务离开看板但留在来源清单。
- SQLite v7 新增本机倒数日事件表，使用 `YYYY-MM-DD` 作为不带时区的公历日期；每年重复在服务层按下一次出现日期计算，非闰年的 2 月 29 日按 2 月 28 日处理。事件配色限定五种内置主题，完整 ID 顺序经主进程事务持久化。
- SQLite v8 记录专注设置、当前计时与会话历史；计时状态由主进程依据持久化绝对时间恢复，任务关联保存名称快照。SQLite v9 新增习惯计划和打卡记录，使用本机 `YYYY-MM-DD`、唯一 `(habit_id, date)` 约束；连续数按计划日计算，归档保留历史，永久删除级联清理。
- SQLite v8 新增专注时长设置、单例活动计时和会话历史。活动记录存储当前阶段、运行/暂停状态、已累计毫秒、恢复时间和绝对截止时间；主进程定时器负责窗口关闭期间的自然结算，重启时根据截止时间补结算。会话以 `session_id` 保存任务类型、ID、名称、分组和父任务快照，不对任务表建立外键。
- 全局自定义标签继续保存在 `tags`，附件任务使用既有 `attachment_task_tags`，另为临时事项和子任务使用外键级联关联表。标签服务通过带 `targetType/targetId` 的接口跨类型读取或替换关联，原附件任务接口保留兼容性。
- 渲染层样式集中在 `src/renderer/src/assets/main.css`，视觉令牌集中在 `:root`；深色模式通过 `prefers-color-scheme` 与 `:root[data-theme='dark']` 覆盖同一套令牌，不另写一套组件样式。浅色、深色与标签色必须满足 WCAG AA 对比度，勾选框等控件边界不低于 3:1。
- 字体分展示与正文两套：展示字体 `--font-display` 为自托管的 Outfit 可变字体（100–900，位于 `src/renderer/src/assets/fonts/`，SIL Open Font License 1.1），只含拉丁与数字字形，中文按字体栈自动接力系统黑体，因此不打包中文字体；正文 `--font-text` 使用系统字体栈。
- 图标由本地 `src/renderer/src/components/Icon.tsx` 提供 16px 描边图标，不引入第三方图标库；导航与行内操作一律使用图标加可见文字，不单靠图标承载关键操作。
- 品牌标识是独立的 `BrandMark` 组件（`src/renderer/src/components/BrandMark.tsx`）：一笔连续的“时波”单线图形，24×24 网格、线宽 1.7、圆头圆角；侧边栏以 18px 单色描边显示，不加底板，苔绿主色因此不再被标识占用。应用图标沿用同一图形，但改为浅色纸底承载苔绿墨迹（不是苔绿底反白图形）：深色 Dock 上底色与背景拉开约 13:1、墨迹与底色约 5.3:1（WCAG AA），解决了旧版苔绿方块在深色 Dock 上糊成一团的问题。
- 应用图标的唯一真源是矢量母版 `build/icon.svg`，由 `npm run icon:build`（`scripts/build-icon.mjs`，用 sharp 光栅化）产出 `build/icon.png`（1024）、`resources/icon.png`（512）与 `build/icon.icns`；Windows 的 `icon.ico` 仍由 electron-builder 从 PNG 生成，构建目录不保留 `icon.ico`。改动母版后必须重跑该脚本。
- 应用图标几何遵循 macOS 图标网格：1024 画布上放 824×824 圆角方块，四边各留 100px 透明，圆角为超椭圆（n=5）连续曲率，底部烘焙 28px 模糊半径、12px 向下、纯黑 50% 的投影。macOS 11–15 不会自动给第三方图标套 squircle 遮罩，圆角与透明留白必须由母版自己负责；同一套几何在 macOS 26 上也不会被套灰色底板。
- 图标资源由 `scripts/build-icon.test.ts` 守住：画布透明留白、底板落在 824×824 网格、墨迹居中且不过小、墨迹与底色对比度不低于 4.5:1、底色在深色 Dock 上对比度不低于 7:1、icns 十档尺寸均无白边残留。macOS 的 legacy `.icns` 没有明暗变体机制，单张图标必须同时适配明暗两种 Dock。
- 层级表达依赖 1px 发丝线与留白，阴影只用于弹窗、菜单、下拉和提示等浮层；常驻列表不套卡片。

## 开发约定

- 业务功能与缺陷修复始终遵循 `test-driven-development` skill：先写行为测试并确认它按预期失败，再做最小实现，通过后重构；新会话继续开发时也要遵守这套流程。
- 项目级进度和验收状态以 [`docs/MVP_TODO.md`](docs/MVP_TODO.md) 为准；产品规则以 [`docs/requirements.md`](docs/requirements.md) 为准；界面规范以 [`DESIGN.md`](DESIGN.md) 为准。
- `electron-debug` 是开发依赖，仅在开发运行时动态加载，提供应用窗口内的 DevTools 与重载快捷键。
