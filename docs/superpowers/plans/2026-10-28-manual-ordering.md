# 手动排序实施计划

> **For agentic workers:** 按此计划逐项执行；每项先写失败测试，再实现最小行为并验证。每完成一项可独立验收的内容，单独使用中文提交。

**目标：** 让分组、临时事项和附件任务分别支持可持久保存的拖拽排序及键盘顺序调整。

**架构：** 主进程 SQLite 保存三个独立列表的 `sort_order`。服务层负责精确校验并在事务中重排；类型化 preload/IPC API 接受完整目标 ID 列表。renderer 使用现有列表和导航结构提供拖拽及键盘按钮。

**技术栈：** Electron、TypeScript、React、better-sqlite3、Vitest、Testing Library。

## 全局约束

- 业务数据只由主进程 SQLite 管理，渲染进程只使用类型化 preload/IPC API。
- 中文界面、文档和代码注释；标识符及 IPC 通道按现有英文命名惯例。
- 先写会失败的行为测试并观察预期失败，再写最小实现；最后运行完整测试、类型检查、lint 和构建。
- 分组、临时事项列和附件任务列各自独立排序；不跨列混排。
- 归档附件任务不参与工作台排序；完成态但未归档的事项和任务仍可排序。
- 当前交付范围为 macOS；Windows 按用户决定暂缓。

---

## 文件与职责

- `src/main/database.ts`：SQLite v5 迁移，为三类可排序对象增加并填充 `sort_order`。
- `src/main/database.test.ts`：旧 v4 数据库升级后保留原列表顺序。
- `src/main/groups.ts`、`src/main/groups.test.ts`：分组列表排序、创建追加和分组重排校验。
- `src/main/temporary-items.ts`、`src/main/temporary-items.test.ts`：组内临时事项重排。
- `src/main/attachment-tasks.ts`、`src/main/attachment-tasks.test.ts`：组内未归档附件任务重排。
- `src/main/attachment-workflow.ts`、`src/main/attachment-workflow.test.ts`：工作流透传附件任务重排能力。
- `src/main/ipc/groups.ts`、`src/main/ipc/index.ts`、`src/main/groups-ipc.test.ts`、`src/main/taskhelper-ipc.test.ts`：IPC 通道与集成验证。
- `src/shared/api.ts`、`src/shared/api.test.ts`、`src/preload/index.ts`：renderer 可用的类型化重排 API。
- `src/renderer/src/App.tsx`、`src/renderer/src/App.test.tsx`、`src/renderer/src/assets/main.css`：分组、事项、附件任务拖拽及键盘顺序操作。

## 任务 1：数据库 v5 迁移与旧顺序保留

**文件：** 修改 `src/main/database.test.ts`、`src/main/database.ts`。

### 步骤 1：写 v4 升级失败测试

在 `database.test.ts` 建立 v4 fixture：按当前 v1 至 v4 schema 建表，创建 `created_at` 顺序与截止时间顺序不同的两组临时数据、两个附件任务，再打开 `createAppDatabase(filename)`。断言迁移版本为 `[1, 2, 3, 4, 5]`；迁移后分组顺序按 `created_at, id`，临时事项和附件任务分别按 `due_at, created_at, id`，已有 ID 和数据字段保持不变。

### 步骤 2：运行迁移测试观察失败

运行：`npm run test -- src/main/database.test.ts`

预期：v5 版本及 `sort_order` 断言失败，证明迁移尚未实现。

### 步骤 3：实现 v5 迁移

在 `createAppDatabase` 的版本 4 迁移之后新增事务：给 `groups`、`temporary_items`、`attachment_tasks` 增加 `INTEGER NOT NULL DEFAULT 0` 的 `sort_order`；按各自原始列表顺序逐行写入从 0 开始的顺序；写入 schema migration 5。迁移排序使用：

```sql
SELECT id FROM groups ORDER BY created_at, id;
SELECT id FROM temporary_items WHERE group_id = ? ORDER BY due_at, created_at, id;
SELECT id FROM attachment_tasks WHERE group_id = ? ORDER BY due_at, created_at, id;
```

填充每个列表时使用参数化更新：`UPDATE <table> SET sort_order = ? WHERE id = ?`；表名只从以上固定的三种实现分支取值，不接收外部输入。

### 步骤 4：验证迁移通过并提交

运行：`npm run test -- src/main/database.test.ts`

预期：数据库测试通过，旧记录顺序保持。提交信息：`增加手动排序数据库迁移`。

## 任务 2：分组重排服务

**文件：** 修改 `src/main/groups.ts`、`src/main/groups.test.ts`、`src/main/ipc/groups.ts`、`src/main/groups-ipc.test.ts`。

