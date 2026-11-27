import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { FocusSession, FocusSnapshot, FocusStats, FocusTaskTarget, TaskHelperApi, TaskTargetType } from '../../shared/api'

type Props = { api: TaskHelperApi }

function localDayKey(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
}

function formatDuration(milliseconds: number): string {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000))
  return `${String(Math.floor(seconds / 60)).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}

function formatSessionTime(value: string): string {
  return new Intl.DateTimeFormat('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' })
    .format(new Date(value))
}

type DurationDraft = {
  focusMinutes: string
  breakMinutes: string
}

function targetTypeLabel(type: TaskTargetType): string {
  return type === 'temporaryItem' ? '临时事项' : type === 'attachmentTask' ? '附件任务' : '子任务'
}

export default function FocusPage({ api }: Props): React.JSX.Element {
  const [snapshot, setSnapshot] = useState<FocusSnapshot | null>(null)
  const [targets, setTargets] = useState<FocusTaskTarget[]>([])
  const [sessions, setSessions] = useState<FocusSession[]>([])
  const [stats, setStats] = useState<FocusStats | null>(null)
  const [selectedTargetId, setSelectedTargetId] = useState<string | null>(null)
  // 时长输入使用独立草稿，轮询刷新只更新服务端设置，不覆盖用户正在输入的内容。
  const [durationDraft, setDurationDraft] = useState<DurationDraft | null>(null)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const previousPhase = useRef<'focus' | 'break' | null>(null)
  const refreshSequence = useRef(0)
  const selectedTarget = useMemo(
    () => targets.find(({ id }) => id === selectedTargetId) ?? null,
    [targets, selectedTargetId]
  )
  const focusMinutes = durationDraft?.focusMinutes ?? String(snapshot?.settings.focusMinutes ?? 25)
  const breakMinutes = durationDraft?.breakMinutes ?? String(snapshot?.settings.breakMinutes ?? 5)

  function updateDuration(field: keyof DurationDraft, value: string): void {
    setDurationDraft((current) => ({
      focusMinutes:
        field === 'focusMinutes' ? value : (current?.focusMinutes ?? focusMinutes),
      breakMinutes: field === 'breakMinutes' ? value : (current?.breakMinutes ?? breakMinutes)
    }))
  }

  const refresh = useCallback(async () => {
    const sequence = ++refreshSequence.current
    const [stateResult, targetResult, sessionResult, statsResult] = await Promise.all([
      api.focus.getState(),
      api.focus.getTargets(),
      api.focus.listSessions({}),
      api.focus.getStats({ asOfDate: localDayKey(new Date()) })
    ])
    // 已有更新的请求在途时丢弃本次结果，避免旧快照覆盖新状态导致计时回跳。
    if (sequence !== refreshSequence.current) return
    if (stateResult.ok) {
      if (previousPhase.current === 'focus' && !stateResult.data.active) setMessage('专注时段已结束，可以开始休息。')
      previousPhase.current = stateResult.data.active?.phase ?? null
      setSnapshot(stateResult.data)
    } else setError(stateResult.error.message)
    if (targetResult.ok) setTargets(targetResult.data)
    if (sessionResult.ok) setSessions(sessionResult.data)
    if (statsResult.ok) setStats(statsResult.data)
  }, [api])

  useEffect(() => {
    let disposed = false
    void Promise.resolve().then(() => {
      if (!disposed) void refresh()
    })
    const interval = window.setInterval(() => void refresh(), 1000)
    return () => {
      disposed = true
      window.clearInterval(interval)
    }
  }, [refresh])

  async function runAction(action: () => Promise<Awaited<ReturnType<TaskHelperApi['focus']['getState']>>>): Promise<void> {
    const result = await action()
    if (!result.ok) {
      setError(result.error.message)
      return
    }
    setError('')
    setMessage('')
    previousPhase.current = result.data.active?.phase ?? null
    setSnapshot(result.data)
    await refresh()
  }

  async function startFocus(): Promise<void> {
    const result = await api.focus.start({
      target: selectedTarget ? { type: selectedTarget.type, id: selectedTarget.id } : null
    })
    if (!result.ok) {
      setError(result.error.message)
      return
    }
    setSnapshot(result.data)
    previousPhase.current = result.data.active?.phase ?? null
    setMessage('')
    setError('')
  }

  async function startBreak(): Promise<void> {
    await runAction(() => api.focus.startBreak())
  }

  async function finishFocus(): Promise<void> {
    const result = await api.focus.finish()
    if (!result.ok) {
      setError(result.error.message)
      return
    }
    setSnapshot(result.data.state)
    previousPhase.current = null
    setMessage(result.data.state.active?.phase === 'break'
      ? '休息结束。'
      : result.data.session ? '已保存本次专注记录。' : '专注不足一分钟，本次没有加入历史记录。')
    setError('')
    await refresh()
  }

  async function saveDurations(event: React.FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault()
    const result = await api.focus.setDurations({ focusMinutes: Number(focusMinutes), breakMinutes: Number(breakMinutes) })
    if (!result.ok) {
      setError(result.error.message)
      return
    }
    setSnapshot((current) => current ? { ...current, settings: result.data } : current)
    setDurationDraft(null)
    setError('')
    setMessage('计时长度已保存。')
  }

  const active = snapshot?.active ?? null
  const remaining = active?.remainingMs ?? (snapshot ? snapshot.settings.focusMinutes * 60_000 : 0)
  const progress = active ? Math.min(1, active.elapsedMs / active.durationMs) : 0

  return (
    <section className="global-page focus-page">
      <header className="page-header">
        <div className="page-heading">
          <h1>专注</h1>
          <p className="page-subtitle">专注与回顾</p>
        </div>
        <form className="focus-duration-settings" onSubmit={(event) => void saveDurations(event)}>
          <label>专注<input aria-label="专注分钟数" type="number" min="1" max="180" value={focusMinutes} onChange={(event) => updateDuration('focusMinutes', event.target.value)} />分钟</label>
          <label>休息<input aria-label="休息分钟数" type="number" min="1" max="60" value={breakMinutes} onChange={(event) => updateDuration('breakMinutes', event.target.value)} />分钟</label>
          <button className="quiet-button" type="submit">保存时长</button>
        </form>
      </header>

      {error && <div className="notice-error" role="alert">{error}</div>}
      {message && <div className="focus-message" role="status">{message}</div>}

      <div className="focus-layout">
        <section className="focus-panel focus-target-panel" aria-labelledby="focus-target-title">
          <header className="panel-heading">
            <div><h2 id="focus-target-title">待专注任务</h2><span>{targets.length} 项</span></div>
          </header>
          <button
            className={`focus-target-row ${selectedTargetId === null ? 'is-selected' : ''}`}
            onClick={() => setSelectedTargetId(null)}
          >
            <span className="focus-target-icon" aria-hidden="true">◌</span>
            <span><strong>不关联任务</strong><small>开始一段独立专注</small></span>
          </button>
          {targets.length === 0 ? (
            <p className="focus-empty">目前没有待处理任务，也可以直接开始专注。</p>
          ) : targets.map((target) => (
            <button
              className={`focus-target-row ${selectedTargetId === target.id ? 'is-selected' : ''}`}
              key={`${target.type}:${target.id}`}
              aria-label={`${target.title}，${target.groupName}，${targetTypeLabel(target.type)}`}
              onClick={() => setSelectedTargetId(target.id)}
            >
              <span className="focus-target-icon" aria-hidden="true">{target.type === 'subtask' ? '↳' : '□'}</span>
              <span>
                <strong>{target.title}</strong>
                <small>{target.parentTaskTitle ? `${target.parentTaskTitle} · ` : ''}{target.groupName} · {targetTypeLabel(target.type)}</small>
              </span>
            </button>
          ))}
        </section>

        <section className="focus-panel focus-timer-panel" aria-labelledby="focus-timer-title">
          <div className="focus-timer-heading">
            <h2 id="focus-timer-title">{active?.phase === 'break' ? '休息一下' : active ? '专注中' : '准备开始'}</h2>
            <p className="page-subtitle">
              {active?.phase === 'break' ? '短暂休息' : '当前计时'}
            </p>
            {active?.target && <p>{active.target.title}{active.target.parentTaskTitle ? ` · ${active.target.parentTaskTitle}` : ''}</p>}
            {!active && selectedTarget && <p>本次任务：{selectedTarget.title}</p>}
          </div>
          <div className={`focus-clock ${active?.phase === 'break' ? 'is-break' : ''}`} aria-label={`剩余 ${formatDuration(remaining)}`}>
            <svg viewBox="0 0 220 220" aria-hidden="true">
              <circle className="focus-clock-track" cx="110" cy="110" r="98" />
              <circle className="focus-clock-progress" cx="110" cy="110" r="98" style={{ strokeDashoffset: `${616.8 * (1 - progress)}` }} />
            </svg>
            <div><strong>{formatDuration(remaining)}</strong><span>{active?.status === 'paused' ? '已暂停' : active?.phase === 'break' ? '休息' : active ? '保持专注' : `专注 ${snapshot?.settings.focusMinutes ?? 25} 分钟`}</span></div>
          </div>
          <div className="focus-controls">
            {!active ? (
              <>
                <button className="primary-button" onClick={() => void startFocus()}>开始专注</button>
                <button className="quiet-button" onClick={() => void startBreak()}>开始休息</button>
              </>
            ) : active.status === 'running' ? (
              <>
                <button className="primary-button" onClick={() => void runAction(() => api.focus.pause())}>暂停</button>
                <button className="quiet-button" aria-label={active.phase === 'focus' ? '结束专注' : '结束休息'} onClick={() => void finishFocus()}>
                  {active.phase === 'focus' ? '结束专注' : '结束休息'}
                </button>
              </>
            ) : (
              <>
                <button className="primary-button" onClick={() => void runAction(() => api.focus.resume())}>继续</button>
                <button className="quiet-button" aria-label="结束专注" onClick={() => void finishFocus()}>结束专注</button>
              </>
            )}
          </div>
        </section>

        <section className="focus-panel focus-review-panel" aria-labelledby="focus-review-title">
          <header className="panel-heading"><h2 id="focus-review-title">专注概览</h2></header>
          <div className="focus-stat-grid">
            <article><span>今日番茄</span><strong>{stats?.todayPomodoros ?? 0}</strong></article>
            <article><span>今日专注时长</span><strong>{stats?.todayMinutes ?? 0}<small> 分钟</small></strong></article>
            <article><span>累计番茄</span><strong>{stats?.totalPomodoros ?? 0}</strong></article>
            <article><span>累计专注时长</span><strong>{stats?.totalMinutes ?? 0}<small> 分钟</small></strong></article>
          </div>
          <header className="panel-heading focus-history-heading"><h2>专注记录</h2><span>最近 {sessions.length} 次</span></header>
          {sessions.length === 0 ? (
            <p className="focus-empty">完成一段专注后，记录会显示在这里。</p>
          ) : (
            <ol className="focus-session-list">
              {sessions.slice(0, 20).map((session) => (
                <li key={session.id}>
                  <span className={`focus-session-mark ${session.completed ? 'is-complete' : ''}`} aria-hidden="true">●</span>
                  <div>
                    <strong>{session.target?.title ?? (session.completed ? '独立专注' : '未关联任务')}</strong>
                    <small>{formatSessionTime(session.startedAt)} · {session.target?.groupName ?? (session.completed ? '专注完成' : '提前结束')}</small>
                  </div>
                  <span className="focus-session-duration">{Math.floor(session.durationSeconds / 60)} 分钟</span>
                </li>
              ))}
            </ol>
          )}
        </section>
      </div>
    </section>
  )
}
