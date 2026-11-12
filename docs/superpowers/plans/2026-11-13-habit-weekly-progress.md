# 习惯周视图日期与打卡进度实施计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** 在习惯页七日栏标出每天的实际打卡进度，并让用户能辨认精确日期。

**Architecture:** 复用 `HabitsPage` 当前加载的习惯列表、七日日期和打卡记录，在 renderer 计算每个日期的计划数和完成数。七日栏的日期按钮内显示圆形进度指示；完整日期、数量和无计划说明通过 hover/focus 提示与无障碍名称呈现，不增加数据库字段或 IPC。

**Tech Stack:** React、TypeScript、CSS、Vitest、Testing Library、Electron。

**Spec:** `docs/superpowers/specs/2026-11-13-habit-weekly-progress-design.md`

## Global Constraints

- 日期以本机本地日历日期计算，仍采用现有 `YYYY-MM-DD` 打卡键。
- 每日分母仅计入当前显示列表中该日有计划的习惯；活动视图排除已归档习惯，归档视图按已归档列表统计。
- 当日无计划习惯时显示中性空环，不显示完成勾或 `0/0`。
- 不增加打卡心得、心情评价、数据库迁移或 API。
- 业务变更按 TDD 先写行为测试并确认失败，再实现；使用中文界面文字和文档。
- 保留当前工作区里习惯页面紧凑布局的既有未提交修改，本次提交仅包含本功能。

## Review Focus

- 计划数量随星期变化：测试不同日期分母分别为 1、2、0 时的进度。
- 已完成数量不可大于计划数量；测试当天所有已计划习惯完成后显示勾。
- 活动/归档列表隔离：测试当前视图中的习惯才参与汇总。
- 跨月日期不能只显示不明确的日号：测试提示和无障碍名称包含完整年月日。
- 无计划日不能被误判为完成：测试无环进度值、无完成勾且提示无计划。

---

### Task 1：实现七日栏日期提示与每日进度

**Files:**
- Modify: `src/renderer/src/HabitsPage.tsx`
- Test: `src/renderer/src/HabitsPage.test.tsx`
- Modify: `src/renderer/src/assets/main.css`
- Modify: `docs/requirements.md`
- Modify: `DESIGN.md`
- Modify: `docs/MVP_TODO.md`

**Interfaces:**
- Consumes: `dates: Date[]`、`visibleHabits: Habit[]`、`checkIns: HabitCheckIn[]` 和现有 `dayKey(date)`。
- Produces: 每个日期的 `plannedCount`、`completedCount`；日期按钮包含完整本地日期和进度说明；进度指示器使用 `role="progressbar"` 及 `aria-valuemin/max/now`，无计划日用中性提示代替进度条。

- [x] **Step 1: Write failing behavior tests**
  - 在 `HabitsPage.test.tsx` 为动态七日范围准备每周计划不同的习惯及其打卡记录。
  - 验证某日 1/2 显示 50% 圆环及完整年月日提示；另一日 1/1 显示完成勾；无计划日不显示勾或 0/0，提示“当天无计划习惯”。
  - 验证归档视图切换后，汇总仅按当前展示的归档习惯计算。
- [x] **Step 2: Run tests to verify RED**
  - Run: `npx vitest run src/renderer/src/HabitsPage.test.tsx`
  - Expected: 新增的日期进度行为断言失败，现有习惯页面用例保持通过。
- [x] **Step 3: Implement date progress and accessible tooltip**
  - 在 `HabitsPage.tsx` 根据日期筛选 `visibleHabits` 的计划日数，再从 `checkIns` 计算对应日期已完成数。
  - 在每个日期按钮内呈现部分完成圆环、全完成勾、无计划中性空环；`aria-label` 包含完整年月日和对应状态。
  - 使用提示元素在日期按钮 hover/focus 时展示完整日期、已完成数/计划数或无计划说明；保留日期导航、选中态与今天标识。
  - 在 `main.css` 实现圆环比例、完成勾、无计划态和适配窄窗口的 tooltip 样式。
- [x] **Step 4: Run targeted tests and refactor**
  - Run: `npx vitest run src/renderer/src/HabitsPage.test.tsx`
  - Expected: all habit page tests pass, including the varying denominator and no-plan cases.
- [x] **Step 5: Update product docs**
  - Update `docs/requirements.md`, `DESIGN.md`, and `docs/MVP_TODO.md` with the daily denominator, completion mark, neutral no-plan state, accessible date prompt, and exclusion of mood/reflection.
- [x] **Step 6: Verify and inspect in Electron**
  - Run: `npm test`, `npm run typecheck`, `npm run build`, `git diff --check`.
  - In macOS Electron, inspect the rendered week strip, full-date accessibility labels, varying daily denominators, no-plan state, and visible hover tooltip.
  - Archive-list denominator isolation is covered by its behavior test; this run did not separately inspect archive mode or a narrow Electron window.
- [x] **Step 7: Commit this feature independently**
  - Stage only this feature's component, test, CSS, docs and plan; do not include the pre-existing habit compact-layout changes.
  - Commit message: `显示习惯周打卡进度`。
