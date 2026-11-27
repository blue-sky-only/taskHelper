/**
 * 图标生成脚本：从矢量母版 build/icon.svg 产出各平台资源。
 *
 * 产物：
 * - build/icon.png       1024×1024，electron-builder 的 macOS / Windows 母版；
 * - resources/icon.png   512×512，运行时资源（开发版 Dock 覆盖、Windows 托盘、Linux 窗口图标）；
 * - build/icon.icns      macOS 包内图标，由 iconutil 从 iconset 合成。
 *
 * Windows 的 icon.ico 仍由 electron-builder 在打包时从 build/icon.png 生成，此处不产出。
 *
 * macOS 11–15 不会自动给第三方图标套 squircle 遮罩，圆角与透明留白都由母版负责；
 * iconutil 需要 10 档固定文件名，脚本逐档按原生像素重新渲染，避免缩放带来的边缘残影。
 */
import { execFileSync } from 'node:child_process'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const sourcePath = join(projectRoot, 'build', 'icon.svg')
const iconsetDir = join(projectRoot, 'build', 'icon.iconset')

/** iconutil 要求的 iconset 文件名与对应像素边长。 */
const ICONSET_ENTRIES = [
  ['icon_16x16.png', 16],
  ['icon_16x16@2x.png', 32],
  ['icon_32x32.png', 32],
  ['icon_32x32@2x.png', 64],
  ['icon_128x128.png', 128],
  ['icon_128x128@2x.png', 256],
  ['icon_256x256.png', 256],
  ['icon_256x256@2x.png', 512],
  ['icon_512x512.png', 512],
  ['icon_512x512@2x.png', 1024]
]

/**
 * 按目标像素渲染母版。
 * 直接改写根元素的 width/height 让 librsvg 以原生分辨率绘制，
 * 而不是先渲染再缩放，小尺寸才不会糊。
 *
 * @param {string} svg 母版内容
 * @param {number} size 目标像素边长
 * @returns {Promise<Buffer>} PNG 数据
 */
async function renderSvg(svg, size) {
  const sized = svg.replace(/width="1024" height="1024"/, `width="${size}" height="${size}"`)
  return sharp(Buffer.from(sized)).png().toBuffer()
}

/** 生成全部图标资源。 @returns {Promise<void>} */
async function main() {
  const svg = await readFile(sourcePath, 'utf8')

  await mkdir(join(projectRoot, 'resources'), { recursive: true })
  await writeFile(join(projectRoot, 'build', 'icon.png'), await renderSvg(svg, 1024))
  await writeFile(join(projectRoot, 'resources', 'icon.png'), await renderSvg(svg, 512))

  await rm(iconsetDir, { recursive: true, force: true })
  await mkdir(iconsetDir, { recursive: true })
  for (const [name, size] of ICONSET_ENTRIES) {
    await writeFile(join(iconsetDir, name), await renderSvg(svg, size))
  }

  if (process.platform === 'darwin') {
    execFileSync('iconutil', [
      '-c',
      'icns',
      iconsetDir,
      '-o',
      join(projectRoot, 'build', 'icon.icns')
    ])
  } else {
    console.warn(
      '当前系统不是 macOS，跳过 build/icon.icns 生成（Windows 的 icon.ico 由 electron-builder 产出）'
    )
  }

  await rm(iconsetDir, { recursive: true, force: true })
  console.log(
    '图标资源已生成：build/icon.png、resources/icon.png' +
      (process.platform === 'darwin' ? '、build/icon.icns' : '')
  )
}

await main()
