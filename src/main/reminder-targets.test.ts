import { describe, expect, it, vi } from 'vitest'
import { createReminderTargetDispatcher } from './reminder-targets'

describe('系统通知目标分发', () => {
  it('renderer 订阅完成前点击通知时暂存目标，并在就绪后只发送一次', () => {
    const send = vi.fn()
    const dispatcher = createReminderTargetDispatcher(send)
    const target = { groupId: 'group-1', itemId: 'item-1' }

    dispatcher.enqueue(7, target)
    expect(send).not.toHaveBeenCalled()

    dispatcher.markReady(7)
    expect(send).toHaveBeenCalledOnce()
    expect(send).toHaveBeenCalledWith(7, target)

    dispatcher.markReady(7)
    expect(send).toHaveBeenCalledOnce()
  })

  it('renderer 已订阅时立即发送通知目标', () => {
    const send = vi.fn()
    const dispatcher = createReminderTargetDispatcher(send)
    const target = { groupId: 'group-2', itemId: 'item-2' }

    dispatcher.markReady(3)
    dispatcher.enqueue(3, target)

    expect(send).toHaveBeenCalledWith(3, target)
  })

  it('窗口销毁后丢弃未发送目标和就绪状态', () => {
    const send = vi.fn()
    const dispatcher = createReminderTargetDispatcher(send)
    const target = { groupId: 'group-1', itemId: 'item-1' }

    dispatcher.enqueue(7, target)
    dispatcher.forget(7)
    dispatcher.markReady(7)

    expect(send).not.toHaveBeenCalled()
  })
})
