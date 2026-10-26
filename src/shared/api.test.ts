import { describe, expect, it, vi } from 'vitest'
import { createTaskHelperApi } from './api'

describe('preload 提醒事件接口', () => {
  it('将主进程的通知点击事件交给界面，并返回解绑操作', () => {
    let receive: ((payload: { groupId: string; itemId: string }) => void) | undefined
    const unsubscribe = vi.fn()
    const api = createTaskHelperApi(
      async () => undefined,
      (listener) => {
        receive = listener
        return unsubscribe
      }
    )
    const onOpen = vi.fn()
    const removeListener = api.reminders.onOpenItem(onOpen)
    const target = { groupId: 'group-1', itemId: 'item-1' }

    receive?.(target)
    expect(onOpen).toHaveBeenCalledWith(target)
    removeListener()
    expect(unsubscribe).toHaveBeenCalledOnce()
  })

  it('将通知列表变化事件交给界面，并返回解绑操作', () => {
    let receive: (() => void) | undefined
    const unsubscribe = vi.fn()
    const api = createTaskHelperApi(
      async () => undefined,
      undefined,
      (listener) => {
        receive = listener
        return unsubscribe
      }
    )
    const onChanged = vi.fn()
    const removeListener = api.reminders.onNotificationsChanged(onChanged)

    receive?.()

    expect(onChanged).toHaveBeenCalledOnce()
    removeListener()
    expect(unsubscribe).toHaveBeenCalledOnce()
  })
})