### 步骤 1：写分组行为测试

新增测试：创建三个分组后调用 `reorder({ orderedIds: [第三组, 第一组, 第二组] })`，`list()` 返回相同次序；新增分组出现在末尾；缺少 ID、重复 ID、未知 ID 都返回 `VALIDATION` 且原顺序不变。

```ts
it('按提供的完整 ID 列表重排分组并持久返回新顺序', () => {
  const groups = createGroupService(database)
  const first = groups.create({ name: '工作' })
  const second = groups.create({ name: '生活' })
  const third = groups.create({ name: '学习' })
  if (!first.ok || !second.ok || !third.ok) throw new Error('测试分组创建失败')

  expect(groups.reorder({ orderedIds: [third.data.id, first.data.id, second.data.id] })).toEqual({
    ok: true,
    data: undefined
  })
  expect(groups.list()).toMatchObject({
    ok: true,
    data: [{ id: third.data.id }, { id: first.data.id }, { id: second.data.id }]
  })
})
```

### 步骤 2：运行分组测试观察失败

运行：`npm run test -- src/main/groups.test.ts`

预期：`reorder` 不存在，测试失败。

### 步骤 3：实现分组重排

在 `GroupService` 增加 `reorder(input: { orderedIds: string[] }): Result<void>`。实现中验证数组、无重复 ID、ID 数量和数据库分组数量相同、ID 集合完全匹配；在 SQLite transaction 中按数组下标更新 `sort_order`。`list()` 改为 `ORDER BY sort_order, created_at, id`，`create()` 将新组放在当前最大 `sort_order + 1`。

### 步骤 4：为 IPC 写失败测试并实现

在 `groups-ipc.test.ts` 注册 handler 后调用 `groups:reorder`，验证顺序被更新；给未知分组 ID 验证结构化错误。随后在 `src/main/ipc/groups.ts` 注册 `groups:reorder` 并委托 service。

### 步骤 5：验证并提交

运行：`npm run test -- src/main/groups.test.ts src/main/groups-ipc.test.ts`

预期：服务和 IPC 测试通过。提交信息：`支持分组顺序持久调整`。

## 任务 3：临时事项重排服务

**文件：** 修改 `src/main/temporary-items.ts`、`src/main/temporary-items.test.ts`、`src/main/ipc/index.ts`、`src/main/taskhelper-ipc.test.ts`。

### 步骤 1：写事项重排测试

为同一分组创建三个截止时间不同的事项；按另一个完整 ID 顺序重排后断言 `list({ groupId })` 严格返回该顺序。另验证已完成事项可被重排；缺项、重复 ID、跨组 ID 不改变原顺序并返回结构化校验错误。

### 步骤 2：运行事项测试观察失败

运行：`npm run test -- src/main/temporary-items.test.ts`

预期：`reorder` 不存在且现有查询按截止时间排序，新增断言失败。

### 步骤 3：实现临时事项重排

增加 `reorder(input: { groupId: string; orderedIds: string[] }): Result<void>`。验证分组存在、目标 ID 集合恰好等于该组全部临时事项（包括已完成事项）；使用事务按 ID 数组顺序写 `sort_order`。`list()` 改为 `ORDER BY sort_order, due_at, created_at, id`。`create()` 使用该组最大 `sort_order + 1`。

### 步骤 4：添加 IPC 并运行集成测试

在 `src/main/ipc/index.ts` 注册 `temporary-items:reorder`，输入类型为 `{ groupId: string; orderedIds: string[] }`。在 `taskhelper-ipc.test.ts` 从 preload API 调用并断言列表次序变化和跨组输入失败。

运行：`npm run test -- src/main/temporary-items.test.ts src/main/taskhelper-ipc.test.ts`

预期：目标测试通过。提交信息：`支持临时事项顺序调整`。

## 任务 4：附件任务重排服务

**文件：** 修改 `src/main/attachment-tasks.ts`、`src/main/attachment-tasks.test.ts`、`src/main/attachment-workflow.ts`、`src/main/attachment-workflow.test.ts`、`src/main/ipc/index.ts`、`src/main/taskhelper-ipc.test.ts`。

### 步骤 1：写附件任务重排测试

同一组创建三个截止时间不同的附件任务，完成其中一个但不归档；按目标 ID 顺序重排，并断言默认 `list({ groupId })` 返回目标顺序，`includeArchived: true` 的归档读取不被此排序接口改变。验证缺项、重复、跨组和已归档任务 ID 会拒绝且列表顺序保持。

### 步骤 2：运行附件任务测试观察失败

运行：`npm run test -- src/main/attachment-tasks.test.ts`

预期：服务缺少重排方法，新增行为失败。

