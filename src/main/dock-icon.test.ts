import { describe, expect, it } from 'vitest'
import { setDevelopmentDockIcon } from './dock-icon'

function createDock(): { icon: { source: string }; setIcon(image: { source: string }): void } {
  let currentIcon = { source: 'default' }
  return {
    get icon() {
      return currentIcon
    },
    setIcon(image: { source: string }) {
      currentIcon = image
    }
  }
}

describe('开发版 Dock 图标', () => {
  it('macOS 开发版使用项目图标', () => {
    const dock = createDock()
    const icon = { source: 'TaskHelper' }

    setDevelopmentDockIcon('darwin', true, dock, icon)

    expect(dock.icon).toBe(icon)
  })

  it('macOS 正式版不覆盖打包图标', () => {
    const dock = createDock()
    const originalIcon = dock.icon

    setDevelopmentDockIcon('darwin', false, dock, { source: 'TaskHelper' })

    expect(dock.icon).toBe(originalIcon)
  })

  it('其他平台不调用 macOS Dock API', () => {
    const dock = createDock()
    const originalIcon = dock.icon

    setDevelopmentDockIcon('win32', true, dock, { source: 'TaskHelper' })

    expect(dock.icon).toBe(originalIcon)
  })
})
