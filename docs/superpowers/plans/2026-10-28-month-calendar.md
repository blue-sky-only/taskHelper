# 全局月历视图实施计划

> **For agentic workers:** 按此计划逐项执行；每项先写失败测试，再实现最小行为并验证。每完成一项可独立验收的内容，单独使用中文提交。

**目标：** 新增 macOS 全局月历，按截止日期汇总所有分组的临时事项和附件任务，并将所有已完成任务（包括已归档附件任务）置灰显示。

**架构：** 主进程新增按半开时间范围查询的日历服务，日期比较采用 SQLite 时间函数；类型化 IPC 返回包含分组、任务种类、截止、完成与归档状态的条目。renderer 新增月份网格、月份导航和任务跳转，后续视图扩展沿用同一数据 API。

**技术栈：** Electron、TypeScript、React、better-sqlite3、Vitest、Testing Library。

## 全局约束

- 月历查询所有分组的临时事项和附件任务；已归档附件任务仍显示。
- 已完成的任务使用灰色完成态；未完成任务维持正常显示。
- 月历日期按本机时区生成，数据库时间范围按实际时间比较，不使用带偏移 ISO 字符串的词典序比较。
- 首次交付只有月视图、上月/下月和“今天”；完整视图仍是后续目标。
- 不在日历中单独展示子任务，不实现拖拽改期、重复任务和外部同步。
- 点击未归档任务打开对应事项/任务；点击已归档附件任务进入归档附件任务视图并定位该项；空白日期点击不创建任务。
- 中文用户界面；Windows 按用户决定暂缓。
- 主进程 SQLite 是唯一数据来源；renderer 通过 preload/IPC 访问。

---

## 文件与职责

- 新建 `src/main/calendar.ts`、`src/main/calendar.test.ts`：全局日期范围查询和条目类型转换。
- 修改 `src/main/ipc/index.ts`、`src/main/taskhelper-ipc.test.ts`：注册及覆盖日历 IPC。
- 修改 `src/shared/api.ts`、`src/shared/api.test.ts`、`src/preload/index.ts`、`src/preload/index.d.ts`：暴露类型化日历 API。
- 修改 `src/renderer/src/App.tsx`、`src/renderer/src/App.test.tsx`、`src/renderer/src/assets/main.css`：全局入口、月网格、导航、事件展示和路由。
- 修改 `docs/requirements.md`、`DESIGN.md`、`docs/MVP_TODO.md`、`PROGRESS.md`：同步已批准的功能范围和验收状态。

## 任务 1：日历服务范围查询

**文件：** 新建 `src/main/calendar.ts`、`src/main/calendar.test.ts`。

### 步骤 1：写范围与状态行为测试

创建两组数据，包含临时事项、已完成临时事项、普通附件任务、已完成附件任务和已归档附件任务；再创建一个截止时间等于 `endAt` 的边界任务和一个子任务。调用 `calendar.list({ startAt, endAt })`，断言包括所有分组的两类任务，已完成和已归档任务都有 `completedAt`/`archivedAt` 且仍返回，子任务不返回，`startAt` 包含而 `endAt` 排除。

另写时区测试：存入 `2026-10-31T23:30:00-02:00`，以等价 UTC 范围查询时仍匹配，证明 SQL 比较用实际时间值。

### 步骤 2：运行测试观察失败

运行：`npm run test -- src/main/calendar.test.ts`

预期：因模块和服务不存在而失败。

### 步骤 3：实现日历服务类型和接口

定义：

```ts
export interface CalendarEntry {
  id: string
  groupId: string
  groupName: string
  title: string
  kind: 'temporaryItem' | 'attachmentTask'
  dueAt: string
  completedAt: string | null
  archivedAt: string | null
}

export interface CalendarService {
  list(input: { startAt: string; endAt: string }): Result<CalendarEntry[]>
}
```

校验 `startAt`、`endAt` 是有效 ISO 日期时间且开始早于结束；无效参数返回 `VALIDATION`。使用 SQLite `julianday(due_at) >= julianday(?) AND julianday(due_at) < julianday(?)`，分别查询 `temporary_items` 和 `attachment_tasks` 并联接 `groups`；查询所有已归档和未归档附件任务，不读取 `attachment_subtasks`。两类数据转换为 `CalendarEntry`，按截止时刻、组名和标题稳定排序。

### 步骤 4：运行服务测试观察通过

运行：`npm run test -- src/main/calendar.test.ts`

预期：所有范围、时区和状态测试通过。提交信息：`增加全局月历数据服务`。

## 任务 2：类型化 API 与 IPC

**文件：** 修改 `src/shared/api.ts`、`src/shared/api.test.ts`、`src/preload/index.ts`、`src/preload/index.d.ts`、`src/main/ipc/index.ts`、`src/main/taskhelper-ipc.test.ts`。

### 步骤 1：写共享 API 测试

在 `api.test.ts` 验证 `calendar.list({ startAt, endAt })` 调用 `calendar:list` 并原样返回 `ApiResult<CalendarEntry[]>`。

### 步骤 2：运行 API 测试观察失败

运行：`npm run test -- src/shared/api.test.ts`

预期：`calendar` API 未定义，测试失败。

### 步骤 3：实现 preload 与共享 API

在 `TaskHelperApi` 中增加：

```ts
calendar: {
  list(input: { startAt: string; endAt: string }): Promise<ApiResult<CalendarEntry[]>>
}
```

