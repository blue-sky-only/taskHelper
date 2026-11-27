import { describe, expect, it } from 'vitest'
import { localDateTimeToIso } from './local-date-time'

describe('本地日期时间转换', () => {
  it('把本地日期时间按本地时区转换成 UTC 字符串', () => {
    const iso = localDateTimeToIso('2026-11-12T17:17')
    expect(iso).not.toBeNull()
    const parsed = new Date(iso!)
    expect(parsed.getFullYear()).toBe(2026)
    expect(parsed.getMonth()).toBe(10)
    expect(parsed.getDate()).toBe(12)
    expect(parsed.getHours()).toBe(17)
    expect(parsed.getMinutes()).toBe(17)
  })

  it('拒绝不存在的日期，避免被悄悄顺延到下个月', () => {
    expect(localDateTimeToIso('2026-02-30T10:00')).toBeNull()
    expect(localDateTimeToIso('2026-11-31T10:00')).toBeNull()
    expect(localDateTimeToIso('2026-02-29T10:00')).toBeNull()
  })

  it('接受闰年存在的日期', () => {
    expect(localDateTimeToIso('2028-02-29T10:00')).not.toBeNull()
  })

  it('拒绝格式非法或时分越界的文本', () => {
    expect(localDateTimeToIso('abc')).toBeNull()
    expect(localDateTimeToIso('2026-13-01T10:00')).toBeNull()
    expect(localDateTimeToIso('2026-11-12T25:00')).toBeNull()
    expect(localDateTimeToIso('2026-11-12T10:61')).toBeNull()
    expect(localDateTimeToIso('2026-11-12')).toBeNull()
    expect(localDateTimeToIso('')).toBeNull()
  })
})
