# 项目记忆

## 架构决策

- 桌面应用使用 Electron、TypeScript、React、Vite；构建与开发热更新采用 `electron-vite`。
- 任务元数据与提醒状态使用 SQLite，数据库文件放在 Electron `app.getPath('userData')` 返回的目录内；主进程是数据库唯一访问方。
- SQLite 驱动选用 `better-sqlite3`。渲染进程通过 `contextBridge` 暴露的类型化 API 与主进程通信，不直接暴露 `ipcRenderer`、Node.js 或数据库访问能力。
- MVP 首发 macOS；Windows、附件任务和标签在后续阶段实现。
- 最近打开的分组 ID 与开机启动偏好保存在 SQLite 设置表；分组被删除后，下次启动选择第一个现存分组。
- 提醒触发记录先持久化再尝试系统通知，使应用内通知和提醒至多一次语义不依赖 macOS 通知是否送达。
- 系统通知点击目标在 renderer 订阅就绪前暂存，由 preload 注册监听后完成握手，避免重建主窗口时丢失跳转。
- Electron 44 的 macOS 系统通知和登录启动需要在签名打包应用中验证；开发运行版只用于页面与业务流检查。

## 开发约定

- 业务功能与缺陷修复遵循 `test-driven-development` skill：先写行为测试并确认它按预期失败，再做最小实现，通过后重构。
- 项目级进度和验收状态以 [`docs/MVP_TODO.md`](docs/MVP_TODO.md) 为准；产品规则以 [`docs/requirements.md`](docs/requirements.md) 为准；界面规范以 [`DESIGN.md`](DESIGN.md) 为准。
