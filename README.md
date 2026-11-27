# 时间清单

<img src="build/icon.png" width="72" align="right" alt="时间清单应用图标">

面向个人使用的本机任务清单桌面应用。用分组整理临时事项与附件资料，配合全局日历、四象限看板、专注计时、倒数日和习惯打卡使用。

**数据只保存在本机**：不联网、不上传、不做云同步，附件资料复制到你自己选择的目录里。

## 界面

分组工作台把「事项」和「附件任务」并排呈现，左右拖动即可调整顺序。

![分组工作台](docs/screenshots/01-workbench.png)

全局日历汇总所有分组的截止时间，支持月、周、日、年、日程、多日和多周视图。

![全局日历](docs/screenshots/02-calendar.png)

四象限看板按「重要 / 紧急」把待处理任务分区，可按分组、类型和标签筛选。

![四象限看板](docs/screenshots/03-quadrants.png)

习惯打卡按计划日统计，连续天数与最近 30 天记录一目了然。

![习惯打卡](docs/screenshots/04-habits.png)

深色外观与浅色外观共用同一套语义色令牌，跟随系统或手动切换。

![深色外观](docs/screenshots/08-workbench-dark.png)

<details>
<summary>展开更多界面</summary>

倒数日记录重要日期并显示剩余天数。

![倒数日](docs/screenshots/05-countdown.png)

专注计时把待专注任务与计时器并排，支持自定义专注与休息时长。

![专注计时](docs/screenshots/06-focus.png)

归档页保留已完成事项，可随时恢复。

![归档](docs/screenshots/07-archive.png)

</details>

## 功能

- **分组工作台**：分组、重命名、排序；临时事项与附件任务两列并排，事项可拖动手柄重排。
- **附件任务**：每条附件任务有独立资料目录，资料以复制方式收纳，任务说明与 Markdown 双向同步。
- **全局日历**：七种视图展示临时事项、附件任务与子任务的截止时间，鼠标悬停可查看层级来源。
- **四象限看板**：按重要/紧急分区，支持分组、类型与标签筛选。
- **专注计时**：自定义专注与休息时长，关闭窗口期间照常计时，重启后按截止时间补结算。
- **倒数日**：支持每年重复，事件配色限定五种内置主题。
- **习惯打卡**：按计划日计算连续天数，错过当日可补打卡。
- **标签与归档**：全局标签跨分组复用，完成的任务留在清单并可归档、恢复。
- **提醒**：应用内通知列表，不发送系统通知、不申请通知权限。
- **外观**：浅色、深色、跟随系统三档。

## 技术栈

Electron + React + TypeScript + Vite（electron-vite），数据层用 SQLite（better-sqlite3）。渲染进程不接触文件系统与数据库，通过类型化 IPC 由主进程统一处理。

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

当前优先开发 macOS 版本，Windows 与安装包签名列入后续阶段。

## 应用图标

应用图标的唯一真源是矢量母版 `build/icon.svg`，改动后重新生成资源：

```sh
npm run icon:build
```

该命令产出 `build/icon.png`（1024，electron-builder 的母版）、`resources/icon.png`（512，运行时资源）与 `build/icon.icns`（macOS）。Windows 的 `icon.ico` 由 electron-builder 在打包时从 PNG 生成。几何与对比度由 `scripts/build-icon.test.ts` 校验。

## 项目资料

- 产品需求与验收：[`docs/requirements.md`](docs/requirements.md)
- 界面设计规范：[`DESIGN.md`](DESIGN.md)
- 开发待办：[`docs/MVP_TODO.md`](docs/MVP_TODO.md)
- 设计说明：[`docs/superpowers/specs/`](docs/superpowers/specs/)
- 架构决策：[`MEMORY.md`](MEMORY.md)
- 开发进度：[`PROGRESS.md`](PROGRESS.md)

## 仓库

源码托管在 <https://github.com/blue-sky-only/taskHelper>。
