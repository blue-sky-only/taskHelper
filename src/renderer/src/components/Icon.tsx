import type { ReactNode } from 'react'

/** 图标名称：与 src/renderer/src/assets/main.css 中的视觉规范配套。 */
export type IconName =
  | 'quadrant'
  | 'calendar'
  | 'countdown'
  | 'focus'
  | 'habit'
  | 'archive'
  | 'notification'
  | 'tag'
  | 'settings'
  | 'plus'
  | 'more'
  | 'moreVertical'
  | 'up'
  | 'down'
  | 'left'
  | 'right'
  | 'close'
  | 'check'
  | 'grip'
  | 'folder'
  | 'link'
  | 'trash'
  | 'edit'
  | 'task'

const PATHS: Record<IconName, ReactNode> = {
  quadrant: (
    <>
      <rect x="3" y="3" width="8" height="8" rx="2.5" />
      <rect x="13" y="3" width="8" height="8" rx="2.5" />
      <rect x="3" y="13" width="8" height="8" rx="2.5" />
      <rect x="13" y="13" width="8" height="8" rx="2.5" />
    </>
  ),
  calendar: (
    <>
      <rect x="3" y="5" width="18" height="16" rx="3.5" />
      <path d="M3 10h18M8 3v4M16 3v4" />
    </>
  ),
  countdown: (
    <>
      <path d="M6 3h12M6 21h12" />
      <path d="M7 3c0 5 5 6.2 5 9s-5 4-5 9" />
      <path d="M17 3c0 5-5 6.2-5 9s5 4 5 9" />
    </>
  ),
  focus: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <circle cx="12" cy="12" r="3.4" />
    </>
  ),
  habit: (
    <>
      <circle cx="12" cy="12" r="8.5" />
      <path d="m8.3 12.2 2.6 2.6 4.9-5" />
    </>
  ),
  archive: (
    <>
      <rect x="3" y="4" width="18" height="5" rx="2" />
      <path d="M5 9v9.5A1.5 1.5 0 0 0 6.5 20h11a1.5 1.5 0 0 0 1.5-1.5V9M10 13h4" />
    </>
  ),
  notification: (
    <>
      <path d="M18 15v-5a6 6 0 1 0-12 0v5l-1.5 2.2a.7.7 0 0 0 .6 1.1h13.8a.7.7 0 0 0 .6-1.1Z" />
      <path d="M10 21h4" />
    </>
  ),
  tag: (
    <>
      <path d="M3.5 11.4V4.5a1 1 0 0 1 1-1h6.9a1 1 0 0 1 .7.3l8 8a1 1 0 0 1 0 1.4l-6.9 6.9a1 1 0 0 1-1.4 0l-8-8a1 1 0 0 1-.3-.7Z" />
      <circle cx="7.8" cy="7.8" r="1.4" />
    </>
  ),
  settings: (
    <>
      <circle cx="12" cy="12" r="3" />
      <path d="M12 3.5v2M12 18.5v2M20.5 12h-2M5.5 12h-2M18 6l-1.4 1.4M7.4 16.6 6 18M18 18l-1.4-1.4M7.4 7.4 6 6" />
    </>
  ),
  plus: <path d="M12 5.5v13M5.5 12h13" />,
  more: (
    <>
      <circle cx="5.5" cy="12" r="1.4" />
      <circle cx="12" cy="12" r="1.4" />
      <circle cx="18.5" cy="12" r="1.4" />
    </>
  ),
  moreVertical: (
    <>
      <circle cx="12" cy="5.5" r="1.4" />
      <circle cx="12" cy="12" r="1.4" />
      <circle cx="12" cy="18.5" r="1.4" />
    </>
  ),
  up: <path d="m6.5 14.5 5.5-5.5 5.5 5.5" />,
  down: <path d="m6.5 9.5 5.5 5.5 5.5-5.5" />,
  left: <path d="m14.5 6.5-5.5 5.5 5.5 5.5" />,
  right: <path d="m9.5 6.5 5.5 5.5-5.5 5.5" />,
  close: <path d="m6.5 6.5 11 11M17.5 6.5l-11 11" />,
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />,
  grip: (
    <>
      <circle cx="9.5" cy="6" r="1.3" />
      <circle cx="14.5" cy="6" r="1.3" />
      <circle cx="9.5" cy="12" r="1.3" />
      <circle cx="14.5" cy="12" r="1.3" />
      <circle cx="9.5" cy="18" r="1.3" />
      <circle cx="14.5" cy="18" r="1.3" />
    </>
  ),
  folder: (
    <path d="M3.5 7.5A2.5 2.5 0 0 1 6 5h3.1a2 2 0 0 1 1.5.7l1 1.2a2 2 0 0 0 1.5.7h4.9A2.5 2.5 0 0 1 20.5 10v7.5a2.5 2.5 0 0 1-2.5 2.5H6A2.5 2.5 0 0 1 3.5 17.5Z" />
  ),
  link: (
    <>
      <path d="M10.4 13.6a4 4 0 0 0 5.7 0l2.5-2.5a4 4 0 0 0-5.7-5.7l-1.4 1.4" />
      <path d="M13.6 10.4a4 4 0 0 0-5.7 0l-2.5 2.5a4 4 0 0 0 5.7 5.7l1.4-1.4" />
    </>
  ),
  trash: (
    <>
      <path d="M4 7h16M9.5 7V5.5a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1V7" />
      <path d="M6.5 7 7.4 19a1.5 1.5 0 0 0 1.5 1.4h6.2a1.5 1.5 0 0 0 1.5-1.4L17.5 7" />
    </>
  ),
  edit: (
    <>
      <path d="M4 20.5h4.2L20 8.7a2.6 2.6 0 0 0-3.7-3.7L4.5 16.8Z" />
      <path d="m14.8 6.4 3.7 3.7" />
    </>
  ),
  task: (
    <>
      <path d="M4 6.5h9M4 12h9M4 17.5h6" />
      <path d="m16 16 2 2 3.5-4" />
    </>
  )
}

interface IconProps {
  name: IconName
  /** 图标边长，默认 16px，与正文 15px 的视觉重量匹配。 */
  size?: number
  className?: string
}

/** 线性描边图标，纯装饰用途，默认对辅助技术隐藏。 */
export function Icon({ name, size = 16, className }: IconProps): React.JSX.Element {
  return (
    <svg
      className={className}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.6}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      focusable="false"
    >
      {PATHS[name]}
    </svg>
  )
}
