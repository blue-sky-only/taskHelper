# 倒数日、专注计时与习惯打卡设计

**状态：** P11 倒数日、P12 专注、P13 习惯均已交付并通过 macOS 页面验收
**目标平台：** macOS
**数据范围：** 本机 SQLite；不引入账号、云同步或 Windows 验收

## 背景与目标

TaskHelper 已有任务工作台、全局标签、四象限和多视图日历。用户希望重新设计另外三个独立入口：倒数日、番茄专注和习惯打卡。三个入口沿用现有 Electron 主进程独占 SQLite、类型化 preload/IPC、中文界面、系统主题和语义颜色令牌。

参考滴答清单公开帮助说明与用户提供的截图，抽取其用途和交互，不复制品牌资产或像素布局：倒数日以事件卡片和日期差为中心；专注计时关联任务并回顾专注记录；习惯以周日期条、按时段分组的习惯卡和连续记录为中心。

## 产品规则

### 倒数日

- 在侧边栏增加“倒数日”入口；提供卡片视图和新建、编辑、删除操作。
- 每个事件包含名称、目标日期、是否每年重复、备注、卡片配色和持久排序。
- 非重复事件按本机日历日期计算距离：未来显示“还有 N 天”，当天显示“今天”，过去显示“已过 N 天”。不因时区或夏令时将日期前后挪动。
- 每年重复事件计算下一次出现日期，并显示“还有 N 天”；目标日期为 2 月 29 日的事件在非闰年按 2 月 28 日处理。
- 卡片至少显示名称、日期差和目标日期；提供五种内置低饱和纯色/渐变主题，文字对比度符合当前明暗主题。MVP 不支持上传背景图、系统节日数据库或自定义重复规则。
- 删除前二次确认；重启后保留事件与排序。

### 番茄专注

- 在侧边栏增加“专注”入口。页面分为待专注任务、当前计时和专注统计/历史三个区域；较窄窗口折叠为上下布局。
- 计时可以关联临时事项、附件任务或子任务，也可以不关联任务。关联任务删除后，专注历史保留任务名称快照。
- 默认专注 25 分钟、短休息 5 分钟；用户可在页面设置专注和短休息分钟数（分别限制为 1–180 与 1–60）。MVP 不自动循环长休息。
- 开始、暂停、继续、结束均持久保存。计时依据主进程持久化的开始/结束时间计算，不依赖 renderer 轮询累计；应用重启后恢复运行状态并按实际经过时间校正。
- 专注自然结束后记录一次完成会话并显示应用内提示；不调用 macOS 通知、不播放强制声音。手动提前结束只记录已专注时长，不计入完成番茄数；短于 1 分钟的会话不入历史。
- 统计显示今日完成番茄数、今日专注时长、累计番茄数、累计时长；历史按日期倒序显示开始/结束时间、时长及关联任务快照。
- MVP 不做跨设备同步、社交、目标排行、云端数据或复杂白名单。

### 习惯打卡

- 在侧边栏增加“习惯”入口。主区域顶部显示可前后切换的七日条；下方按早晨、下午、晚上、其他分组显示习惯卡。窄窗口改为单列。
- 每个习惯包含名称、图标（从内置图标中选）、颜色、每周计划（每天或选择星期）、时段、创建时间和活动/已归档状态。
- 一次打卡表示所选日期完成一次；同一习惯同一日期最多一条打卡记录。点击已打卡的圆点可撤销。只能为今天或过去日期补打，不能为未来日期打卡。
- 每周条按所选日期展示完成状态；计划日未完成时显示未完成状态，非计划日不作为漏打。
- 习惯详情显示当前连续完成次数、最佳连续次数、累计打卡天数和最近 30 天打卡记录。连续次数按计划日计算；存在未完成计划日即中断。
- 归档习惯会保留历史并从活动列表隐藏；可恢复。删除习惯需二次确认，并连同其打卡历史永久删除。
- MVP 只支持完成型打卡，不支持数量目标、习惯提醒、补签奖励、分组自定义、云同步或复杂统计图。

## 页面与视觉

