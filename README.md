# 时间清单

时间清单是一款面向个人使用的本机任务清单桌面应用。当前优先开发 macOS 临时清单 MVP；Windows 和附件任务能力列入后续阶段。

## 本机开发

```sh
npm install
npm run dev
```

开发模式跑的是 `Electron.app` 本体：菜单栏应用名与窗口标题已由主进程改写为“时间清单”，但 Dock 图标下方仍会显示 `Electron`（系统按 bundle 名注册，无法在开发模式下改写）。

## 正式运行

打包后的应用以“时间清单”注册到系统，Dock、菜单栏、窗口标题与 Finder 中的名称都是“时间清单”：

```sh
npm run app:mac
```

该命令会先做类型检查与构建，再用 electron-builder 打出 `dist/mac-arm64/时间清单.app` 并直接打开。

## 检查与构建

```sh
npm run typecheck
npm test
npm run build
npm run build:mac
```

## 项目资料

- 产品需求与验收：[`docs/requirements.md`](docs/requirements.md)
- 界面设计规范：[`DESIGN.md`](DESIGN.md)
- 开发待办：[`docs/MVP_TODO.md`](docs/MVP_TODO.md)
- MVP 设计说明：[`docs/superpowers/specs/2026-10-27-taskhelper-mvp-design.md`](docs/superpowers/specs/2026-10-27-taskhelper-mvp-design.md)
