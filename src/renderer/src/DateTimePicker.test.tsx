import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import DateTimePicker from './DateTimePicker'

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('日期和时间选择器', () => {
  it('面板已打开时再次点击日期框仍保持可见', async () => {
    const user = userEvent.setup()
    render(<DateTimePicker name="dueAt" label="截止日期和时间" defaultValue="2026-11-12T17:17" />)
    const trigger = screen.getByRole('textbox', { name: '截止日期和时间' })

    await user.click(trigger)
    const panel = screen.getByRole('region', { name: '选择截止日期和时间' })
    expect(panel.style.visibility).toBe('visible')

    await user.click(trigger)

    expect(panel.style.visibility).toBe('visible')
    expect(panel.style.left).not.toBe('')
    expect(panel.style.top).not.toBe('')
  })

  it('日期面板脱离表单滚动区域并在窗口边缘内完整定位', async () => {
    const user = userEvent.setup()
    render(
      <DateTimePicker
        name="dueAt"
        label="截止日期和时间"
        defaultValue="2026-11-12T17:17"
      />
    )
    const trigger = screen.getByRole('textbox', { name: '截止日期和时间' })
    vi.spyOn(trigger, 'getBoundingClientRect').mockReturnValue({
      x: 400, y: 500, left: 400, top: 500, right: 700, bottom: 540,
      width: 300, height: 40, toJSON: () => ({})
    } as DOMRect)
    vi.stubGlobal('innerWidth', 600)
    vi.stubGlobal('innerHeight', 640)

    await user.click(trigger)

    const panel = screen.getByRole('region', { name: '选择截止日期和时间' })
    expect(panel.parentElement).toBe(document.body)
    expect(panel.style.position).toBe('fixed')
    expect(panel.style.left).toBe('136px')
    expect(panel.style.top).toBe('92px')
    expect(screen.getByRole('button', { name: '确定' })).toBeTruthy()
    expect(screen.getByRole('button', { name: '取消' })).toBeTruthy()
  })

  it('时间轮支持鼠标滚动与键盘调整', async () => {
    const user = userEvent.setup()
    render(
      <DateTimePicker
        name="dueAt"
        label="截止日期和时间"
        defaultValue="2026-11-12T17:17"
      />
    )

    await user.click(screen.getByRole('textbox', { name: '截止日期和时间' }))
    const hourWheel = screen.getByRole('spinbutton', { name: '小时' })
    const minuteWheel = screen.getByRole('spinbutton', { name: '分钟' })

    fireEvent.wheel(hourWheel, { deltaY: 100 })
    expect(hourWheel.getAttribute('aria-valuenow')).toBe('18')

    hourWheel.focus()
    await user.keyboard('{ArrowDown}')
    expect(hourWheel.getAttribute('aria-valuenow')).toBe('17')

    fireEvent.wheel(minuteWheel, { deltaY: -100 })
    expect(minuteWheel.getAttribute('aria-valuenow')).toBe('16')
  })

  it('小时和分钟的最小值不循环到最大值', async () => {
    const user = userEvent.setup()
    render(
      <DateTimePicker
        name="dueAt"
        label="截止日期和时间"
        defaultValue="2026-11-12T00:59"
      />
    )

    await user.click(screen.getByRole('textbox', { name: '截止日期和时间' }))
    const hourWheel = screen.getByRole('spinbutton', { name: '小时' })
    const minuteWheel = screen.getByRole('spinbutton', { name: '分钟' })
    hourWheel.focus()
    await user.keyboard('{ArrowDown}')
    minuteWheel.focus()
    await user.keyboard('{ArrowUp}')

    expect(hourWheel.getAttribute('aria-valuenow')).toBe('0')
    expect(minuteWheel.getAttribute('aria-valuenow')).toBe('59')
  })

  it('小时和分钟的最大值不循环到最小值', async () => {
    const user = userEvent.setup()
    render(
      <DateTimePicker
        name="dueAt"
        label="截止日期和时间"
        defaultValue="2026-11-12T23:00"
      />
    )

    await user.click(screen.getByRole('textbox', { name: '截止日期和时间' }))
    const hourWheel = screen.getByRole('spinbutton', { name: '小时' })
    const minuteWheel = screen.getByRole('spinbutton', { name: '分钟' })
    hourWheel.focus()
    await user.keyboard('{ArrowUp}')
    minuteWheel.focus()
    await user.keyboard('{ArrowDown}')

    expect(hourWheel.getAttribute('aria-valuenow')).toBe('23')
    expect(minuteWheel.getAttribute('aria-valuenow')).toBe('0')
  })

  it('选择日期后仅在点击确定时提交，并保留所选时间', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <DateTimePicker
        name="dueAt"
        label="截止日期和时间"
        defaultValue="2026-11-12T17:17"
        onChange={onChange}
      />
    )

    await user.click(screen.getByRole('textbox', { name: '截止日期和时间' }))
    await user.click(screen.getByRole('button', { name: '2026年11月13日' }))
    expect(onChange).not.toHaveBeenCalled()
    await user.click(screen.getByRole('button', { name: '确定' }))

    expect(onChange).toHaveBeenCalledWith('2026-11-13T17:17')
    expect(screen.queryByRole('region', { name: '选择截止日期和时间' })).toBeNull()
    expect((screen.getByRole('textbox', { name: '截止日期和时间' }) as HTMLInputElement).value).toBe('2026-11-13T17:17')
  })

  it('点击面板空白不会误提交日期', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <DateTimePicker
        name="dueAt"
        label="截止日期和时间"
        value="2026-11-12T17:17"
        onChange={onChange}
      />
    )

    await user.click(screen.getByRole('textbox', { name: '截止日期和时间' }))
    await user.click(screen.getByRole('button', { name: '2026年11月13日' }))
    await user.click(screen.getByRole('region', { name: '选择截止日期和时间' }))

    expect(onChange).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: '确定' })).toBeTruthy()
  })

  it('取消日期更改时保留表单原值', async () => {
    const user = userEvent.setup()
    const onChange = vi.fn()
    render(
      <DateTimePicker
        name="dueAt"
        label="截止日期和时间"
        defaultValue="2026-11-12T17:17"
        onChange={onChange}
      />
    )

    await user.click(screen.getByRole('textbox', { name: '截止日期和时间' }))
    await user.click(screen.getByRole('button', { name: '2026年11月13日' }))
    await user.click(screen.getByRole('button', { name: '取消' }))

    expect(onChange).not.toHaveBeenCalled()
    expect((screen.getByRole('textbox', { name: '截止日期和时间' }) as HTMLInputElement).value).toBe('2026-11-12T17:17')
  })
})
