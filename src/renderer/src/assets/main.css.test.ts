import { readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/**
 * 逾期状态在交互期间的视觉契约。
 *
 * jsdom 无法模拟 `:hover` 态，真实悬浮效果由 Electron 页面验证；这里把
 * "交互态不得替换语义色" 编码成对样式的可执行断言，防止回归。
 */

type CssRule = {
  selectors: string[]
  declarations: string
}

const cssPath = resolve(dirname(fileURLToPath(import.meta.url)), 'main.css')
const cssText = readFileSync(cssPath, 'utf8')

/** 去掉注释后，按花括号配对提取顶层规则（跳过 @media 等包裹块内部）。 */
function parseTopLevelRules(css: string): CssRule[] {
  const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '')
  const rules: CssRule[] = []
  let index = 0

  while (index < withoutComments.length) {
    const open = withoutComments.indexOf('{', index)
    if (open === -1) break

    const selector = withoutComments.slice(index, open).trim()
    let depth = 1
    let cursor = open + 1
    while (cursor < withoutComments.length && depth > 0) {
      if (withoutComments[cursor] === '{') depth += 1
      else if (withoutComments[cursor] === '}') depth -= 1
      cursor += 1
    }

    if (!selector.startsWith('@')) {
      rules.push({
        selectors: selector
          .split(',')
          .map((part) => part.trim().replace(/\s+/g, ' '))
          .filter(Boolean),
        declarations: withoutComments.slice(open + 1, cursor - 1).trim()
      })
    }
    index = cursor
  }

  return rules
}

/** 取规则里声明的某个属性的值。 */
function declarationValue(rule: CssRule, property: string): string | undefined {
  const match = rule.declarations.match(new RegExp(`(?:^|;)\\s*${property}\\s*:([^;]+)`))
  return match ? match[1].trim() : undefined
}

/**
 * 计算选择器特异性，返回 [内联, 类/属性/伪类, 元素/伪元素]。
 * 函数型伪类（:not/:is/:has）按参数中最高的特异性计入。
 */
function specificity(selector: string): [number, number, number] {
  let inline = 0
  let classLike = 0
  let elementLike = 0

  const rest = selector.replace(/:(?:not|is|has)\(([^()]*)\)/g, (_match, inner: string) => {
    const best = inner
      .split(',')
      .map((part) => specificity(part.trim()))
      .reduce((acc, part) => (compareSpecificity(part, acc) > 0 ? part : acc), [0, 0, 0] as [
        number,
        number,
        number
      ])
    inline += best[0]
    classLike += best[1]
    elementLike += best[2]
    return ' '
  })

  classLike += (rest.match(/\[[^\]]*\]/g) ?? []).length
  classLike += (rest.match(/\.[A-Za-z_-][\w-]*/g) ?? []).length
  classLike += (rest.match(/(?<!:):[A-Za-z-]+/g) ?? []).length
  elementLike += (rest.match(/::[A-Za-z-]+/g) ?? []).length
  elementLike += (rest.match(/(?:^|[\s>+~])([a-zA-Z][\w-]*)/g) ?? []).length

  return [inline, classLike, elementLike]
}

/** 按 CSS 规则逐位比较特异性，返回正数表示 left 更高。 */
function compareSpecificity(
  left: [number, number, number],
  right: [number, number, number]
): number {
  for (let i = 0; i < 3; i += 1) {
    if (left[i] !== right[i]) return left[i] - right[i]
  }
  return 0
}

const rules = parseTopLevelRules(cssText)

/** 命中指定条件的规则。 */
function matchingRules(predicate: (rule: CssRule) => boolean): CssRule[] {
  return rules.filter(predicate)
}

/** 命中指定条件的选择器。 */
function matchingSelectors(predicate: (selector: string) => boolean): string[] {
  return rules.flatMap((rule) => rule.selectors.filter(predicate))
}

const isOverdueHover = (selector: string): boolean =>
  selector.includes('.is-overdue') && selector.includes(':hover')

/** 清单行的悬浮选择器（不含标题等后代选择器）。 */
const isRowHover = (selector: string): boolean =>
  selector.includes(':hover') &&
  (selector.includes('.item-row') || selector.includes('.attachment-task-row')) &&
  !selector.includes('.item-title')

const isPlainRowHover = (selector: string): boolean =>
  isRowHover(selector) && !selector.includes('.is-overdue')

const isOverdueRowHover = (selector: string): boolean =>
  isRowHover(selector) && selector.includes('.is-overdue')

