# 项目记忆

## 架构决策

- 桌面应用使用 Electron、TypeScript、React、Vite；构建与开发热更新采用 `electron-vite`。
- 任务元数据与提醒状态使用 SQLite，数据库文件放在 Electron `app.getPath('userData')` 返回的目录内；主进程是数据库唯一访问方。
- SQLite 驱动选用 `better-sqlite3`。渲染进程通过 `contextBridge` 暴露的类型化 API 与主进程通信，不直接暴露 `ipcRenderer`、Node.js 或数据库访问能力。
- MVP 首发 macOS；Windows、附件任务和标签在后续阶段实现。

## 开发约定

- 业务功能与缺陷修复遵循 `test-driven-development` skill：先写行为测试并确认它按预期失败，再做最小实现，通过后重构。
- 项目级进度和验收状态以 [`docs/MVP_TODO.md`](docs/MVP_TODO.md) 为准；产品规则以 [`docs/requirements.md`](docs/requirements.md) 为准；界面规范以 [`DESIGN.md`](DESIGN.md) 为准。
