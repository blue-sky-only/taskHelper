import { describe, expect, it, vi } from 'vitest'
import { createInAppReminderNotifier } from './in-app-reminder-notifier'

describe('应用内提醒列表更新', () => {
  it('提醒触发后只发送应用内通知列表更新事件', () => {
    const send = vi.fn()
    const notifier = createInAppReminderNotifier(() => ({
      isDestroyed: () => false,
      webContents: { send }
    }))

    notifier()

    expect(send).toHaveBeenCalledExactlyOnceWith('reminders:notifications-changed')
  })

  it('没有可用窗口时不尝试发送系统或页面通知', () => {
    const send = vi.fn()
    const notifier = createInAppReminderNotifier(() => null)

    expect(() => notifier()).not.toThrow()
    expect(send).not.toHaveBeenCalled()
  })

  it('窗口销毁后不发送列表更新事件', () => {
    const send = vi.fn()
    const notifier = createInAppReminderNotifier(() => ({
      isDestroyed: () => true,
      webContents: { send }
    }))

    notifier()

    expect(send).not.toHaveBeenCalled()
  })
})
