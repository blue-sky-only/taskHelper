import { useEffect, useRef, useState, type PointerEvent, type RefObject } from 'react'

type Metrics = {
  clientWidth: number
  scrollWidth: number
  scrollLeft: number
  trackWidth: number
}

type WorkspaceScrollbarProps = {
  viewportRef: RefObject<HTMLElement | null>
}

const initialMetrics: Metrics = { clientWidth: 0, scrollWidth: 0, scrollLeft: 0, trackWidth: 0 }

function WorkspaceScrollbar({ viewportRef }: WorkspaceScrollbarProps): React.JSX.Element | null {
  const [metrics, setMetrics] = useState(initialMetrics)
  const trackRef = useRef<HTMLDivElement>(null)
  const thumbRef = useRef<HTMLSpanElement>(null)
  const dragOrigin = useRef<{ pointerX: number; scrollLeft: number } | null>(null)
  const maximumScroll = Math.max(0, metrics.scrollWidth - metrics.clientWidth)

  useEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return

    const update = (): void => {
      setMetrics({
        clientWidth: viewport.clientWidth,
        scrollWidth: viewport.scrollWidth,
        scrollLeft: viewport.scrollLeft,
        trackWidth: trackRef.current?.clientWidth ?? viewport.clientWidth
      })
    }

    update()
    viewport.addEventListener('scroll', update)
    window.addEventListener('resize', update)
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update)
    observer?.observe(viewport)
    if (viewport.firstElementChild) observer?.observe(viewport.firstElementChild)
    if (trackRef.current) observer?.observe(trackRef.current)

    return () => {
      viewport.removeEventListener('scroll', update)
      window.removeEventListener('resize', update)
      observer?.disconnect()
    }
  }, [viewportRef])

  if (maximumScroll === 0) return null

  const trackWidth = metrics.trackWidth || metrics.clientWidth
  const thumbWidth = Math.min(
    trackWidth,
    Math.max(38, trackWidth * (metrics.clientWidth / metrics.scrollWidth))
  )
  const thumbRange = Math.max(0, trackWidth - thumbWidth)
  const thumbLeft = maximumScroll === 0 ? 0 : (metrics.scrollLeft / maximumScroll) * thumbRange

  const scrollToPointer = (clientX: number): void => {
    const viewport = viewportRef.current
    const track = trackRef.current
    if (!viewport || !track || maximumScroll === 0) return
    const bounds = track.getBoundingClientRect()
    viewport.scrollLeft = Math.max(
      0,
      Math.min(maximumScroll, ((clientX - bounds.left) / bounds.width) * maximumScroll)
    )
    setMetrics((current) => ({ ...current, scrollLeft: viewport.scrollLeft }))
  }

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>): void => {
    if (event.target === thumbRef.current) {
      event.preventDefault()
      event.currentTarget.setPointerCapture?.(event.pointerId)
      dragOrigin.current = { pointerX: event.clientX, scrollLeft: metrics.scrollLeft }
      return
    }
    scrollToPointer(event.clientX)
  }

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>): void => {
    const origin = dragOrigin.current
    const viewport = viewportRef.current
    if (!origin || !viewport || thumbRange === 0) return
    viewport.scrollLeft =
      origin.scrollLeft + ((event.clientX - origin.pointerX) / thumbRange) * maximumScroll
    setMetrics((current) => ({ ...current, scrollLeft: viewport.scrollLeft }))
  }

  return (
    <div
      ref={trackRef}
      className="workspace-scrollbar"
      role="scrollbar"
      aria-label="工作区横向滚动"
      aria-controls="workspace-content"
      aria-orientation="horizontal"
      aria-valuemin={0}
      aria-valuemax={Math.round(maximumScroll)}
      aria-valuenow={Math.round(metrics.scrollLeft)}
      tabIndex={0}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={() => {
        dragOrigin.current = null
      }}
      onPointerCancel={() => {
        dragOrigin.current = null
      }}
      onKeyDown={(event) => {
        const viewport = viewportRef.current
        if (!viewport) return
        const page = Math.max(40, Math.round(viewport.clientWidth * 0.8))
        if (event.key === 'ArrowRight') viewport.scrollLeft += 40
        else if (event.key === 'ArrowLeft') viewport.scrollLeft -= 40
        else if (event.key === 'PageDown') viewport.scrollLeft += page
        else if (event.key === 'PageUp') viewport.scrollLeft -= page
        else if (event.key === 'Home') viewport.scrollLeft = 0
        else if (event.key === 'End') viewport.scrollLeft = maximumScroll
        else return
        event.preventDefault()
        setMetrics((current) => ({ ...current, scrollLeft: viewport.scrollLeft }))
      }}
    >
      <span
        ref={thumbRef}
        className="workspace-scrollbar-thumb"
        style={{ width: thumbWidth, transform: `translateX(${thumbLeft}px)` }}
        aria-hidden="true"
      />
    </div>
  )
}

export default WorkspaceScrollbar
