# 通知未读与单条清除实施计划

> **执行说明：** 按项目 TDD 约定逐项完成 RED、GREEN、REFACTOR；每个可独立验收节点验证后单独提交。

**目标：** 为临时事项、附件任务和子任务提供各自独立的提醒通知，支持单条清除、点击后标为已读及侧栏未读数气泡。

**架构：** 保留现有每个对象一个 `reminderAt` 和按 `(target_type, target_id)` 防止重复触发的模型。在通知记录增加已读与清除时间，由主进程服务提供列表、未读计数、单条已读和单条清除；渲染进程同步维护列表行状态与导航气泡。

**技术栈：** Electron、TypeScript、React、better-sqlite3、Vitest、Testing Library。

**设计说明：** `docs/superpowers/specs/2026-11-18-notification-unread-and-dismissal-design.md`

## 全局约束

- 每个临时事项、附件主任务和子任务分别设置一个提醒，提醒通知互不合并。
- 新通知未读；只有点击通知并打开对应任务才将其标为已读。
- 单条清除只隐藏该通知并保留触发去重状态；不提供批量清除或手动标记已读。
- 任务完成时按现有规则移除其通知；不使用系统通知。
- 界面与文档使用中文，状态保存在本机 SQLite。

## 重点审查

- 子任务与父附件任务同时到期时两条记录都出现：由提醒服务测试覆盖。
- 清除后应用刷新或重启不重新生成通知：由调度器测试覆盖。
- 点击一条通知只清除该条未读状态：由渲染测试覆盖。
- 未读数只统计未清除通知，已读与清除不会残留计数：由服务与渲染测试覆盖。
- 从旧数据库升级后原通知仍显示为未读：由数据库迁移测试覆盖。

## 文件职责

- `src/main/database.ts`：通知状态字段迁移。
- `src/main/reminders.ts`：通知查询、未读计数、已读和清除行为，以及独立提醒记录。
- `src/shared/api.ts`：类型化 preload API。
- `src/main/ipc/index.ts`：提醒 IPC 注册。
- `src/main/reminders.test.ts`、`src/main/database.test.ts`、`src/shared/api.test.ts`：数据、迁移和接口行为测试。
- `src/renderer/src/App.tsx`：加载未读数、点击标已读、单条清除及导航气泡。
- `src/renderer/src/App.test.tsx`：通知列表与未读气泡交互测试。
- `src/renderer/src/assets/main.css`：未读状态、清除按钮及侧栏气泡样式。
- `docs/requirements.md`、`DESIGN.md`：同步产品行为与视觉规范。

### Task 1: 通知状态与主进程接口

**接口：** `ReminderService` 提供 `listNotifications()`、`getUnreadCount()`、`markNotificationRead({ id })`、`dismissNotification({ id })`。记录状态分别通过 `read_at`、`dismissed_at` 表示；清除保留触发记录。

- [x] 先写服务测试：同一附件父任务和两个子任务各自触发；临时事项彼此独立；新通知未读；单条已读/清除互不影响；清除后调度刷新不会重建通知。
- [x] 运行 `npm test -- src/main/reminders.test.ts`，确认新行为按预期失败。
- [x] 写数据库迁移测试：升级旧版通知表后原提醒记录保留且未读未清除。
- [x] 运行 `npm test -- src/main/database.test.ts`，确认迁移测试失败于缺少状态字段。
- [x] 实现迁移与提醒服务最小逻辑，保留按目标类型和 ID 去重。
- [x] 运行上述两组测试并确认通过。
- [x] 提交节点：`实现通知独立状态与主进程接口`（`d2eaead`）。

### Task 2: preload 与 IPC

- [x] 先为类型化 preload 测试补充未读数、标已读、单条清除调用及参数断言。
- [x] 运行 `npm test -- src/shared/api.test.ts`，确认接口缺失导致失败。
- [x] 在 `src/shared/api.ts` 定义接口，在 `src/main/ipc/index.ts` 注册对应处理器；每次状态变化发出通知列表更新事件。
- [x] 运行 preload 测试与类型检查确认通过。
- [x] 提交节点：`接入通知状态 IPC 接口`（`fbecd2b`）。

### Task 3: 通知列表与侧栏未读气泡

- [x] 先写渲染测试：新通知在侧栏显示未读数与列表行标识；点击一条只将该条标已读并打开对象；单条清除只移除选中行；列表和计数随变化事件更新。
- [x] 运行 `npm test -- src/renderer/src/App.test.tsx`，确认新交互失败。
- [x] 实现初始化及事件刷新、点击后的已读调用、单条清除按钮、未读标识和侧栏数字气泡。
- [x] 运行渲染测试并确认通过。
- [x] 同步更新 `docs/requirements.md`、`DESIGN.md`。
- [x] 运行全量测试、类型检查和构建；在 Electron 页面检查气泡与通知操作。
- [x] 补充数据库关闭重开后的已清除通知不重建测试。
- [x] 提交节点：`支持通知未读提示与单条清除`。

## 验收方式

- `npm test`
- `npm run typecheck`
- `npm run build`
- 在 Electron 中触发多条提醒，检查侧栏计数、行级未读状态、逐条打开和逐条清除。
