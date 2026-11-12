# 附件任务网络链接资料实施计划

> **执行方式：** 使用 `executing-plans` 技能由当前执行者逐项实施。每项均按 TDD 的 RED、GREEN、REFACTOR 流程执行并单独提交。

**目标：** 在附件任务资料区支持添加、打开、编辑和删除网络链接资料，并同步导出到任务说明文件。

**架构：** 新增独立的 SQLite 链接资料表和主进程服务/API，保留现有本地文件附件模型。渲染页面将文件和链接合并成资料列表；链接变更后由主进程重写任务 Markdown，并沿用现有保存成功附带同步警告的规则。

**技术栈：** Electron IPC、TypeScript、SQLite（better-sqlite3）、React、Vitest、React Testing Library。

**设计说明：** `docs/superpowers/specs/2026-11-13-attachment-link-materials-design.md`

## 全局约束

- 所有面向用户的文字、项目文档和代码注释使用中文。
- 业务变更必须先写可观察行为测试，确认测试因功能缺失而失败，再实现最小改动。
- 本机 SQLite 是任务资料的唯一数据来源；网络链接仅允许 HTTP 和 HTTPS。
- 保留现有本地文件资料的复制、预览、打开、定位和删除行为。
- 更新 `docs/requirements.md` 和 `DESIGN.md` 以反映资料区链接行为。
- 当前目标平台是 macOS；不能执行的平台验证必须如实说明。

## 评审重点

- 空标题、空网址、畸形 URL、非 HTTP(S) 协议不能写入数据库。
- URL 中包含括号、空格、方括号或 Markdown 特殊字符时，Markdown 仍须可读且安全。
- Markdown 写入失败时链接数据保存结果仍成功，并在界面展示警告。
- 删除附件任务后其链接资料应由外键级联清理。
- 添加、编辑、删除链接时不得影响同一任务的本地文件资料。

## 文件职责

- `src/main/database.ts`：增加链接资料迁移。
- `src/main/task-links.ts`：链接资料的校验、查询、增改删服务及类型。
- `src/shared/api.ts`：公开 `taskLinks` 类型化 API。
- `src/main/ipc/index.ts`：注册链接资料 IPC，处理外部链接打开及 Markdown 同步。
- `src/main/task-markdown.ts`：把链接和备注渲染为任务说明中的资料条目。
- `src/renderer/src/App.tsx`：资料区的文件/链接入口、混合列表、链接表单和删除确认。
- `src/renderer/src/App.css`：链接资料与混合列表的紧凑样式。
- `src/main/task-links.test.ts`、`src/main/database.test.ts`、`src/main/task-markdown.test.ts`、`src/main/taskhelper-ipc.test.ts`、`src/shared/api.test.ts`、`src/renderer/src/App.test.tsx`：相应行为测试。
- `docs/requirements.md`、`DESIGN.md`：同步产品行为与页面规范。

---

### Task 1：链接资料数据模型与服务

**文件：**

- 修改：`src/main/database.ts`
- 新建：`src/main/task-links.ts`
- 修改：`src/shared/api.ts`（定义主进程服务和 renderer 共用的资料类型）
- 修改：`src/main/database.test.ts`
- 新建：`src/main/task-links.test.ts`

**接口：**

- `TaskLinkInput = { taskId: string; title: string; url: string; note?: string }`
- `TaskLink = TaskLinkInput & { id: string; note: string; createdAt: string; updatedAt: string }`
- `createTaskLinksService(database)` 提供 `list({ taskId })`、`create(input)`、`update({ id, title, url, note })`、`remove({ id })`。
- 服务结果采用项目现有 `Result<T>` 类型；标题、网址必填，协议仅支持 HTTP/HTTPS；备注缺省为空字符串。

- [ ] **步骤 1：先写迁移测试**
  - `task_links` 表存在且字段可写入。
  - `task_id` 关联附件任务；删除任务后链接资料级联删除。
