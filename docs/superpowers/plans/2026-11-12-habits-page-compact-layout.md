# 习惯页面紧凑布局实施计划

> **执行方式：** 由当前执行者按任务顺序实施；每个节点完成测试、页面检查后单独提交。

**目标：** 修复习惯创建/编辑表单未进入模态遮罩的问题，并缩小习惯页日期条、卡片和打卡点，使普通窗口可容纳更多内容。

**架构：** 保持 `HabitsPage` 现有的周条、列表/详情双栏和模态表单结构。统一表单遮罩类名至主样式定义的 `modal-backdrop`，并仅调整习惯页 CSS 尺度与响应式细节。

**技术栈：** React、TypeScript、CSS、Vitest、Testing Library、Electron。

**设计说明：** [`docs/superpowers/specs/2026-11-12-habits-page-compact-layout-design.md`](../specs/2026-11-12-habits-page-compact-layout-design.md)

## 全局约束

- 用户界面、项目文档和代码注释使用中文。
- 业务缺陷按 TDD 开发：先写回归测试并确认失败，再实现最小修复。
- 沿用 `DESIGN.md` 现有颜色、字体和边线规范；不改变习惯数据和业务规则。
- 保留窄窗口单栏布局，允许页面在内容无法容纳时滚动。

## 重点复核

- 新建习惯表单必须居中显示并遮罩页面：Task 1 回归测试验证表单位于遮罩容器中，且遮罩使用主样式定义的模态类。
- 编辑习惯表单必须使用相同遮罩：Task 1 测试验证编辑入口继续渲染模态对话框。
- 窄窗口仍可访问所有习惯和详情：Task 2 使用 Electron 页面检查窄视口下列表/详情改单列并可滚动。
- 压缩布局不能损害日期与打卡操作：Task 2 使用现有习惯交互测试并在页面上检查日期选择和打卡按钮。
- 深浅主题下卡片和日期选中状态仍可辨认：Task 2 在 Electron 中检查现有主题语义色和边线。

---

### 任务 1：恢复习惯表单模态遮罩

**文件：**

- 修改：`src/renderer/src/HabitsPage.tsx`
- 测试：`src/renderer/src/HabitsPage.test.tsx`
- 修改：`src/renderer/src/assets/main.css`（如需要，仅为习惯遮罩补充与通用模态一致的细节）

**接口：**

- 消费：现有 `dialog` 状态和 `.modal-backdrop`、`.dialog` 样式。
- 产出：创建和编辑表单均通过同一模态遮罩呈现，业务 API 不变。

- [x] **步骤 1：先写失败测试**
  - 新建入口打开后，断言 `role="dialog"` 存在于 `role="presentation"` 遮罩内，遮罩类与全局模态规范一致。
  - 编辑入口复用同一遮罩并展示“编辑习惯”。
- [x] **步骤 2：运行定向测试确认失败**
  - 运行：`npx vitest run src/renderer/src/HabitsPage.test.tsx`
  - 预期：新增测试因实际使用 `.dialog-backdrop` 而不符合 `.modal-backdrop` 结构失败。
- [x] **步骤 3：最小修复**
  - 将 `HabitsPage.tsx` 遮罩类改为 `modal-backdrop`；确认背景点击关闭行为保留。
- [x] **步骤 4：运行定向测试确认通过**
  - 运行：`npx vitest run src/renderer/src/HabitsPage.test.tsx`
- [x] **步骤 5：提交**
  - 提交信息：`修复习惯表单未显示为模态弹窗`

### 任务 2：压缩习惯页布局并同步设计文档

**文件：**

- 修改：`src/renderer/src/assets/main.css`
- 修改：`DESIGN.md`
- 修改：`docs/requirements.md`
- 测试：`src/renderer/src/HabitsPage.test.tsx`（若现有交互覆盖不足，再添加视口/布局行为测试）

**接口：**

- 消费：Task 1 的模态结构；现有日期选择、打卡、排序和详情交互。
- 产出：更紧凑的周条及卡片；在窄窗口下保留可滚动单栏布局。

- [x] **步骤 1：建立布局回归检查**
  - 在现有测试中确认七日导航、打卡点和详情区可访问；必要时补上对应测试。
- [x] **步骤 2：运行相关测试确认基线**
  - 运行：`npx vitest run src/renderer/src/HabitsPage.test.tsx`
- [x] **步骤 3：调整习惯页 CSS**
  - 缩小 `.habit-week` 的内边距和外边距；周日期单元格高度从 `70px` 调为约 `54px`。
  - 卡片内边距从 `12px` 调为约 `8px`，图标从 `38px` 调为约 `30px`，打卡点从 `25px` 调为约 `21px`，并收紧间距。
  - 保留现有双栏比例和 `900px` 单栏断点；避免为压缩而隐藏必要操作。
- [x] **步骤 4：同步文档**
  - 更新 `DESIGN.md` 与 `docs/requirements.md`，记录紧凑周条、列表/详情布局及窄窗口滚动行为。
- [x] **步骤 5：运行定向测试、类型检查和构建**
  - 运行：`npx vitest run src/renderer/src/HabitsPage.test.tsx`
  - 运行：`npm run typecheck`
  - 运行：`npm run build`
- [ ] **步骤 6：在 Electron 页面检查**（当前环境未提供 Electron 页面控制工具，尚未完成手动页面检查）
  - 检查普通窗口下周条和列表密度、创建/编辑遮罩及打卡交互。
  - 检查窄窗口下页面滚动和单栏列表/详情访问。
- [ ] **步骤 7：提交**
  - 提交信息：`压缩习惯页面布局并同步设计规范`

## 自检结果

- 设计说明中模态遮罩修复、控件紧凑化、双栏保留、窄窗口单栏滚动和文档同步均已映射到任务。
- 两个提交节点各自包含回归验证；没有引入新依赖或改变业务 API。
- 页面检查覆盖普通窗口、窄窗口、表单和打卡交互；未改变习惯数据模型。
