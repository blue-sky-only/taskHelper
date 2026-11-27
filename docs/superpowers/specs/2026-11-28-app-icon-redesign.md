# 时间清单 应用图标重设计

**状态：** 已实现
**范围：** 应用（dock / 安装包 / 托盘 / 窗口）图标与图标生成流水线
**前置：** [`2026-11-27-brand-mark-design.md`](2026-11-27-brand-mark-design.md) 定下的“时波”图形保持不变，本轮只改承载方式与几何

## 目标

上一版应用图标是「苔绿圆角方块 + 反白时波」。实际放进 Dock 后有两个问题：

1. **与 Dock 背景糊在一起。** 苔绿（约 `#5A6B57` 系）低饱和且亮度偏低，压在深色 Dock 上边界几乎消失，图标辨识度下降。
2. **小尺寸笔画过细。** 墨迹只占画布约 35%、描边约画布宽的 2.7%，缩到 Dock 的 32 px 以下几乎看不见笔画。

同时复查发现图标本身还有几何与工程问题：macOS 11–15 **不会**自动给第三方图标套圆角遮罩，圆角必须自己按 Apple 网格画；旧图标是圆弧圆角而非 Apple 的连续曲率，四角外是白色不透明而非透明，也没有烘焙投影。仓库里也没有任何生成脚本，三份资源全靠手工维护。

本轮目标：明暗两种 Dock 下都清晰、几何合规、可脚本复现并带回归测试。

## 社区依据