- [ ] **步骤 2：运行迁移测试，确认按预期失败**
  - 运行：`npx vitest run src/main/database.test.ts`
  - 预期：新表或级联行为缺失导致断言失败。
- [ ] **步骤 3：先实现迁移，再写并运行服务行为测试**
  - 覆盖按任务查询、创建、更新、删除。
  - 覆盖空标题、空网址、无效 URL 和非 HTTP(S) 协议拒绝写入。
  - 运行：`npx vitest run src/main/task-links.test.ts`
  - 预期：服务尚不存在时失败。
- [ ] **步骤 4：实现最小服务使测试通过**
  - 插入、查询及修改只操作 `task_links`；更新时间使用 ISO 8601。
  - 不存在的任务或链接返回明确错误，不抛出未处理异常。
- [ ] **步骤 5：运行相关测试并重构**
  - 运行：`npx vitest run src/main/database.test.ts src/main/task-links.test.ts`
  - 预期：全部通过。
- [ ] **步骤 6：提交**
  - 提交信息：`新增附件任务链接资料数据服务`

### Task 2：类型化 API、IPC 与外部打开

**文件：**

- 修改：`src/shared/api.ts`
- 修改：`src/main/ipc/index.ts`
- 修改：`src/shared/api.test.ts`
- 修改：`src/main/taskhelper-ipc.test.ts`
- 修改：`src/main/task-links.ts`、`src/main/task-links.test.ts`（按链接 ID 读取链接及其所属任务）

**接口：**

- `TaskHelperApi.taskLinks.list({ taskId }): Promise<ApiResult<TaskLink[]>>`
- `TaskHelperApi.taskLinks.create(input): Promise<ApiResult<TaskLink>>`
- `TaskHelperApi.taskLinks.update(input: { id; title; url; note }): Promise<ApiResult<TaskLink>>`
- `TaskHelperApi.taskLinks.remove({ id }): Promise<ApiResult<void>>`
- `TaskHelperApi.taskLinks.open({ id }): Promise<ApiResult<void>>`
- 主进程服务增加 `get({ id }): Result<TaskLink>`，供打开链接时安全读取并校验存储地址。
- `IpcIntegrations.openExternal(url)` 注入系统默认浏览器打开能力。
- IPC 通道：`task-links:list|create|update|remove|open`。

- [ ] **步骤 1：先写共享 API 映射测试**
  - 验证每个 API 调用对应的 IPC 通道与参数。
- [ ] **步骤 2：运行并确认预期失败**
  - 运行：`npx vitest run src/shared/api.test.ts`
  - 预期：`taskLinks` API 尚不存在导致失败。
- [ ] **步骤 3：添加类型化 API 和 IPC 行为测试**
  - 通过 IPC 测试验证服务调用和打开链接调用 `shell.openExternal(url)`。
  - 打开记录不存在或操作系统打开失败时返回中文错误，不将不受信任的协议交给 shell。
- [ ] **步骤 4：运行 IPC 测试确认预期失败**
  - 运行：`npx vitest run src/main/taskhelper-ipc.test.ts`
- [ ] **步骤 5：实现最小 API/IPC 处理**
  - IPC 主进程从服务读取链接后再打开；所有输入仍由服务校验。
- [ ] **步骤 6：运行两个测试文件并重构**
  - 运行：`npx vitest run src/shared/api.test.ts src/main/taskhelper-ipc.test.ts`
  - 预期：全部通过。
- [ ] **步骤 7：提交**
  - 提交信息：`接入附件任务链接资料接口`

### Task 3：任务说明 Markdown 导出

**文件：**

- 修改：`src/main/task-markdown.ts`
- 修改：`src/main/ipc/index.ts`
- 修改：`src/main/task-markdown.test.ts`
- 修改：`src/main/taskhelper-ipc.test.ts`

**接口：**

- Markdown 渲染从 `task_links` 读取 `title`、`url`、`note`，按创建顺序输出。
- 链接标题使用 Markdown 标签转义；目标 URL 对 Markdown 易混淆字符进行编码；备注按纯文本行渲染并转义结构字符。
- IPC 创建、更新、删除成功后写任务说明；写入失败时返回保存成功并附带警告。

