/**
 * 品牌标识：一笔连续的“时波”。
 *
 * 四段竖笔高低错落并由一条曲线连成，工艺参照 MiniMax 标志的单线造型；
 * 与 `Icon.tsx` 一致使用 24×24 网格、圆头圆角描边和单一颜色，靠 currentColor 适配主题。
 */
export interface BrandMarkProps {
  /** 图形边长，默认 18px，与侧边栏文字的视觉重量匹配。 */
  size?: number
  className?: string
}

export function BrandMark({ size = 18, className }: BrandMarkProps): React.JSX.Element {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.7}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M4 15.4V9.6c0-.9.7-1.6 1.6-1.6h2.4c.9 0 1.4.7 1.4 1.6v5.8c0 .9.6 1.6 1.5 1.6h2c.9 0 1.5-.7 1.5-1.6V7.4c0-.9.6-1.6 1.5-1.6h1.9c.9 0 1.5.7 1.5 1.6v5.6c0 .9.7 1.6 1.6 1.6h.8" />
    </svg>
  )
}
