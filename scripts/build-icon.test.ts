import { execFileSync } from 'node:child_process'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'
import { describe, expect, it } from 'vitest'

/**
 * 应用图标资源的回归校验。
 *
 * 这些断言对应真实踩过的坑，改动图标时必须仍然成立：
 * - 圆角方块之外必须是透明而不是白底（白底会在深色 Dock 上留下白框）；
 * - 底板必须落在 macOS 图标网格上（824×824 居中于 1024 画布，四边 100px 留白）；
 * - 墨迹必须与底色有足够对比，且底色在深色 Dock 上要跳得出来；
 * - iconutil 生成的各档 icns 内嵌图不能带白边残留。
 */

// jsdom 会把全局 URL 换成文档 base，不能用它拼路径，这里直接按脚本位置推算仓库根目录
const projectRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')

const projectFile = (relativePath: string): string => join(projectRoot, relativePath)

/** macOS 应用图标网格：1024 画布上的 824×824 圆角方块。 */
const TILE_SIZE = 824
const CANVAS_SIZE = 1024

/** 底板颜色与深色 Dock 的对比度下限。 */
const MIN_TILE_CONTRAST_ON_DARK_DOCK = 7
/** 墨迹与底色的对比度下限（WCAG AA）。 */
const MIN_INK_CONTRAST = 4.5

const DARK_DOCK = [0x1e, 0x2a, 0x26] as const

type Rgba = { data: Buffer; width: number; height: number; channels: number }

async function readPng(path: string): Promise<Rgba> {
  const { data, info } = await sharp(path).raw().toBuffer({ resolveWithObject: true })
  return { data, width: info.width, height: info.height, channels: info.channels }
}

function pixelAt(image: Rgba, x: number, y: number): [number, number, number, number] {
  const offset = (y * image.width + x) * image.channels
  return [
    image.data[offset],
    image.data[offset + 1],
    image.data[offset + 2],
    image.data[offset + 3]
  ]
}

function relativeLuminance([r, g, b]: readonly number[]): number {
  const channel = (value: number): number => {
    const normalized = value / 255
    return normalized <= 0.03928 ? normalized / 12.92 : Math.pow((normalized + 0.055) / 1.055, 2.4)
  }
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b)
}

function contrastRatio(a: readonly number[], b: readonly number[]): number {
  const lighter = Math.max(relativeLuminance(a), relativeLuminance(b))
  const darker = Math.min(relativeLuminance(a), relativeLuminance(b))
  return (lighter + 0.05) / (darker + 0.05)
}

function colorDistance(a: readonly number[], b: readonly number[]): number {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])
}

/** 底板与墨迹的颜色分离：底板像素距苔绿足够远，墨迹像素足够近。 */
const INK_REFERENCE = [0x3f, 0x6b, 0x52]
const INK_TOLERANCE = 60

type InkSplit = {
  ink: [number, number, number]
  tile: [number, number, number]
  inkBox: { minX: number; minY: number; maxX: number; maxY: number }
  tileBox: { minX: number; minY: number; maxX: number; maxY: number }
}

function splitInkAndTile(image: Rgba): InkSplit {
  let minX = Number.POSITIVE_INFINITY
  let minY = Number.POSITIVE_INFINITY
  let maxX = -1
  let maxY = -1
  let tileMinX = Number.POSITIVE_INFINITY
  let tileMinY = Number.POSITIVE_INFINITY
  let tileMaxX = -1
  let tileMaxY = -1
  let inkR = 0
  let inkG = 0
  let inkB = 0
  let inkCount = 0
  let tileR = 0
  let tileG = 0
  let tileB = 0
  let tileCount = 0

  for (let y = 0; y < image.height; y += 1) {
    for (let x = 0; x < image.width; x += 1) {
      const pixel = pixelAt(image, x, y)
      if (pixel[3] < 250) continue

      tileMinX = Math.min(tileMinX, x)
      tileMinY = Math.min(tileMinY, y)
      tileMaxX = Math.max(tileMaxX, x)
      tileMaxY = Math.max(tileMaxY, y)

      if (colorDistance(pixel, INK_REFERENCE) < INK_TOLERANCE) {
        minX = Math.min(minX, x)
        minY = Math.min(minY, y)
        maxX = Math.max(maxX, x)
        maxY = Math.max(maxY, y)
        inkR += pixel[0]
        inkG += pixel[1]
        inkB += pixel[2]
        inkCount += 1
      } else {
        tileR += pixel[0]
        tileG += pixel[1]
        tileB += pixel[2]
        tileCount += 1
      }
    }
  }

  return {
    ink: [inkR / inkCount, inkG / inkCount, inkB / inkCount],
    tile: [tileR / tileCount, tileG / tileCount, tileB / tileCount],
    inkBox: { minX, minY, maxX, maxY },
    tileBox: { minX: tileMinX, minY: tileMinY, maxX: tileMaxX, maxY: tileMaxY }
  }
}

type IcnsChunk = { type: string; data: Buffer }

/** 解析 icns 容器：4 字节魔数 + 总长度，随后是若干「类型 + 长度 + 数据」块，长度含块头本身。 */
function parseIcns(buffer: Buffer): IcnsChunk[] {
  if (buffer.subarray(0, 4).toString('ascii') !== 'icns') {
    throw new Error('不是合法的 icns 文件')
  }
  const total = buffer.readUInt32BE(4)
  const chunks: IcnsChunk[] = []
  let offset = 8
  while (offset + 8 <= total) {
    const type = buffer.subarray(offset, offset + 4).toString('ascii')
    const length = buffer.readUInt32BE(offset + 4)
    chunks.push({ type, data: buffer.subarray(offset + 8, offset + length) })
    offset += length
  }
  return chunks
}