| 结论 | 来源 |
| ---- | ---- |
| macOS 11–15 不自动遮罩：1024 画布 / 824×824 / 圆角半径 185.4 / 连续曲率 / 四边 100 px 透明 / 烘焙投影 28 px 半径、12 px 向下、纯黑 50% | [Apple 论坛 670578](https://developer.apple.com/forums/thread/670578)、[761179](https://developer.apple.com/forums/thread/761179) |
| 同一套几何在 macOS 26 (Tahoe) 也能干净遮罩、不触发灰色 “squircle jail” 双层板 | [rome-os#2850](https://github.com/rome-os/rome/issues/2850)、[stratara.ai 实测](https://stratara.ai/agent-notes/macos-26-27-app-icon-on-a-grey-rounded-plate-legacy-icns-drawn-on-apples-grid-stayed-off-it) |
| 「深绿图标压在深色 Dock 上糊掉」的修法是烤一道浅色细边（14 px @1024，斜向渐变），参照 macOS 26 Liquid Glass 图标 | [pchmn-labs/ivin#101](https://github.com/pchmn-labs/ivin/pull/101) |
| HIG：深色图标应以浅色图标为基础，「彩色底在深色图标上对比最强」 | [HIG App icons](https://developer.apple.com/design/human-interface-guidelines/app-icons) |
| Apple WWDC25：更倾向使用彩色底，并提供 System Light / System Dark 渐变替代纯白纯黑以保证对比 | [WWDC25 Session 220](https://developer.apple.com/videos/play/wwdc2025/220/) |
| macOS 的 legacy `.icns` 没有明暗变体机制，单张图标要同时适配明暗 Dock | [usebruno/bruno#8263](https://github.com/usebruno/bruno/issues/8263) |
| `iconutil` 合成 16/32 px 时可能残留白边，须逐档检查 | [DigiMonk73#820](https://github.com/DigiMonk73/BTCTX-MCP/pull/820) |

## 取舍

| 候选 | 评价 |
| ---- | ---- |
| 纸感亮底 + 苔绿墨迹（**选定**） | 深色 Dock 上对比 13:1，浅色 Dock 靠内描边与投影分隔；“一张纸上的墨迹”贴合清单语义；也符合本项目“主色不做大面积色块”的既定约定 |
| 亮苔绿底 + 白色图形 | 保留彩色观感但改动小；与绿色系桌面仍同色系，深色 Dock 上只提升到约 5:1 |
| 深墨底 + 亮绿图形 | 图形对比 9:1 极高，但底块在深色 Dock 上与背景几乎同色，只靠亮绿线条识别 |
| 透明底只留图形 | 最轻量，但 Dock 里不构成方块，与相邻彩色应用并列辨识度最弱 |

选定项与上一版最大的差别是**方向反过来了**：不再用苔绿做大面积底色，而是用浅色纸底承载苔绿墨迹。苔绿因此从“色块”变成“墨迹”，与 6.1 规定的界面内克制用色也重新一致。

## 实现

- 新增 `build/icon.svg`（唯一真源）：
  - 1024×1024 画布，四边 100 px 透明；824×824 圆角方块居中，圆角为超椭圆（n=5）连续曲率，八段三次贝塞尔拟合，最大偏差 0.14 px；
  - 底色 `#FBF9F4` → `#EBE6DA` 浅色渐变 + 顶部内高光 + 四周内描边；
  - 烘焙投影：28 px 模糊半径、12 px 向下、纯黑 50%；
  - 时波沿用 `BrandMark.tsx` 的同一条路径，图标专用画法：墨迹占底板宽约 52%、描边 2.0（24×24 网格），并按含描边墨迹的包围盒把墨迹中心从 `(12.85, 11.4)` 归到 `(12, 12)`。
- 新增 `scripts/build-icon.mjs`（`npm run icon:build`）：用 sharp 把母版光栅化，产出 `build/icon.png`（1024）、`resources/icon.png`（512），并按 `iconutil` 要求的 10 个文件名**逐尺寸原生重绘**后合成 `build/icon.icns`（非 macOS 跳过并告警；Windows 的 `icon.ico` 仍由 electron-builder 从 PNG 生成）。
- 新增 `scripts/build-icon.test.ts`：守住画布透明留白、底板落在 824×824 网格、墨迹居中且不过小、墨迹与底色对比度 ≥ 4.5:1、底色在深色 Dock 上对比度 ≥ 7:1、`icon.icns` 十档尺寸均无白边残留，以及母版与界面 `--accent` 同色。
- 配置：`vitest.config.mts` 纳入 `scripts/**/*.test.ts`；`tsconfig.node.json` 纳入 `scripts/**/*`；`electron-builder.yml` 排除 `!scripts/**`；`eslint.config.mjs` 对 `scripts/**/*.mjs` 关闭 `explicit-function-return-type`（纯 JS 脚本写不了 TypeScript 标注）；`.gitignore` 忽略 `build/icon.iconset/`。

## 验证

- `scripts/build-icon.test.ts` 8 项通过；反向验证：把底色改回暗绿会挂 3 项，给画布铺白底会挂 4 项。
- 全量 278 项自动化测试、类型检查、构建通过；lint 只剩仓库既有的 `HabitsPage.test.tsx` 一处报错与既有 prettier 警告。
- 打包产物 `dist/mac-arm64/时间清单.app/Contents/Resources/icon.icns` 与 `build/icon.icns` 一致，`CFBundleIconFile` 指向正确，`scripts/` 未混入安装包。
- 用 macOS 自身的图标渲染通道（QuickLook）渲染打包后的 `icon.icns`：深色与浅色底色下四边均为透明、无白框、无灰色底板，深色底上边界清晰、墨迹可辨。

## 未覆盖

- 屏幕录制权限被拒，无法截取真实 Dock 整体截图；改用 macOS 自身的图标渲染结果核对同一份 `icon.icns`。
- 未在 Windows 实机核对 `icon.ico` 的显示效果（Windows 属后续阶段），本机只确认 electron-builder 产出了 `dist/.icon-ico/icon.ico`。
- 未在 macOS 26 (Tahoe) 实机核对是否仍被套灰色底板；本轮按 Apple 网格绘制以规避该行为。
- Windows 托盘图标在 16 px 下浅底细笔画会偏弱，本轮不改托盘用图。