在 `createTaskHelperApi` 中映射到 `calendar:list`；preload 继续只暴露此类型化 factory 创建的 API。

### 步骤 4：写 IPC 集成测试并观察失败

在 `taskhelper-ipc.test.ts` 通过 preload API 查询范围并断言返回两类任务、分组名和归档状态；无效时间范围返回 `VALIDATION`。

### 步骤 5：实现 IPC 并验证

在 `registerTaskHelperIpcHandlers` 中创建 `createCalendarService(database)` 并注册 `calendar:list`。运行：`npm run test -- src/shared/api.test.ts src/main/taskhelper-ipc.test.ts src/main/calendar.test.ts`。

预期：服务、IPC、API 测试通过。提交信息：`接入月历范围查询接口`。

## 任务 3：月份日期逻辑与入口

**文件：** 修改 `src/renderer/src/App.tsx`、`src/renderer/src/App.test.tsx`。

### 步骤 1：写月份导航和范围测试

测试当前月标题、上月/下月切换、“今天”回到系统当前月份；测试月份范围使用本机时区的月初到下月月初，且结束边界为不包含；测试切换月份后 API 按新范围重新请求。

### 步骤 2：运行 UI 测试观察失败

运行：`npm run test -- src/renderer/src/App.test.tsx`

预期：日历入口和月份视图不存在，新增测试失败。

### 步骤 3：添加可见网格范围 helper 与视图状态

在 `App.tsx` 内实现明确的纯 helper `getMonthGridRange(date: Date): { startAt: string; endAt: string }`：以周日为每周首日，从当月 1 日向前退到最近周日作为网格首日，网格结束时间为首日之后 42 天；返回本机时区下两个边界的 ISO 字符串。视图联合类型增加 `'calendar'`，月份状态以 `Date` 保存；进入日历或点击导航时调用 `api.calendar.list(range)`。

### 步骤 4：加入全局入口和导航测试

在现有全局导航加入“日历”入口；测试点击后进入日历，月份标题和导航按钮可访问，`aria-label` 使用中文。

### 步骤 5：实现入口和月导航

将导航按钮接入 calendar view，添加当月显示、`上个月`、`下个月`、`今天`按钮。切换月份时清除旧错误并加载新范围；离开日历再返回沿用当次会话的月份状态。

## 任务 4：月网格与任务条目交互

**文件：** 修改 `src/renderer/src/App.tsx`、`src/renderer/src/App.test.tsx`、`src/renderer/src/assets/main.css`。

### 步骤 1：写网格和完成样式测试

对固定月份数据断言月网格为周日开周的 42 个日期格、相邻月份可见日期也可显示任务、任务按本机日期落入对应日格、同名任务显示分组名；对 `completedAt !== null` 的临时事项和附件任务断言具有完成态 class 和可访问文案；对 `archivedAt !== null` 的附件任务断言仍显示且为灰色。

### 步骤 2：运行 UI 测试观察失败

运行：`npm run test -- src/renderer/src/App.test.tsx`

预期：月网格及任务条目不存在，新增测试失败。

### 步骤 3：实现自然月网格

按 `getMonthGridRange` 渲染固定 6 行、7 列的日期网格；API 查询完整可见日期范围，每个任务依据 `new Date(entry.dueAt)` 的本机年月日归入单元格。任务条目显示分组名与标题，已完成条目添加 `is-complete` 状态，不用颜色作为唯一状态说明。

### 步骤 4：实现任务跳转行为

点击未归档临时事项时选中所属分组并打开该事项编辑对话框；点击未归档附件任务时选中所属分组并打开任务详情。点击已归档附件任务切换到归档页、选择“附件任务”类型、载入对应分组过滤并将目标条目滚动到可视区。空日期点击不触发创建流程。

### 步骤 5：实现样式并通过行为测试

在 `main.css` 中使用现有颜色、间距、边框变量实现月份网格、日期单元格、任务条目和灰色完成态；补上窄窗口滚动和键盘焦点样式。

运行：`npm run test -- src/renderer/src/App.test.tsx`

预期：月网格、状态和跳转测试通过。提交信息：`实现全局月历月视图`。

## 任务 5：需求、设计与全量验收

### 步骤 1：同步需求文档

在 `docs/requirements.md` 中增加已批准的手动排序和月历需求：所有分组与两种任务类型、完成项灰显包括已归档附件任务、月视图首发和未来完整视图；标明没有改期和外部同步。

### 步骤 2：同步界面文档

在 `DESIGN.md` 中增加全局日历入口、月历导航、日期网格和已完成灰显规范；补充分组与两列任务的拖拽及键盘重排状态。

### 步骤 3：运行完整质量检查

运行：`npm run test -- --reporter=dot`、`npm run typecheck`、`npm run lint -- --quiet`、`npm run build`。

预期：所有自动化检查通过；失败时修复导致问题的代码并重跑对应与全量检查。

### 步骤 4：macOS 真实页面验收

使用隔离 `userData` 启动当前源码应用：验证当月日历、月份导航、“今天”、跨分组两类任务、灰色已完成和已归档附件任务、点击任务跳转、点击空白日期不创建。确认控制台无错误。

### 步骤 5：更新进度并提交

在 `docs/MVP_TODO.md`、`PROGRESS.md` 中记录真实验收和未来完整视图；运行 `git diff --check`。提交信息：`验收全局月历并记录进度`。

