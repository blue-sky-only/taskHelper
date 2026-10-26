# TaskHelper 开发进度

## 当前里程碑

macOS 临时清单 MVP 主流程已实现。单元测试、类型检查、lint、生产构建和 arm64 签名打包通过；签名包已实际启动。系统通知触发、登录启动切换及事项全流程真实操作仍待验收。Windows 尚未覆盖。

## 阶段状态

| 阶段 | 状态 | 说明 |
| --- | --- | --- |
| MVP 基线与项目脚手架 | 已完成 | macOS MVP 范围、文档、Electron/React/TypeScript 基础工程已建立。 |
| SQLite 与类型化 IPC | 已完成 | 主进程独占数据库，数据保存在 Electron `userData`。 |
| 分组、事项与归档 | 已完成 | CRUD、完成/恢复、归档筛选、确认删除和上次分组恢复均已实现。 |
| 提醒调度 | 已实现，系统验收待完成 | 定时、启动补发、至多一次、取消和应用内提醒记录均有测试；签名包已生成，实际系统通知触发仍待验收。 |
| macOS 页面验收 | 进行中 | 已检查打包版工作台及设置、归档、通知页；真实事项新增、完成、恢复和系统设置切换仍待逐项检查。 |
| Windows 适配与验收 | 待做 | 后续阶段。 |

## 最近验证

- 40 项单元与界面行为测试通过。
- `npm run typecheck`、`npm run lint -- --quiet`、`npm run build` 和 `git diff --check` 通过。
- 实际 Electron 页面显示暗色系统外观、中文分组工作台、空状态及分组创建结果。
- `npm run build:mac` 成功生成 arm64 ZIP 与 DMG；`codesign --verify --deep --strict` 通过，打包版已从 `app.asar` 启动。

## 外部验收条件

- Electron 44 的 macOS 系统通知还需在签名包中实际触发一次并检查通知中心与点击跳转；当前仅验证签名和应用内提醒机制。
- 开机启动仍需在打包应用中与 macOS 登录项设置交叉验证。
- 本次未公证签名包；分发安装和 Gatekeeper 验收不在当前已验证范围。