/**
 * 用 iconutil 把 icns 还原成 iconset。
 *
 * icns 里 16px / 32px 两档是原始 ARGB 而不是 PNG，直接解码要处理压缩格式；
 * 走一遍 iconutil 就能拿到全部 10 档 PNG，逐档检查圆角外是否透明。
 */
async function extractIcns(icnsPath: string): Promise<string> {
  const workspace = await mkdtemp(join(tmpdir(), 'taskhelper-icon-'))
  const target = join(workspace, 'extracted.iconset')
  execFileSync('iconutil', ['-c', 'iconset', icnsPath, '-o', target])
  return target
}

describe('应用图标资源', () => {
  it('build/icon.png 是 1024×1024 的透明画布', async () => {
    const image = await readPng(projectFile('build/icon.png'))

    expect(image.width).toBe(CANVAS_SIZE)
    expect(image.height).toBe(CANVAS_SIZE)
    expect(image.channels).toBe(4)
    for (const [x, y] of [
      [0, 0],
      [CANVAS_SIZE - 1, 0],
      [0, CANVAS_SIZE - 1],
      [CANVAS_SIZE - 1, CANVAS_SIZE - 1]
    ]) {
      expect(pixelAt(image, x, y)[3]).toBe(0)
    }
  })

  it('底板落在 macOS 图标网格上：824×824 居中，四边各留 100px', async () => {
    const image = await readPng(projectFile('build/icon.png'))
    const { tileBox } = splitInkAndTile(image)

    expect(tileBox.maxX - tileBox.minX + 1).toBeCloseTo(TILE_SIZE, -1)
    expect(tileBox.maxY - tileBox.minY + 1).toBeCloseTo(TILE_SIZE, -1)
    expect(Math.abs((tileBox.minX + tileBox.maxX) / 2 - CANVAS_SIZE / 2)).toBeLessThanOrEqual(1)
    expect(Math.abs((tileBox.minY + tileBox.maxY) / 2 - CANVAS_SIZE / 2)).toBeLessThanOrEqual(1)
    expect(tileBox.minX).toBeGreaterThanOrEqual(96)
    expect(tileBox.minY).toBeGreaterThanOrEqual(96)
  })

  it('墨迹居中且不缩得比底板窄太多', async () => {
    const image = await readPng(projectFile('build/icon.png'))
    const { inkBox } = splitInkAndTile(image)

    expect(Math.abs((inkBox.minX + inkBox.maxX) / 2 - CANVAS_SIZE / 2)).toBeLessThanOrEqual(1)
    expect(Math.abs((inkBox.minY + inkBox.maxY) / 2 - CANVAS_SIZE / 2)).toBeLessThanOrEqual(1)
    expect((inkBox.maxX - inkBox.minX + 1) / TILE_SIZE).toBeGreaterThanOrEqual(0.45)
  })

  it('墨迹与底色对比度达到 WCAG AA', async () => {
    const image = await readPng(projectFile('build/icon.png'))
    const { ink, tile } = splitInkAndTile(image)

    expect(contrastRatio(ink, tile)).toBeGreaterThanOrEqual(MIN_INK_CONTRAST)
  })

  it('底色在深色 Dock 上足够跳', async () => {
    const image = await readPng(projectFile('build/icon.png'))
    const { tile } = splitInkAndTile(image)

    expect(contrastRatio(tile, DARK_DOCK)).toBeGreaterThanOrEqual(MIN_TILE_CONTRAST_ON_DARK_DOCK)
  })

  it('resources/icon.png 是 512×512 的透明画布', async () => {
    const image = await readPng(projectFile('resources/icon.png'))

    expect(image.width).toBe(512)
    expect(image.height).toBe(512)
    expect(pixelAt(image, 0, 0)[3]).toBe(0)
    expect(pixelAt(image, 511, 511)[3]).toBe(0)
  })

  it.runIf(process.platform === 'darwin')('icon.icns 含各档尺寸且没有白边残留', async () => {
    const icnsPath = projectFile('build/icon.icns')
    const chunks = parseIcns(await readFile(icnsPath))
    expect(chunks.length).toBeGreaterThanOrEqual(10)

    const extracted = await extractIcns(icnsPath)
    try {
      const files = await readdir(extracted)
      expect(files).toHaveLength(10)

      const sizes = new Set<number>()
      for (const file of files) {
        const image = await readPng(join(extracted, file))
        sizes.add(image.width)
        for (const [x, y] of [
          [0, 0],
          [image.width - 1, 0],
          [0, image.height - 1],
          [image.width - 1, image.height - 1]
        ]) {
          expect(pixelAt(image, x, y)[3]).toBe(0)
        }
      }
      for (const size of [16, 32, 64, 128, 256, 512, 1024]) {
        expect(sizes.has(size)).toBe(true)
      }
    } finally {
      await rm(join(extracted, '..'), { recursive: true, force: true })
    }
  })

  it('母版沿用界面的苔绿主色', async () => {
    const master = await readFile(projectFile('build/icon.svg'), 'utf8')
    const stylesheet = await readFile(projectFile('src/renderer/src/assets/main.css'), 'utf8')
    const accent = /--accent:\s*(#[0-9a-f]{6})/i.exec(stylesheet)?.[1]

    expect(accent).toBeTruthy()
    expect(master.toLowerCase()).toContain((accent as string).toLowerCase())
  })
})