- 采用项目当前“清爽、克制、中文优先”的工作台风格；尊重系统/浅色/深色主题，复用 CSS 语义令牌、现有字体、按钮、确认弹层和页面间距。
- **倒数日：** 卡片网格，卡片标题靠上，天数作为视觉主层级，日期和备注为次级信息。配色由五种内置主题选择，不使用照片背景，避免卡片文字可读性不稳定。
- **专注：** 左侧任务选择和右侧统计/历史；当前计时以大号数字、圆环进度和明显的开始/暂停/结束按钮呈现。状态文案与进度同时提供，避免仅靠颜色表达。
- **习惯：** 顶部周条与按时段分组卡片；每张卡显示图标、名称、连续天数和本周七个可访问打卡点。选中习惯后右侧显示统计；窄窗口时详情移至列表下方。
- 三页均有空状态和明确的首个操作，避免空白画布。卡片提供键盘焦点和可访问名称；排序可通过拖放及键盘上移/下移操作。
- 参考截图只作为信息架构与密度参考；不采用滴答清单的标志、插画、专有文案或完全相同的视觉构图。

## 数据与 API 草案

所有写入由主进程完成，所有时间戳使用 ISO 8601；纯日历日期使用 `YYYY-MM-DD`，避免把无时区日期存成时间戳。SQLite 按版本追加迁移并保留现有数据。

```ts
countdowns: {
  list(): Countdown[];
  create(input: { title: string; targetDate: string; yearly: boolean; note?: string; style: CountdownStyle }): Countdown;
  update(input: { id: string; title: string; targetDate: string; yearly: boolean; note?: string; style: CountdownStyle }): Countdown;
  delete(input: { id: string }): void;
  reorder(input: { orderedIds: string[] }): void;
}

focus: {
  getState(): FocusState;
  getTargets(): FocusTarget[];
  start(input: { target?: { type: TaskTargetType; id: string } | null }): FocusState;
  startBreak(): FocusState;
  pause(): FocusState;
  resume(): FocusState;
  finish(): FocusSession | null;
  setDurations(input: { focusMinutes: number; breakMinutes: number }): FocusSettings;
  listSessions(input: { startDate?: string; endDate?: string }): FocusSession[];
  getStats(input: { asOfDate: string }): FocusStats;
}

habits: {
  list(input: { includeArchived?: boolean }): Habit[];
  create(input: HabitInput): Habit;
  update(input: HabitInput & { id: string }): Habit;
  archive(input: { id: string }): Habit;
  restore(input: { id: string }): Habit;
  delete(input: { id: string }): void;
  reorder(input: { orderedIds: string[] }): void;
  listCheckIns(input: { startDate: string; endDate: string }): HabitCheckIn[];
  toggleCheckIn(input: { habitId: string; date: string }): HabitCheckIn | null;
  getStats(input: { habitId: string; asOfDate: string }): HabitStats;
}
```

SQLite 新增 `countdowns`、`focus_settings`、`focus_active`、`focus_sessions`、`habits`、`habit_check_ins` 表；活跃计时状态存入单例记录，专注会话保存目标类型/ID与目标名称快照。习惯打卡 `(habit_id, date)` 唯一约束；归档只设置状态，不级联删除。当前数据库迁移版本为 v9。接口实现前应复核现有 `TaskHelperApi` 命名和 `ApiResult<T>` 约定，必要时把状态转换拆成 IPC 原子操作。

## 实施阶段与验收

1. **P11 倒数日**：先写日期边界、闰年、重复日期、持久化、排序及 IPC 测试；完成服务、迁移、类型化 API、侧边栏入口、卡片 CRUD 和 macOS 页面验收。
2. **P12 专注计时**：先写计时状态机、暂停/继续累计、重启恢复、完成/提前结束规则和任务删除快照测试；完成计时 UI、历史统计及页面验收。
3. **P13 习惯打卡**：先写计划日、补打/撤销、唯一打卡、连续次数、归档恢复和统计边界测试；完成周条、卡片、详情、归档与页面验收。

每阶段均遵循 RED、GREEN、REFACTOR；通过相关单元/界面行为测试、类型检查、lint、构建、差异检查和真实 macOS Electron 页面验证后单独创建中文提交。Windows 继续搁置。

## 暂不纳入

- Windows 实机开发/验收、登录启动、系统级通知、账号、云同步、多人协作和移动端。
- 倒数日背景图片、节日库和任意重复规则。
- 番茄计时的长休息自动循环、统计导出、声音/系统通知。
- 习惯的数量目标、提醒、排行榜、自动补签和自定义统计图。

## 参考资料

- 滴答清单《自定义倒数日》：https://help.ticktick.com/articles/7322534550377070592
- 滴答清单《开始专注》：https://help.ticktick.com/articles/7055782010496745472
- 滴答清单《开始一个习惯》：https://help.ticktick.com/articles/7055781878401335296
- 滴答清单《更好地达成习惯》：https://help.ticktick.com/articles/7055781805944733696
- 滴答清单官方更新日志：https://ticktick.com/public/changelog/en.html