- [ ] **步骤 1：先写 Markdown 行为测试**
  - 链接标题、网址和备注按预期出现；多条链接稳定排序；删除后渲染不再含该链接。
  - 包含括号、空格和方括号的地址输出为有效 Markdown 目标。
- [ ] **步骤 2：运行并确认预期失败**
  - 运行：`npx vitest run src/main/task-markdown.test.ts`
  - 预期：当前导出不包含链接资料导致失败。
- [ ] **步骤 3：实现最小 Markdown 渲染与 IPC 同步**
  - 本地文件条目格式和相对路径行为不变。
  - 数据保存成功而 Markdown 写入失败时，响应仍保留成功数据并附带警告。
- [ ] **步骤 4：运行 Markdown 和 IPC 测试并重构**
  - 运行：`npx vitest run src/main/task-markdown.test.ts src/main/taskhelper-ipc.test.ts`
  - 预期：全部通过。
- [ ] **步骤 5：提交**
  - 提交信息：`将网络链接写入任务说明`

### Task 4：资料区链接管理界面和文档

**文件：**

- 修改：`src/renderer/src/App.tsx`
- 修改：`src/renderer/src/assets/main.css`（项目实际使用的主样式表）
- 修改：`src/renderer/src/App.test.tsx`
- 修改：`docs/requirements.md`
- 修改：`DESIGN.md`

**界面行为：**

- “添加资料”弹出“添加文件”和“添加网络链接”入口；文件入口复用原有选择文件流程。
- 点击“添加网络链接”打开包含标题、网址、备注的紧凑表单；编辑复用同一表单。
- 文件和链接按创建时间合并显示；链接显示标题、可访问的网址/备注文本、打开、编辑、删除操作。
- 删除链接使用确认弹窗，确认内容表明只删除本地记录和任务说明引用。
- 显示链接服务返回的保存警告和打开失败错误；新增/编辑/删除成功后刷新列表及资料总数。
- 依据现有 UI 自动化测试能力验证操作结果；再启动 Electron 页面手动检查弹窗、混合列表、键盘焦点和窄窗口长网址折行。

- [x] **步骤 1：先写界面行为测试**
  - 添加入口可选择网络链接。
  - 填写有效数据后调用创建 API、显示新链接及备注。
  - 编辑与删除分别调用对应 API；取消删除不调用删除接口。
  - 长网址完整可访问但不撑宽资料行；链接资料数量与文件数量合计。
- [x] **步骤 2：运行并确认预期失败**
  - 运行：`npx vitest run src/renderer/src/App.test.tsx`
  - 预期：新增入口和链接交互缺失导致新断言失败。
- [x] **步骤 3：实现 UI 与样式**
  - 尽量复用现有确认弹窗、API 状态和表单控件；不改变文件资料的 DOM 操作含义。
- [x] **步骤 4：运行 UI 测试、类型检查和构建**
  - 运行：`npx vitest run src/renderer/src/App.test.tsx`
  - 运行：`npm run typecheck`
  - 运行：`npm run build`
  - 预期：全部通过。
- [x] **步骤 5：同步需求和设计文档**
  - 在 `docs/requirements.md` 中记录链接资料数据、协议校验、打开/编辑/删除及 Markdown 同步规则。
  - 在 `DESIGN.md` 中记录“添加资料”入口、混合列表、链接展示与确认删除交互。
- [x] **步骤 6：完整验证与界面检查**
  - 运行：`npm test`
  - 运行：`npm run typecheck`
  - 运行：`npm run build`
  - Electron 中打开附件任务资料区，验证“添加资料 → 添加网络链接”及紧凑表单，并取消表单以避免修改现有数据；编辑、打开、删除和长网址展示由界面自动化测试覆盖。
- [x] **步骤 7：提交**
  - 提交信息：`支持附件任务添加网络链接资料`
