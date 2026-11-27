/**
 * 本地日期时间文本与 UTC ISO 字符串之间的转换。
 *
 * 界面的日期时间输入框只校验文本形状，`2026-02-30T10:00` 这类不存在的日期也能通过，
 * 直接交给 `new Date()` 会被悄悄顺延到下个月，或在形状非法时抛出 RangeError。
 * 这里统一做严格校验，由调用方给出中文提示。
 */

/**
 * 把本地日期时间文本（`YYYY-MM-DDTHH:mm`）转换成 UTC ISO 字符串。
 * 文本格式非法、日期不存在或时分越界时返回 `null`。
 */
export function localDateTimeToIso(value: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value)
  if (!match) return null

  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const hour = Number(match[4])
  const minute = Number(match[5])
  if (month < 1 || month > 12 || day < 1 || day > 31 || hour > 23 || minute > 59) return null

  const date = new Date(year, month - 1, day, hour, minute)
  // 拒绝 2 月 30 日、4 月 31 日这类会被顺延到下个月的日期。
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day)
    return null

  return date.toISOString()
}
