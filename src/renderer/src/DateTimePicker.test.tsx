import { cleanup, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import DateTimePicker from './DateTimePicker'

afterEach(cleanup)

describe('日期和时间选择器', () => {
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
