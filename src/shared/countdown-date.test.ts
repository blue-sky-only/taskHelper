import { describe, expect, it } from 'vitest'
import { getCountdownDateState } from './countdown-date'

describe('倒数日日期差', () => {
  it('按日历日计算未来日期，不受时间部分影响', () => {
    expect(getCountdownDateState('2026-11-02', false, '2026-10-30')).toEqual({
      kind: 'upcoming',
      days: 3,
      nextDate: '2026-11-02'
    })
  })

  it('目标日期是今天时显示今天', () => {
    expect(getCountdownDateState('2026-10-30', false, '2026-10-30')).toEqual({
      kind: 'today',
      days: 0,
      nextDate: '2026-10-30'
    })
  })

  it('一次性事件过去后显示经过天数', () => {
    expect(getCountdownDateState('2026-10-27', false, '2026-10-30')).toEqual({
      kind: 'elapsed',
      days: 3,
      nextDate: '2026-10-27'
    })
  })

  it('每年重复日期按下一次发生时间倒数', () => {
    expect(getCountdownDateState('2026-01-01', true, '2026-10-30')).toEqual({
      kind: 'upcoming',
      days: 63,
      nextDate: '2027-01-01'
    })
  })

  it('非闰年的二月二十九日事件在二月二十八日发生', () => {
    expect(getCountdownDateState('2024-02-29', true, '2025-02-27')).toEqual({
      kind: 'upcoming',
      days: 1,
      nextDate: '2025-02-28'
    })
  })
})