### 步骤 3：实现附件任务重排

新增 `reorder(input: { groupId: string; orderedIds: string[] }): Result<void>`，目标集合仅为该组 `archived_at IS NULL` 的附件任务；事务写入连续的 `sort_order`。`list()` 默认按 `sort_order, due_at, created_at, id` 排序；`create()` 追加在未归档任务末尾；`restore()` 将恢复的任务放在当前组未归档列表末尾，避免沿用陈旧位置。`AttachmentWorkflow` 增加同名方法并透传给 task service。

### 步骤 4：接入 IPC 并验证

在 `attachment-workflow.test.ts` 验证 `reorder()` 透传参数和结果；注册 `attachment-tasks:reorder`，在主进程集成测试从 `window.taskHelper.attachmentTasks.reorder()` 调用，验证成功及跨组失败。

运行：`npm run test -- src/main/attachment-tasks.test.ts src/main/taskhelper-ipc.test.ts`

预期：目标测试通过。提交信息：`支持附件任务顺序调整`。

## 任务 5：类型化 API 与 renderer 重排交互

**文件：** 修改 `src/shared/api.ts`、`src/shared/api.test.ts`、`src/preload/index.ts`、`src/preload/index.d.ts`、`src/renderer/src/App.tsx`、`src/renderer/src/App.test.tsx`、`src/renderer/src/assets/main.css`。

### 步骤 1：为公开 API 写失败测试

在 `api.test.ts` 验证 `groups.reorder`、`temporaryItems.reorder`、`attachmentTasks.reorder` 分别调用通道 `groups:reorder`、`temporary-items:reorder`、`attachment-tasks:reorder` 并原样传递参数。

### 步骤 2：运行 API 测试观察失败

运行：`npm run test -- src/shared/api.test.ts`

预期：三个 API 缺失，测试失败。

### 步骤 3：实现共享 API

在 `TaskHelperApi` 增加：

```ts
groups: { reorder(input: { orderedIds: string[] }): Promise<ApiResult<void>> }
temporaryItems: {
  reorder(input: { groupId: string; orderedIds: string[] }): Promise<ApiResult<void>>
}
attachmentTasks: {
  reorder(input: { groupId: string; orderedIds: string[] }): Promise<ApiResult<void>>
}
```

在 `createTaskHelperApi` 中分别映射到上述 IPC 通道；`preload/index.ts` 使用此 factory 暴露，无需增加非类型化入口。

### 步骤 4：为侧边栏拖拽和键盘调整写界面测试

在 `App.test.tsx` 写测试：拖动两个分组后 API 收到新完整顺序；使用“上移分组”按钮调整后显示新顺序；API 返回失败时显示错误且列表保持旧序。

### 步骤 5：实现分组操作

给每个分组行加可拖拽标识、`onDragStart/onDragOver/onDrop` 处理和“上移分组/下移分组”可访问按钮。拖放结束后以完整 `orderedIds` 调用 `groups.reorder`；成功时更新 state，失败时重新读取分组。键盘按钮使用同一函数。

### 步骤 6：为两列任务写界面测试

分别验证事项与附件任务拖放/键盘调整调用对应 API；两列仍独立；成功后排序即时更新；失败后恢复旧列表。文件拖放到临时清单的新附件任务处理仍需正常工作。

### 步骤 7：实现两列操作并验证

在 `App.tsx` 为 `orderedItems` 和 `attachmentTasks` 增加独立重排处理和可访问上移/下移按钮。避免把文件拖放交互误识别为行排序：只有任务行拖拽句柄启动排序，列容器原有文件 drop/paste 行为保持不变。更新 CSS 的拖拽中、放置目标和键盘焦点状态。

运行：`npm run test -- src/renderer/src/App.test.tsx src/shared/api.test.ts`

预期：renderer 和 API 测试通过。提交信息：`加入分组和事项拖拽排序`。

## 任务 6：排序全量验证与真实页面验收

### 步骤 1：验证全量自动化检查

运行：`npm run test -- --reporter=dot`、`npm run typecheck`、`npm run lint -- --quiet`、`npm run build`。

预期：所有测试、类型检查、lint 和生产构建通过。

### 步骤 2：macOS 真页面验收

以隔离 `userData` 启动当前源码应用，拖拽分组和两列任务、用键盘上移/下移各一项，重启后确认顺序持久；确认文件拖入临时清单仍能新建附件任务。出现偏差时先增加对应失败回归测试，再修复。

### 步骤 3：记录与提交

更新 `docs/MVP_TODO.md` 和 `PROGRESS.md` 的排序验收证据，运行 `git diff --check`。提交信息：`验收手动排序并记录进度`。