describe('逾期状态的交互视觉契约', () => {
  it('逾期行悬浮时保留危险色底，不回退为中性灰', () => {
    const overdueHoverRules = matchingRules(
      (rule) =>
        rule.selectors.some(isOverdueHover) && declarationValue(rule, 'background') !== undefined
    )

    expect(overdueHoverRules.length).toBeGreaterThan(0)
    for (const rule of overdueHoverRules) {
      const background = declarationValue(rule, 'background') ?? ''
      expect(background).toContain('var(--danger)')
      expect(background).not.toContain('--surface-muted')
    }
  })

  it('逾期行悬浮规则的特异性高于普通行悬浮规则，不依赖源码顺序', () => {
    const plainHover = matchingSelectors(isPlainRowHover)
    const overdueHover = matchingSelectors(isOverdueRowHover)

    expect(plainHover.length).toBeGreaterThan(0)
    expect(overdueHover.length).toBeGreaterThan(0)
    for (const selector of overdueHover) {
      expect(compareSpecificity(specificity(selector), specificity(plainHover[0]))).toBeGreaterThan(
        0
      )
    }
  })

  it('普通行悬浮仍使用中性底色，非逾期行观感不变', () => {
    const plainHoverRules = matchingRules(
      (rule) =>
        rule.selectors.some(isPlainRowHover) && declarationValue(rule, 'background') !== undefined
    )

    expect(plainHoverRules.length).toBeGreaterThan(0)
    for (const rule of plainHoverRules) {
      expect(declarationValue(rule, 'background')).toBe('var(--surface-muted)')
    }
  })

  it('逾期行悬浮时标题保持墨色，不切换为主色绿', () => {
    const overdueTitleRules = matchingRules((rule) =>
      rule.selectors.some(
        (selector) =>
          selector.includes('.is-overdue') &&
          selector.includes(':hover') &&
          selector.includes('.item-title')
      )
    )

    expect(overdueTitleRules.length).toBeGreaterThan(0)
    for (const rule of overdueTitleRules) {
      expect(declarationValue(rule, 'color')).toBe('var(--ink)')
      expect(declarationValue(rule, 'color')).not.toContain('var(--accent)')
    }
  })

  it('逾期标题墨色规则的特异性高于通用标题悬浮规则', () => {
    const plainTitleHover = matchingSelectors(
      (selector) =>
        selector.includes(':hover') &&
        selector.includes('.item-title') &&
        !selector.includes('.is-overdue')
    )
    const overdueTitleHover = matchingSelectors(
      (selector) =>
        selector.includes('.is-overdue') &&
        selector.includes(':hover') &&
        selector.includes('.item-title')
    )

    expect(plainTitleHover.length).toBeGreaterThan(0)
    expect(overdueTitleHover.length).toBeGreaterThan(0)
    for (const selector of overdueTitleHover) {
      expect(
        compareSpecificity(specificity(selector), specificity(plainTitleHover[0]))
      ).toBeGreaterThan(0)
    }
  })

  it('附件任务标题按钮在逾期行悬浮时保持墨色', () => {
    const linkHoverRules = matchingRules((rule) =>
      rule.selectors.some(
        (selector) => selector.includes('.attachment-task-link') && selector.includes(':hover')
      )
    )
    const overdueLinkHoverRules = matchingRules((rule) =>
      rule.selectors.some(
        (selector) =>
          selector.includes('.is-overdue') &&
          selector.includes('.attachment-task-link') &&
          selector.includes(':hover')
      )
    )

    expect(linkHoverRules.length).toBeGreaterThan(0)
    expect(overdueLinkHoverRules.length).toBeGreaterThan(0)
    for (const rule of overdueLinkHoverRules) {
      expect(declarationValue(rule, 'color')).toBe('var(--ink)')
    }
    const plainLinkHover = matchingSelectors(
      (candidate) =>
        candidate.includes('.attachment-task-link') &&
        candidate.includes(':hover') &&
        !candidate.includes('.is-overdue')
    )
    expect(plainLinkHover.length).toBeGreaterThan(0)
    for (const selector of overdueLinkHoverRules.flatMap((rule) => rule.selectors)) {
      expect(
        compareSpecificity(specificity(selector), specificity(plainLinkHover[0]))
      ).toBeGreaterThan(0)
    }
  })

  it('逾期底色与左侧标记仍沿用危险色令牌', () => {
    const overdueRules = matchingRules((rule) =>
      rule.selectors.some((selector) => selector === '.is-overdue')
    )

    expect(overdueRules.length).toBeGreaterThan(0)
    for (const rule of overdueRules) {
      expect(declarationValue(rule, 'background')).toContain('var(--danger)')
      expect(declarationValue(rule, 'box-shadow')).toContain('var(--danger)')
    }
  })
})
