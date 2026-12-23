/**
 * Welcome tour rebuilt from the "开屏导视 V2" prototype: a full-screen,
 * five-page introduction shown on first launch (and after tour version
 * bumps).
 *
 * Page 1 — brand hero with a live case diagram: the question types itself
 *          into the composer, flow lights travel the wires into the four
 *          tax skills and out comes the review report.
 * Page 2 — scenario interviews: five audience tabs with approved Lola
 *          illustrations, auto-advancing every five seconds with a progress
 *          rail, hover-to-pause and an explicit pause/resume control.
 * Page 3 — dedicated-harness reasoning board: verify / calculate / judge
 *          nodes wired into the mascot hub, with a confirmed-vs-conflict
 *          evidence toggle that swaps the execution route.
 * Page 4 — training & evaluation: the expert-correction training loop and
 *          the clickable exam-group score table with a live detail line.
 * Page 5 — local-inference setup walkthrough: a six-state mock settings
 *          window driven by an auto-playing cursor, a magnified focus panel
 *          and step controls, ending in the "open model manager" hand-off.
 *
 * Pages slide horizontally with drag-follow, arrow keys, dots and buttons.
 * Finishing or skipping always hands over to the spotlight guide via
 * `onDone`. Rendered through createPortal at document.body level.
 */
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import type { GuideKey } from './locales.ts'
import { BrandMark } from './BrandMark.tsx'
import lolaHero from './assets/lola-hero.png'
import lolaGuardian from './assets/lola-guardian.png'
import shieldLock from './assets/shield.png'
import lolaExport from './assets/lola-export.png'
import lolaInvestor from './assets/lola-investor.png'
import lolaProfessional from './assets/lola-professional.png'
import lolaAcademic from './assets/lola-academic.png'
import lolaDeveloper from './assets/lola-developer.png'
import css from './WelcomeTour.module.css'

interface WelcomeTourProps {
  t: (key: GuideKey) => string
  /** Called when the tour ends (finish or skip); the caller starts the guide. */
  onDone: () => void
  /** Resolved app palette; the CSS follows the root color-scheme on its own. */
  scheme: 'light' | 'dark'
  /** Theme snapshot revision; republishes the Windows caption tint on palette changes. */
  paletteRevision: number
}

/** Number of introduction pages. */
const PAGE_COUNT = 5

/**
 * Inert payload for off-screen slides. React 18 only forwards `inert` as a
 * string attribute while its typings declare a boolean, so bridge the two:
 * the empty string renders the attribute and keeps hidden pages out of the
 * tab order and the accessibility tree.
 */
const INERT_OFF = { inert: '' } as unknown as { inert?: boolean }

/** Shorthand for the injected translator. */
type TFn = (key: GuideKey) => string

/** Whether the user asked for reduced motion right now. */
function reducedMotion(): boolean {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/** Drag state kept in a ref so pointer moves never re-render mid-gesture. */
interface DragState {
  pointerId: number
  startX: number
  startY: number
  lastX: number
  lastT: number
  vx: number
  axis: 'x' | 'y' | null
}

/**
 * SVG text that compresses itself (spacing + glyphs) when a locale's copy
 * runs wider than the diagram slot it lives in, so every language fits the
 * fixed geometry of the case diagram.
 */
function FitText({ x, y, max, className, anchor, innerRef, children }: {
  x: number
  y: number
  max: number
  className?: string | undefined
  anchor?: 'middle' | undefined
  innerRef?: React.RefObject<SVGTextElement | null> | undefined
  children: string
}): React.ReactElement {
  const localRef = useRef<SVGTextElement>(null)
  const ref = innerRef ?? localRef
  useLayoutEffect(() => {
    const el = ref.current
    if (el === null) return
    el.removeAttribute('textLength')
    el.removeAttribute('lengthAdjust')
    if (el.getComputedTextLength() > max) {
      el.setAttribute('textLength', String(max))
      el.setAttribute('lengthAdjust', 'spacingAndGlyphs')
    }
  }, [children, max, ref])
  return (
    <text ref={ref} x={x} y={y} className={className} textAnchor={anchor}>{children}</text>
  )
}

/** Wire routes of the case diagram: composer → hub → skills → report. */
const WIRE_ROUTES = [
  'M280 100V135',
  'M153 257H143Q134 257 134 267V327Q134 342 149 348L243 384',
  'M407 257H417Q426 257 426 267V327Q426 342 411 348L317 384',
  'M280 406V450',
] as const

/**
 * Page 1 hero diagram. The question types itself into the composer while
 * flow lights travel the wires; the send glyph flips to a check once the
 * question is "sent". Reduced motion shows the finished state immediately.
 */
function HeroDiagram({ t, active }: { t: TFn; active: boolean }): React.ReactElement {
  const question = t('tourQuestion')
  const workspace = t('tourWorkspace')
  const mode = t('tourMode')
  const [typed, setTyped] = useState(0)
  const questionRef = useRef<SVGTextElement>(null)
  const caretRef = useRef<SVGPathElement>(null)
  const sendRef = useRef<SVGPathElement>(null)
  const wsRef = useRef<SVGTextElement>(null)
  const modeRef = useRef<SVGTextElement>(null)
  // The workspace/mode strip lays itself out from the measured label widths
  // so long locales (ru/es) never get squeezed into the zh-sized slots.
  const [strip, setStrip] = useState({ ws: 70, mode: 62 })
  useLayoutEffect(() => {
    const ws = wsRef.current?.getComputedTextLength() ?? 70
    const md = modeRef.current?.getComputedTextLength() ?? 62
    setStrip(s => (Math.abs(s.ws - ws) < 0.5 && Math.abs(s.mode - md) < 0.5 ? s : { ws, mode: md }))
  }, [workspace, mode])
  const chev1 = 22 + strip.ws + 8
  const lockX = chev1 + 19
  const modeX = lockX + 17
  const chev2 = modeX + strip.mode + 8

  // Typing replay, restarted whenever the page activates or the locale changes.
  useEffect(() => {
    if (!active) return
    if (reducedMotion()) {
      setTyped(question.length)
      return
    }
    setTyped(0)
    let frame = 0
    const start = performance.now()
    const render = (now: number): void => {
      const elapsed = now - start
      setTyped(Math.min(question.length, Math.floor(elapsed / 76)))
      if (elapsed < question.length * 76 + 400) frame = requestAnimationFrame(render)
    }
    frame = requestAnimationFrame(render)
    return () => { cancelAnimationFrame(frame) }
  }, [active, question])

  // Caret follows the measured text width; send flips to a check when done.
  useLayoutEffect(() => {
    const q = questionRef.current
    const caret = caretRef.current
    const send = sendRef.current
    if (q === null || caret === null || send === null) return
    caret.setAttribute('transform', `translate(${96 + q.getComputedTextLength()} 0)`)
    const done = typed >= question.length
    caret.style.opacity = done ? '0' : '1'
    send.setAttribute('d', done ? 'M-6 0L-2 4L6 -5' : 'M0 7V-6M-5 -1L0 -6L5 -1')
  }, [typed, question])

  return (
    <svg className={css.diagramSvg} viewBox="0 -35 560 585" role="img" aria-label={t('tourDiagramAria')}>
      {/* wires: base line, travelling dashes and a moving light per route */}
      <g aria-hidden="true">
        {WIRE_ROUTES.map((d, i) => (
          <g key={d}>
            <path className={css.wire} d={d} />
            <path className={css.flow} d={d} />
            <g className={css.light}>
              <circle r="7" className={css.lightHalo} />
              <circle r="3.4" className={css.lightCore} />
              <animateMotion dur="2.8s" begin={`-${(i === 2 ? 1 : i) * 0.32}s`} repeatCount="indefinite" path={d} />
            </g>
          </g>
        ))}
      </g>
      {/* workspace / mode strip above the composer */}
      <g className={css.workspace} transform="translate(79 -13)" aria-hidden="true">
        <path d="M0 -8h6l2 3h7v9H0z M1 -3h14" />
        <FitText x={22} y={3} max={210} innerRef={wsRef}>{workspace}</FitText>
        <path d={`m${chev1} -3 3 3 3 -3`} />
        <path d={`M${lockX} 0v-3a5 5 0 0 1 10 0v3m-10 -2h2v5h-2zm8 0h2v5h-2z`} />
        <FitText x={modeX} y={3} max={150} innerRef={modeRef}>{mode}</FitText>
        <path d={`m${chev2} -3 3 3 3 -3`} />
      </g>
      {/* composer: typed question, attachment chip, send button */}
      <rect className={css.box} x="72" y="4" width="416" height="96" rx="22" />
      <FitText x={94} y={40} max={380} className={css.svgT} innerRef={questionRef}>{question.slice(0, typed)}</FitText>
      <path ref={caretRef} className={css.caret} d="M0 23V43" />
      <g transform="translate(98 71)" aria-hidden="true">
        <circle r="12" className={css.attachPlusBg} />
        <path d="M-5 0H5M0 -5V5" className={css.attachPlus} />
      </g>
      <g transform="translate(121 56)">
        <rect width="196" height="29" rx="8" className={css.attachChip} />
        <path d="M11 6h9l4 4v13H11z M20 6v5h4 M14 15h7 M14 18h5" className={css.attachDoc} />
        <FitText x={32} y={20} max={158} className={css.svgS}>{t('tourAttachment')}</FitText>
      </g>
      <g transform="translate(452 70)" aria-hidden="true">
        <circle r="15" className={css.sendBg} />
        <path ref={sendRef} className={css.sendGlyph} d="M0 7V-6M-5 -1L0 -6L5 -1" />
      </g>
      {/* mascot hub */}
      <image x="118" y="102" width="324" height="270" preserveAspectRatio="xMidYMid meet" href={lolaHero} />
      <FitText x={280} y={397} max={300} anchor="middle" className={css.svgT}>LoLR Buddy Personal</FitText>
      {/* the four tax skills flanking the hub */}
      <circle cx="18" cy="257" r="3" className={css.skillDot} />
      <FitText x={28} y={262} max={112} className={css.svgK}>{t('tourSkill1')}</FitText>
      <circle cx="18" cy="305" r="3" className={css.skillDot} />
      <FitText x={28} y={310} max={112} className={css.svgK}>{t('tourSkill2')}</FitText>
      <circle cx="425" cy="257" r="3" className={css.skillDot} />
      <FitText x={435} y={262} max={122} className={css.svgK}>{t('tourSkill3')}</FitText>
      <circle cx="425" cy="305" r="3" className={css.skillDot} />
      <FitText x={435} y={310} max={122} className={css.svgK}>{t('tourSkill4')}</FitText>
      {/* report output */}
      <rect className={css.box} x="72" y="450" width="416" height="82" rx="19" />
      <circle cx="92" cy="476" r="3" className={css.skillDot} />
      <FitText x={105} y={482} max={366} className={css.svgT}>{t('tourReportTitle')}</FitText>
      <FitText x={105} y={511} max={366} className={css.svgS}>{t('tourReportNote')}</FitText>
    </svg>
  )
}

/** Interview scenarios in tab order, each with its approved illustration. */
const INTERVIEWS = [
  { tab: 'tourIvTab0', role: 'tourIvRole0', q: 'tourIvQ0', a: 'tourIvA0', tags: 'tourIvTags0', alt: 'tourIvAlt0', img: lolaExport },
  { tab: 'tourIvTab1', role: 'tourIvRole1', q: 'tourIvQ1', a: 'tourIvA1', tags: 'tourIvTags1', alt: 'tourIvAlt1', img: lolaInvestor },
  { tab: 'tourIvTab2', role: 'tourIvRole2', q: 'tourIvQ2', a: 'tourIvA2', tags: 'tourIvTags2', alt: 'tourIvAlt2', img: lolaProfessional },
  { tab: 'tourIvTab3', role: 'tourIvRole3', q: 'tourIvQ3', a: 'tourIvA3', tags: 'tourIvTags3', alt: 'tourIvAlt3', img: lolaAcademic },
  { tab: 'tourIvTab4', role: 'tourIvRole4', q: 'tourIvQ4', a: 'tourIvA4', tags: 'tourIvTags4', alt: 'tourIvAlt4', img: lolaDeveloper },
] as const satisfies readonly { tab: GuideKey; role: GuideKey; q: GuideKey; a: GuideKey; tags: GuideKey; alt: GuideKey; img: string }[]

/** Auto-advance period of the interview carousel, in milliseconds. */
const INTERVIEW_PERIOD = 5000

/**
 * Page 2 interview carousel. Five audience tabs each open a question/answer
 * card with its Lola illustration; the deck starts on the first scenario and
 * auto-advances every five seconds behind a progress rail, pauses while
 * hovered, and offers an explicit pause/resume control. Reduced motion
 * disables the autoplay entirely.
 */
function InterviewScene({ t, active }: { t: TFn; active: boolean }): React.ReactElement {
  const [idx, setIdx] = useState(0)
  const [playing, setPlaying] = useState(() => !reducedMotion())
  const [hover, setHover] = useState(false)
  const running = active && playing && !hover && !reducedMotion()

  // Entering the page restarts the deck from the first scenario.
  useEffect(() => {
    if (!active) return
    setIdx(0)
    setPlaying(!reducedMotion())
  }, [active])

  useEffect(() => {
    if (!running) return
    const timer = window.setTimeout(() => { setIdx(i => (i + 1) % INTERVIEWS.length) }, INTERVIEW_PERIOD)
    return () => { clearTimeout(timer) }
  }, [running, idx])

  const current = INTERVIEWS[idx] ?? INTERVIEWS[0]
  // CJK decks break the title after its leading comma, exactly like the proto.
  const ivPost = t('tourIvTitlePost')
  const ivPostLead = /^[，。、；：！？]/.exec(ivPost)?.[0] ?? ''

  return (
    <div className={css.interviewScene}>
      <div className={css.ivIntro}>
        <h1 className={`${css.ivTitle} ${css.reveal}`} style={{ '--i': 0 } as React.CSSProperties}>
          {t('tourIvTitlePre')}{'\u200B'}<span className={css.hl}>{t('tourIvTitleHl')}</span>
          {ivPostLead !== '' ? <>{ivPostLead}<br /></> : null}{ivPost.slice(ivPostLead.length)}
        </h1>
        <p className={css.reveal} style={{ '--i': 1 } as React.CSSProperties}>{t('tourIvP1')}</p>
        <p className={css.reveal} style={{ '--i': 2 } as React.CSSProperties}>{t('tourIvP2')}</p>
      </div>
      <section
        className={`${css.ivStage} ${running ? css.ivRunning : ''} ${css.reveal}`}
        style={{ '--i': 2, '--iv-period': `${INTERVIEW_PERIOD}ms` } as React.CSSProperties}
        aria-label={t('tourIvStageAria')}
        onMouseEnter={(): void => { setHover(true) }}
        onMouseLeave={(): void => { setHover(false) }}
      >
        <div className={css.ivNav} role="group" aria-label={t('tourIvNavAria')}>
          {INTERVIEWS.map((iv, i) => (
            <button key={iv.tab} type="button" aria-pressed={i === idx} onClick={(): void => { setIdx(i) }}>
              {t(iv.tab)}
            </button>
          ))}
        </div>
        <div className={css.ivPanels}>
          <div className={css.ivCard} key={idx}>
            <div className={css.ivImage}>
              <img src={current.img} alt={t(current.alt)} decoding="async" />
            </div>
            <div className={css.ivText}>
              <div className={css.ivRole}>{t(current.role)}</div>
              <h2>{t(current.q)}</h2>
              <div className={css.ivAnswer}>
                <b>LoLR Buddy Personal</b>
                <p>{t(current.a)}</p>
              </div>
              <div className={css.ivTags}>{t(current.tags)}</div>
            </div>
          </div>
        </div>
        <div className={css.ivControls}>
          <span>{t('tourIvScenes')}</span>
          <div className={css.ivProgress} key={`${idx}-${running}`} aria-hidden="true" />
          <button type="button" onClick={(): void => { setPlaying(p => !p) }}>
            {playing ? t('tourIvPause') : t('tourIvResume')}
          </button>
        </div>
      </section>
    </div>
  )
}

/** Evidence states of the reasoning board. */
type RouteMode = 'confirmed' | 'conflict'

/**
 * Page 3 reasoning board. Three process nodes wire into the mascot hub and
 * on into the execution route; the route flips between the confirmed and
 * conflict evidence states every 3.4s (6s after a manual pick), redraws its
 * wires on layout changes and pauses while the document is hidden.
 */
function InferenceScene({ t, active }: { t: TFn; active: boolean }): React.ReactElement {
  const [mode, setMode] = useState<RouteMode>('confirmed')
  const [tick, setTick] = useState(0)
  const delayRef = useRef(3400)
  const layoutRef = useRef<HTMLDivElement>(null)
  const wiresRef = useRef<SVGSVGElement>(null)

  // Re-measure the wire geometry from the live layout: nodes → hub → art →
  // output on desktop, nodes ↓ hub ↓ art ↓ output on narrow screens.
  const drawWires = useCallback((): void => {
    const layout = layoutRef.current
    const svg = wiresRef.current
    if (layout === null || svg === null || !layout.clientWidth) return
    const base = layout.getBoundingClientRect()
    const rect = (el: Element): { l: number; r: number; t: number; b: number; cx: number; cy: number } => {
      const r = el.getBoundingClientRect()
      return {
        l: r.left - base.left, r: r.right - base.left,
        t: r.top - base.top, b: r.bottom - base.top,
        cx: (r.left + r.right) / 2 - base.left, cy: (r.top + r.bottom) / 2 - base.top,
      }
    }
    const cards = [...layout.querySelectorAll('[data-node]')].map(rect)
    const artEl = layout.querySelector('[data-art]')
    const mascotEl = layout.querySelector('[data-mascot]')
    const outEl = layout.querySelector('[data-output]')
    const mid = cards[1]
    const hub = svg.querySelector('circle')
    if (!artEl || !mascotEl || !outEl || !mid || !hub || cards.length < 3) return
    const art = rect(artEl)
    const mascot = rect(mascotEl)
    const out = rect(outEl)
    const paths = svg.querySelectorAll('path')
    svg.setAttribute('viewBox', `0 0 ${base.width} ${base.height}`)
    if (window.matchMedia('(max-width: 900px)').matches) {
      const hy = (Math.max(...cards.map(c => c.b)) + art.t) / 2
      const hx = art.cx
      cards.forEach((c, i) => { paths[i]?.setAttribute('d', `M ${c.cx} ${c.b} V ${hy} H ${hx}`) })
      paths[3]?.setAttribute('d', `M ${hx} ${hy} V ${art.t}`)
      paths[4]?.setAttribute('d', `M ${mascot.cx} ${mascot.b} V ${out.t}`)
      hub.setAttribute('cx', String(hx))
      hub.setAttribute('cy', String(hy))
    } else {
      const hx = (Math.max(...cards.map(c => c.r)) + art.l) / 2
      const hy = mid.cy
      cards.forEach((c, i) => {
        const p = paths[i]
        if (!p) return
        if (i === 1) { p.setAttribute('d', `M ${c.r} ${hy} H ${hx}`); return }
        const r = Math.min(9, Math.abs(hy - c.cy) / 2)
        const dir = i === 0 ? 1 : -1
        p.setAttribute('d', `M ${c.r} ${c.cy} H ${hx - r} Q ${hx} ${c.cy} ${hx} ${c.cy + dir * r} V ${hy}`)
      })
      paths[3]?.setAttribute('d', `M ${hx} ${hy} H ${art.l}`)
      paths[4]?.setAttribute('d', `M ${art.r} ${hy} H ${out.l}`)
      hub.setAttribute('cx', String(hx))
      hub.setAttribute('cy', String(hy))
    }
  }, [])

  useEffect(() => {
    const layout = layoutRef.current
    if (layout === null) return
    const frame = requestAnimationFrame(drawWires)
    const observer = new ResizeObserver(drawWires)
    observer.observe(layout)
    window.addEventListener('resize', drawWires)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('resize', drawWires)
    }
  }, [active, t, drawWires])

  // Entering the page resets the route to the confirmed state.
  useEffect(() => {
    if (!active) return
    delayRef.current = 3400
    setMode('confirmed')
  }, [active])

  // Auto-toggle loop; reschedules on every state change and on visibility.
  useEffect(() => {
    if (!active || reducedMotion()) return
    let timer = 0
    if (!document.hidden) {
      timer = window.setTimeout(() => {
        delayRef.current = 3400
        setMode(m => (m === 'confirmed' ? 'conflict' : 'confirmed'))
      }, delayRef.current)
    }
    const onVisibility = (): void => { if (!document.hidden) setTick(v => v + 1) }
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      clearTimeout(timer)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [active, mode, tick])

  const pick = (m: RouteMode): void => {
    delayRef.current = 6000
    setMode(m)
    setTick(v => v + 1)
  }

  const confirmed = mode === 'confirmed'

  return (
    <div className={css.boundary} data-mode={mode}>
      <div className={css.boundhead}>
        <b>{t('tourInfCase')}</b>
        <span>LoLR TaxLexis v0.8</span>
      </div>
      <div className={css.reasonLayout} ref={layoutRef}>
        <svg className={css.reasonWires} ref={wiresRef} aria-hidden="true" preserveAspectRatio="none">
          <path className={css.wireBranch} />
          <path className={css.wireBranch} />
          <path className={css.wireBranch} />
          <path className={css.wireTrunk} />
          <path className={css.wireTrunk} />
          <circle className={css.wireHub} r="3.5" />
        </svg>
        <div className={css.reasonNodes}>
          {([1, 2, 3] as const).map(n => (
            <div key={n} className={css.reasonNode} data-node={n === 1 ? 'verify' : n === 2 ? 'calculate' : 'judge'}>
              <b><span className={css.nodeIcon}>{`0${n}`}</span>{t(`tourNode${n}Title` as GuideKey)}</b>
              <p>{t(`tourNode${n}Text` as GuideKey)}</p>
            </div>
          ))}
        </div>
        <div className={css.reasonMascot} data-mascot>
          <div className={css.reasonArt} data-art>
            <div className={css.privacyArt}>
              <img src={lolaGuardian} alt={t('tourGuardianAlt')} />
              <img className={css.shield} src={shieldLock} alt={t('tourShieldAlt')} />
            </div>
          </div>
          <b>LoLR Buddy Personal</b>
          <span>{t('tourInfKicker')}</span>
        </div>
        <div className={css.reasonOutput} data-output>
          <div className={css.reasonToggle} role="group" aria-label={t('tourRouteToggleAria')}>
            <button type="button" aria-pressed={confirmed} onClick={(): void => { pick('confirmed') }}>{t('tourRouteConfirmed')}</button>
            <button type="button" aria-pressed={!confirmed} onClick={(): void => { pick('conflict') }}>{t('tourRouteConflict')}</button>
          </div>
          <div className={css.routeContent} key={mode} aria-live="polite">
            <small>{confirmed ? t('tourRouteCLabel') : t('tourRouteXLabel')}</small>
            <strong>{confirmed ? t('tourRouteCTitle') : t('tourRouteXTitle')}</strong>
            <p>{confirmed ? t('tourRouteCCopy') : t('tourRouteXCopy')}</p>
            <div className={css.routeResult}>{confirmed ? t('tourRouteCResult') : t('tourRouteXResult')}</div>
          </div>
        </div>
      </div>
      <div className={css.boundfoot}>
        <svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true" className={css.shackle}>
          <rect x="3" y="7" width="10" height="7" rx="2" stroke="currentColor" strokeWidth="1.5" />
          <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" stroke="currentColor" strokeWidth="1.5" />
        </svg>
        {t('tourInfFoot')}
      </div>
    </div>
  )
}

/** Exam groups and their per-item deltas against the best generic model. */
const SCORE_ROWS = [
  ['CPA', [4.8, 4.5, 5.7, 5.1]],
  ['CTA', [5.3, 5.9, 6, 6.3]],
  ['EA', [2.3, 2.7, 2, -1.5]],
  ['ATX-UK', [1.5, 1.2, 1.7, 2]],
  ['HKCTA', [3.1, 3.1, 4, 4.4]],
] as const satisfies readonly (readonly [string, readonly number[]])[]

/** Format a score delta with its explicit sign, one decimal. */
function deltaLabel(v: number): string {
  return (v > 0 ? '+' : '') + v.toFixed(1)
}

/**
 * Page 4 training & evaluation. The left panel traces the expert-correction
 * loop through its online/offline branches; the right panel shows the 19/20
 * headline and the clickable score table whose cells fill the detail line.
 */
function EvaluationScene({ t }: { t: TFn }): React.ReactElement {
  const [selected, setSelected] = useState<readonly [number, number]>([0, 0])
  const [selR, selC] = selected
  const itemKey = `tourScoreItem${selC + 1}` as GuideKey
  const row = SCORE_ROWS[selR] ?? SCORE_ROWS[0]
  const value = row[1][selC] ?? 0
  const detail = selR === 0 && selC === 0
    ? t('tourScoreDetailFirst')
    : t('tourScoreDetailTpl')
      .replace('{group}', row[0])
      .replace('{item}', t(itemKey))
      .replace('{delta}', deltaLabel(value))

  return (
    <div className={css.boundary}>
      <div className={css.boundhead}>
        <b>LoLR TaxLexis v0.8 · {t('tourEvalBoardTitle')}</b>
        <span>{t('tourEvalBoardTag')}</span>
      </div>
      <div className={css.evalLayout}>
        <div className={css.trainingPanel}>
          <div className={css.trainTop}>{t('tourTrainTop')}</div>
          <svg className={css.trainConnect} viewBox="0 0 400 45" preserveAspectRatio="none" aria-hidden="true">
            <path d="M200 0 V12 M200 12 H100 Q90 12 90 22 V45 M200 12 H300 Q310 12 310 22 V45" />
            <path d="M85 39 L90 45 L95 39 M305 39 L310 45 L315 39" />
            <circle className={css.trainJunction} cx="200" cy="12" r="3" />
          </svg>
          <div className={css.trainBranches}>
            <div>
              <b>{t('tourTrainOnline')}</b>
              <p>{t('tourTrainOnlineText')}</p>
            </div>
            <div>
              <b>{t('tourTrainOffline')}</b>
              <p>{t('tourTrainOfflineText')}</p>
            </div>
          </div>
          <svg className={css.trainConnect} viewBox="0 0 400 45" preserveAspectRatio="none" aria-hidden="true">
            <path d="M90 0 V22 Q90 32 100 32 H200 M310 0 V22 Q310 32 300 32 H200 M200 32 V45 M195 39 L200 45 L205 39" />
            <circle className={css.trainJunction} cx="200" cy="32" r="3" />
          </svg>
          <div className={css.trainBottom}>{t('tourTrainBottom')}</div>
          <p className={css.trainNote}>{t('tourTrainNote')}</p>
        </div>
        <div className={css.scorePanel}>
          <div className={css.scoreSummary}>
            <strong>19<span>/20</span></strong>
            <div>
              <b>{t('tourScoreHeadline')}</b>
              <p>{t('tourScoreSub')}</p>
            </div>
          </div>
          <div className={css.scoreTable} role="group" aria-label={t('tourScoreTableAria')}>
            <span className={`${css.scoreLabel} ${css.rowLabel}`}>{t('tourScoreColGroup')}</span>
            {([1, 2, 3, 4] as const).map(n => (
              <span key={n} className={css.scoreLabel}>{t(`tourScoreItem${n}` as GuideKey)}</span>
            ))}
            {SCORE_ROWS.map(([group, values], r) => (
              <Fragment key={group}>
                <span className={`${css.scoreLabel} ${css.rowLabel}`}>{group}</span>
                {values.map((v, c) => {
                  const label = deltaLabel(v)
                  const item = t(`tourScoreItem${c + 1}` as GuideKey)
                  return (
                    <button
                      key={`${group}-${c}`}
                      type="button"
                      className={v < 0 ? css.negative : undefined}
                      aria-pressed={r === selR && c === selC}
                      aria-label={t('tourScoreAriaTpl').replace('{group}', group).replace('{item}', item).replace('{delta}', label)}
                      onClick={(): void => { setSelected([r, c]) }}
                    >
                      {label}
                    </button>
                  )
                })}
              </Fragment>
            ))}
          </div>
          <p className={css.scoreDetail} aria-live="polite">{detail}</p>
        </div>
      </div>
      <div className={css.evalFoot}>{t('tourEvalFoot')}</div>
    </div>
  )
}

/** Navigation callback of the mock settings window. */
type GoFn = (n: number) => void

/** The three content tabs of the mock Local inference section. */
function MockTabs({ t, active, go }: { t: TFn; active: number; go: GoFn }): React.ReactElement {
  return (
    <div className={css.mockTabs}>
      <button type="button" data-go="0" className={active === 0 ? css.mockTabActive : undefined} onClick={(): void => { go(0) }}>{t('tourSetupStep0')}</button>
      <button type="button" data-go="1" className={active === 1 ? css.mockTabActive : undefined} onClick={(): void => { go(1) }}>{t('tourSetupStep1')}</button>
      <button type="button" data-go="3" className={active === 2 ? css.mockTabActive : undefined} onClick={(): void => { go(3) }}>{t('tourSetupStep3')}</button>
    </div>
  )
}

/** The recommended engine card — the focus target of step 1. */
function EngineCard({ t }: { t: TFn }): React.ReactElement {
  return (
    <div className={`${css.mockCard} ${css.mockEngine}`} data-focus="true">
      <div className={css.mockCardHead}>
        <strong>llama.cpp macOS Intel</strong>
        <span className={`${css.mockTag} ${css.mockTagGood}`}>{t('tourTagReady')}</span>
      </div>
      <small>{t('tourHwEngineDesc')}</small>
      <span className={`${css.mockTag} ${css.mockTagBlue}`}>{t('tourTagRecommend')}</span>{' '}
      <span className={css.mockTag}>{t('tourTagBackendCpu')}</span>{' '}
      <span className={css.mockTag}>GGUF</span>
    </div>
  )
}

/** The 0.8B market card — the focus target of step 2. */
function MarketCardFocus({ t, go }: { t: TFn; go: GoFn }): React.ReactElement {
  return (
    <div className={css.mockCard} data-focus="true">
      <div className={css.mockCardHead}>
        <strong>LuoGe-Qwen3.5-0.8B-GGUF</strong>
        <span className={`${css.mockTag} ${css.mockTagGood}`}>ModelScope</span>
      </div>
      <small>{t('tourModelMeta')}</small>
      <span className={css.mockTag}>GGUF</span>{' '}
      <span className={css.mockTag}>0.8B</span>
      <div className={css.mockActions}>
        <button type="button" className={css.mockAction} data-go="2" onClick={(): void => { go(2) }}>{t('tourDownload')}</button>
      </div>
    </div>
  )
}

/** The installed-model card — focus of steps 4 and 6. */
function MyModelCard({ t, go, loaded }: { t: TFn; go: GoFn; loaded: boolean }): React.ReactElement {
  return (
    <div className={css.mockCard} data-focus="true">
      <div className={css.mockCardHead}>
        <strong>unsloth/Qwen3.5 0.8B</strong>
        <span className={`${css.mockTag} ${css.mockTagGood}`}>{loaded ? t('tourLoadedCount') : t('tourTagComplete')}</span>
      </div>
      <small>{t('tourFromModelScope')}</small>
      <span className={css.mockTag}>GGUF</span>{' '}
      <span className={`${css.mockTag} ${css.mockTagBlue}`}>Q4_K_M</span>{' '}
      <span className={css.mockTag}>{t('tourOneFile')}</span>
      <p className={css.mockMuted}>{t('tourUsage532')}</p>
      <div className={css.mockActions}>
        {loaded
          ? <button type="button" className={`${css.mockAction} ${css.mockOutline}`} disabled>{t('tourUnload')}</button>
          : <button type="button" className={css.mockAction} data-go="4" onClick={(): void => { go(4) }}>{t('tourLoad')}</button>}
      </div>
    </div>
  )
}

/** The Q4_K_M quant row — the focus target of step 3. */
function QuantRowFocus({ t, go }: { t: TFn; go: GoFn }): React.ReactElement {
  return (
    <div className={css.mockQuantRow} data-focus="true">
      <div>
        <b>Qwen3.5-0.8B-Q4_K_M</b>
        <small>532.5 MB · {t('tourOneFile')}</small>
      </div>
      <button type="button" className={css.mockAction} data-go="3" onClick={(): void => { go(3) }}>{t('tourDownload')}</button>
    </div>
  )
}

/** One labelled field of the load dialog. */
function Field({ name, value, wide }: { name: string; value: string; wide?: boolean | undefined }): React.ReactElement {
  return (
    <div className={wide ? `${css.mockField} ${css.mockFieldWide}` : css.mockField}>
      {name}
      <div>{value}</div>
    </div>
  )
}

/** The parameter grid — the focus target of step 5. */
function FieldsBlock({ t }: { t: TFn }): React.ReactElement {
  return (
    <div className={css.mockFields} data-focus="true">
      <Field wide name={t('tourFieldFile')} value="Qwen3.5-0.8B-Q4_K_M.gguf (532.5 MB) ⌄" />
      <Field wide name={t('tourFieldMmproj')} value={`${t('tourNoLoad')} ⌄`} />
      <Field wide name={t('tourFieldEngine')} value="llama.cpp macOS Intel (cpu) ⌄" />
      <Field name={t('tourFieldCtx')} value="65536" />
      <Field name={t('tourFieldGpuLayers')} value="-1" />
      <Field name={t('tourFieldThreads')} value="4" />
      <Field name={t('tourFieldTemp')} value="0.8" />
    </div>
  )
}

/** Cancel/load actions of the load dialog (also magnified in step 5). */
function LoadActions({ t, go }: { t: TFn; go: GoFn }): React.ReactElement {
  return (
    <div className={css.mockActions}>
      <button type="button" className={`${css.mockAction} ${css.mockOutline}`} data-go="3" onClick={(): void => { go(3) }}>{t('tourCancel')}</button>
      <button type="button" className={css.mockAction} data-go="5" onClick={(): void => { go(5) }}>{t('tourLoad')}</button>
    </div>
  )
}

/** The auto-playing cursor glyph shared by the window and the zoom panel. */
function CursorGlyph(): React.ReactElement {
  return (
    <svg viewBox="0 0 22 26" width="22" height="26">
      <path d="M2 2l17 12-8 1-4 9z" className={css.cursorPath} />
    </svg>
  )
}

/**
 * Page 5 setup walkthrough. A six-state mock settings window plays itself:
 * the cursor glides to the next action, "clicks" it and advances; the zoom
 * panel magnifies the focused region with its own cursor. Any manual step,
 * tab or action takes over from the autoplay; replay hands it back. The
 * panel's action bar carries the status line, replay and the model-management
 * hand-off, so the whole page keeps the height of the other four.
 */
function SetupScene({ t, active, onDone }: { t: TFn; active: boolean; onDone: () => void }): React.ReactElement {
  const [step, setStep] = useState(0)
  const [playing, setPlaying] = useState(() => !reducedMotion())
  const [cycle, setCycle] = useState(0)
  const tourRef = useRef<HTMLDivElement>(null)
  const windowRef = useRef<HTMLDivElement>(null)
  const contentRef = useRef<HTMLDivElement>(null)
  const modalRef = useRef<HTMLDivElement>(null)
  const cursorRef = useRef<HTMLDivElement>(null)
  const zoomRef = useRef<HTMLDivElement>(null)
  const zoomViewportRef = useRef<HTMLDivElement>(null)
  const zoomCursorRef = useRef<HTMLDivElement>(null)

  /** Any manual navigation stops the autoplay and jumps to the state. */
  const manual = useCallback((n: number): void => {
    setPlaying(false)
    setStep(Math.max(0, Math.min(5, n)))
    setCycle(c => c + 1)
  }, [])

  // Entering the page restarts the walkthrough from the hardware step.
  useEffect(() => {
    if (!active) return
    setStep(0)
    setPlaying(!reducedMotion())
    setCycle(c => c + 1)
  }, [active])

  // Returning to a visible document re-runs the current state's choreography.
  useEffect(() => {
    const onVisibility = (): void => { if (!document.hidden && active) setCycle(c => c + 1) }
    document.addEventListener('visibilitychange', onVisibility)
    return () => { document.removeEventListener('visibilitychange', onVisibility) }
  }, [active])

  // State choreography: mark the focus region and action target, scroll them
  // into view, glide both cursors over and schedule the click + advance.
  useLayoutEffect(() => {
    const tour = tourRef.current
    const win = windowRef.current
    const content = contentRef.current
    const modalLayer = modalRef.current
    const cursor = cursorRef.current
    const zoom = zoomRef.current
    const zoomViewport = zoomViewportRef.current
    const zoomCursor = zoomCursorRef.current
    if (!tour || !win || !content || !modalLayer || !cursor || !zoom || !zoomViewport || !zoomCursor) return
    const focusCls = css.mockFocus ?? 'mockFocus'
    const targetCls = css.mockActionTarget ?? 'mockActionTarget'
    const clickCls = css.mockCursorClick ?? 'mockCursorClick'
    for (const el of tour.querySelectorAll(`.${focusCls}`)) el.classList.remove(focusCls)
    for (const el of tour.querySelectorAll(`.${targetCls}`)) el.classList.remove(targetCls)
    cursor.classList.remove(clickCls)
    zoomCursor.classList.remove(clickCls)

    const modalShown = step === 2 || step === 4
    const scope: HTMLElement = modalShown ? modalLayer : content
    const target = scope.querySelector<HTMLElement>('[data-focus]')
    const button = step === 5 ? null : scope.querySelector<HTMLButtonElement>(`[data-go="${step + 1}"]:not(:disabled)`)
    target?.classList.add(focusCls)
    button?.classList.add(targetCls)
    content.scrollTop = 0

    const timers: number[] = []
    let frame = 0

    /** Scroll the focus region (and its action) into the visible content area. */
    const fit = (): void => {
      const box = modalShown ? modalLayer.querySelector<HTMLElement>('.mock-modal-box') : content
      if (!box || !target) return
      const base = box.getBoundingClientRect()
      const r = target.getBoundingClientRect()
      const b = button?.getBoundingClientRect()
      if (base.height === 0) return
      const top = b ? Math.min(r.top, b.top) : r.top
      const bottom = b ? Math.max(r.bottom, b.bottom) : r.bottom
      if (bottom > base.bottom - 10 || top < base.top + 8) {
        const span = bottom - top
        const desired = span < base.height - 24
          ? (top + bottom) / 2 - (base.top + base.height / 2)
          : bottom - base.bottom + 12
        box.scrollTop = Math.max(0, Math.min(box.scrollHeight - box.clientHeight, box.scrollTop + desired))
      }
    }

    /** Park a cursor at the centre of its action button, or hide it. */
    const place = (cursorEl: HTMLElement, baseEl: HTMLElement, btn: HTMLElement | null): void => {
      if (!btn) { cursorEl.style.visibility = 'hidden'; return }
      const r = btn.getBoundingClientRect()
      const base = baseEl.getBoundingClientRect()
      if (!base.width || !r.width) return
      cursorEl.style.visibility = 'visible'
      cursorEl.style.transform = `translate(${r.left - base.left + r.width / 2 - 2}px,${r.top - base.top + r.height / 2 - 2}px)`
    }

    /**
     * Shrink the magnified detail to the fixed pane so every state — including
     * the tall load dialog — keeps the panel at one constant height.
     */
    const fitZoom = (): void => {
      const natural = zoom.offsetHeight
      const pad = getComputedStyle(zoomViewport)
      const room = zoomViewport.clientHeight - parseFloat(pad.paddingTop) - parseFloat(pad.paddingBottom) - 4
      if (!natural || room <= 0) return
      zoom.style.setProperty('--zoom-fit', Math.min(1, room / natural).toFixed(3))
    }

    const position = (): void => {
      fit()
      fitZoom()
      place(cursor, win, button)
      place(zoomCursor, zoomViewport, step === 5 ? null : zoom.querySelector<HTMLButtonElement>(`[data-go="${step + 1}"]:not(:disabled)`))
    }

    const reduced = reducedMotion()
    fitZoom()
    frame = requestAnimationFrame(() => {
      fit()
      fitZoom()
      if (step === 5) {
        cursor.style.visibility = 'hidden'
        zoomCursor.style.visibility = 'hidden'
        return
      }
      cursor.style.visibility = 'visible'
      zoomCursor.style.visibility = 'visible'
      if (!playing || reduced) { position(); return }
      // Move deliberately from a short offset; click only just before the
      // next UI state, matching the prototype's choreography.
      for (const c of [cursor, zoomCursor]) {
        c.style.transition = 'none'
        c.style.transform = 'translate(12px,14px)'
        void c.offsetWidth
        c.style.transition = ''
      }
      timers.push(window.setTimeout(position, 550))
      timers.push(window.setTimeout(() => {
        cursor.classList.add(clickCls)
        zoomCursor.classList.add(clickCls)
      }, 3500))
    })
    if (playing && active && !document.hidden && !reduced) {
      timers.push(window.setTimeout(() => {
        if (!document.hidden) setStep(s => (s + 1) % 6)
      }, step === 5 ? 3600 : 4200))
    }
    const onResize = (): void => { position() }
    window.addEventListener('resize', onResize)
    return () => {
      for (const id of timers) clearTimeout(id)
      cancelAnimationFrame(frame)
      cursor.classList.remove(clickCls)
      zoomCursor.classList.remove(clickCls)
      window.removeEventListener('resize', onResize)
    }
  }, [step, playing, active, cycle, t])

  const noop: GoFn = () => {}
  const zoomContent = step === 0
    ? <><MockTabs t={t} active={0} go={noop} /><EngineCard t={t} /></>
    : step === 1
      ? <MarketCardFocus t={t} go={noop} />
      : step === 2
        ? <QuantRowFocus t={t} go={noop} />
        : step === 3
          ? <MyModelCard t={t} go={noop} loaded={false} />
          : step === 4
            ? <><FieldsBlock t={t} /><LoadActions t={t} go={noop} /></>
            : <MyModelCard t={t} go={noop} loaded />

  const copyTitle = t(`tourCopy${step}Title` as GuideKey)
  const copyText = t(`tourCopy${step}Text` as GuideKey)
  const status = t('tourSetupStatusTpl').replace('{state}', t(`tourCopy${step}State` as GuideKey))

  return (
    <div className={css.setupScene}>
      <div className={css.heading}>
        <h1 className={`${css.sceneTitle} ${css.setupTitle} ${css.reveal}`} style={{ '--i': 0 } as React.CSSProperties}>
          <span className={css.setupTitleText}>
            {t('tourStartTitlePre')}{'\u200B'}<span className={css.hl}>{t('tourStartTitleHl')}</span>{'\u200B'}{t('tourStartTitlePost')}
          </span>
          <span className={css.setupTitleModel} aria-hidden="true"><span className={css.setupModelArrow} /></span>
        </h1>
        <p className={`${css.sceneSub} ${css.reveal}`} style={{ '--i': 1 } as React.CSSProperties}>{t('tourSetupDesc')}</p>
      </div>
      <div
        className={`${css.setupTour} ${css.reveal}`}
        style={{ '--i': 2 } as React.CSSProperties}
        ref={tourRef}
        data-tour-step={step}
      >
        <div className={css.setupTop}>
          <div className={css.setupSteps} role="group" aria-label={t('tourSetupStepsAria')}>
            {([0, 1, 2, 3, 4] as const).map(i => (
              <button
                key={i}
                type="button"
                data-step={i}
                aria-current={i === Math.min(4, step)}
                onClick={(): void => { manual(i) }}
              >
                {`0${i + 1} ${t(`tourSetupStep${i}` as GuideKey)}`}
              </button>
            ))}
          </div>
          <button
            type="button"
            className={css.setupPlay}
            aria-label={playing ? t('tourSetupPauseAria') : t('tourSetupPlayAria')}
            onClick={(): void => { setPlaying(p => !p); setCycle(c => c + 1) }}
          >
            {playing ? t('tourSetupPause') : t('tourSetupPlay')}
          </button>
        </div>
        <div className={css.setupGrid}>
          <div className={css.mockWindow} ref={windowRef} role="img" aria-label={t('tourMockAria')}>
            <div className={css.mockTitlebar} aria-hidden="true">
              <i /><i /><i />
              <span>LoLR Buddy Personal</span>
              <b>{t('tourMockDemoTag')}</b>
            </div>
            <div className={css.mockApp}>
              <aside className={css.mockAppSidebar} aria-hidden="true">
                <b>LoLR Buddy</b>
                <span>＋ {t('tourMockNewChat')}</span>
                <span>{t('tourMockPlugins')}</span>
                <span>{t('tourMockAutomation')}</span>
                <span>{t('tourMockMore')}</span>
                <small>{t('tourMockWorkspaces')}</small>
                <span>▱ {t('tourWorkspace')}</span>
                <span className={css.mockAppSetting}>⚙ {t('tourMockSettings')}</span>
              </aside>
              <div className={css.mockAppMain} aria-hidden="true"><div className={css.mockPlaceholder} /></div>
              <div className={css.mockSettings}>
                <div className={css.mockSettingsHead}>
                  <b>{t('tourMockSettings')}</b>
                  <span>{t('tourMockOpenConfig')}　×</span>
                </div>
                <div className={css.mockSettingsGrid}>
                  <aside className={css.mockSettingsNav} aria-hidden="true">
                    <span>⚙ {t('tourMockNavGeneral')}</span>
                    <span>◫ {t('tourMockNavModels')}</span>
                    <button type="button" className={css.mockSelected} data-go="0" onClick={(): void => { manual(0) }}>{t('tourMockNavLocal')}</button>
                    <span>♧ {t('tourMockNavPresets')}</span>
                  </aside>
                  <div className={css.mockContent} ref={contentRef}>
                    {step === 0 ? (
                      <>
                        <h3>{t('tourSetupStep0')}</h3>
                        <p>{t('tourHwDesc')}</p>
                        <MockTabs t={t} active={0} go={manual} />
                        <div className={`${css.mockCard} ${css.mockDevice}`}>
                          <strong>▣ MacBook Pro</strong>
                          <small>macOS 16.5 · {t('tourHwDevice')}</small>
                        </div>
                        <div className={css.mockHardware}>
                          <div className={css.mockCard}><small>CPU</small><strong>Intel Core i9-9880H</strong><small>{t('tourHwCpuSpec')}</small></div>
                          <div className={css.mockCard}><small>{t('tourHwMem')}</small><strong>34.4 GB</strong><small>DDR4 · 2667 MHz</small></div>
                          <div className={css.mockCard}><small>{t('tourHwGpu')}</small><strong>AMD Radeon Pro 5500M</strong></div>
                          <div className={css.mockCard}><small>{t('tourHwDisk')}</small><strong>1.0 TB</strong></div>
                        </div>
                        <p className={css.mockMuted}>{t('tourHwEngineList')}</p>
                        <EngineCard t={t} />
                      </>
                    ) : step <= 2 ? (
                      <>
                        <h3>{t('tourSetupStep1')}</h3>
                        <p>{t('tourMarketDesc')}</p>
                        <MockTabs t={t} active={1} go={manual} />
                        <div className={css.mockSearch}>
                          <span>ModelScope ⌄</span>
                          <span>{t('tourMarketSearchPh')}</span>
                          <button type="button" className={css.mockAction} data-go="1" onClick={(): void => { manual(1) }}>{t('tourMarketSearch')}</button>
                        </div>
                        <div>
                          <div className={css.mockCard}>
                            <div className={css.mockCardHead}>
                              <strong>LuoGe-Qwen3.5-2B-GGUF</strong>
                              <span className={`${css.mockTag} ${css.mockTagGood}`}>ModelScope</span>
                            </div>
                            <small>{t('tourModelMeta')}</small>
                            <span className={css.mockTag}>GGUF</span>{' '}
                            <span className={css.mockTag}>2B</span>
                            <div className={css.mockActions}>
                              <button type="button" className={`${css.mockAction} ${css.mockOutline}`} disabled>{t('tourDownload')}</button>
                            </div>
                          </div>
                          <MarketCardFocus t={t} go={manual} />
                        </div>
                      </>
                    ) : (
                      <>
                        <h3>{t('tourSetupStep3')}</h3>
                        <p>{t('tourMyModelsDesc')}</p>
                        <MockTabs t={t} active={2} go={manual} />
                        <div className={css.mockSummary}>
                          <div className={css.mockCard}><strong>1</strong><small>{t('tourInstalled')}</small></div>
                          <div className={css.mockCard}><strong>532.5 MB</strong><small>{t('tourDiskUsage')}</small></div>
                          <div className={css.mockCard}><strong>{step === 5 ? '1' : '0'}</strong><small>{t('tourLoadedCount')}</small></div>
                        </div>
                        <MyModelCard t={t} go={manual} loaded={step === 5} />
                      </>
                    )}
                  </div>
                </div>
              </div>
              <div className={css.mockModalLayer} ref={modalRef} hidden={step !== 2 && step !== 4}>
                {step === 2 ? (
                  <div className={`${css.mockModal} mock-modal-box`}>
                    <h3>{t('tourQuantTitle')}</h3>
                    <p>LuoGe-Qwen3.5-0.8B-GGUF</p>
                    <div className={css.mockMeta}>
                      <span>{t('tourQuantSize')}</span>
                      <span>{t('tourQuantFiles')}</span>
                    </div>
                    <h3 className={css.mockQuantHead}>{t('tourQuantOptions')}</h3>
                    <div className={css.mockQuant}>
                      {([['Q3_K_S', '440.8'], ['Q4_0', '507.2'], ['Q4_1', '535.2']] as const).map(([q, size]) => (
                        <div key={q} className={css.mockQuantRow}>
                          <div>
                            <b>{`Qwen3.5-0.8B-${q}`}</b>
                            <small>{size} MB · {t('tourOneFile')}</small>
                          </div>
                          <button type="button" className={`${css.mockAction} ${css.mockOutline}`} disabled>{t('tourDownload')}</button>
                        </div>
                      ))}
                      <QuantRowFocus t={t} go={manual} />
                    </div>
                    <div className={css.mockActions}>
                      <button type="button" className={`${css.mockAction} ${css.mockOutline}`} data-go="1" onClick={(): void => { manual(1) }}>{t('tourClose')}</button>
                    </div>
                  </div>
                ) : step === 4 ? (
                  <div className={`${css.mockModal} mock-modal-box`}>
                    <h3>{t('tourLoadTitle')}</h3>
                    <p>unsloth/Qwen3.5 0.8B · {t('tourLoadDesc')}</p>
                    <FieldsBlock t={t} />
                    <LoadActions t={t} go={manual} />
                  </div>
                ) : null}
              </div>
              <div className={css.mockCursor} ref={cursorRef} aria-hidden="true"><CursorGlyph /></div>
            </div>
          </div>
          <aside className={css.setupZoom} aria-label={t('tourZoomAria')}>
            <div className={css.zoomHeading}>
              <span>{`${String(Math.min(step + 1, 5)).padStart(2, '0')} / 05`}</span>
              <span>{t('tourZoomTag')}</span>
            </div>
            <div className={css.zoomViewport} ref={zoomViewportRef}>
              <div className={css.zoomDetail} ref={zoomRef} key={step} aria-hidden="true">
                {zoomContent}
              </div>
              <div className={`${css.mockCursor} ${css.zoomCursor}`} ref={zoomCursorRef} aria-hidden="true"><CursorGlyph /></div>
            </div>
            <div className={css.zoomDescription}>
              <b>{copyTitle}</b>
              <p>{copyText}</p>
            </div>
            <button type="button" className={css.zoomNext} onClick={(): void => { manual((step + 1) % 6) }}>
              {step === 5 ? t('tourZoomReplay') : step === 4 ? t('tourZoomFinishLoad') : t('tourZoomNext')}
            </button>
          </aside>
        </div>
        {/* The panel's action bar carries the hand-off, so the primary button
            sits inside the page block instead of below the fold. */}
        <div className={css.setupFooter}>
          <span className={css.setupStatus} aria-live="polite">{status}</span>
          <div className={css.setupActions}>
            <button type="button" className={css.setupReplay} onClick={(): void => { setPlaying(true); setStep(0); setCycle(c => c + 1) }}>
              {t('tourSetupReplay')}
            </button>
            <button type="button" className={`${css.launch} ${css.setupLaunch}`} data-ready={step === 5} onClick={onDone}>
              {t('tourLaunch')}
              <Chevron dir="right" />
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

/** Chevron used by the pager buttons. */
function Chevron({ dir }: { dir: 'left' | 'right' }): React.ReactElement {
  return (
    <svg width="14" height="14" viewBox="0 0 16 16" fill="none" aria-hidden="true" style={dir === 'left' ? { transform: 'scaleX(-1)' } : undefined}>
      <path d="M6 3.5L10.5 8 6 12.5" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

export function WelcomeTour({ t, onDone, scheme, paletteRevision }: WelcomeTourProps): React.ReactElement {
  const [index, setIndex] = useState(0)
  const [drag, setDrag] = useState(0)
  const [dragging, setDragging] = useState(false)
  const dragRef = useRef<DragState | null>(null)
  const tourRef = useRef<HTMLDivElement>(null)
  const indexRef = useRef(index)
  indexRef.current = index

  const goTo = useCallback((i: number): void => {
    setIndex(Math.max(0, Math.min(PAGE_COUNT - 1, i)))
  }, [])

  const handleNext = useCallback((): void => {
    goTo(indexRef.current + 1)
  }, [goTo])

  const handlePrev = useCallback((): void => {
    goTo(indexRef.current - 1)
  }, [goTo])

  // Keyboard navigation: arrows page, Escape skips into the setup guide,
  // Enter finishes on the last page.
  useEffect(() => {
    const onKey = (event: KeyboardEvent): void => {
      if (event.key === 'ArrowRight') { event.preventDefault(); handleNext() }
      else if (event.key === 'ArrowLeft') { event.preventDefault(); handlePrev() }
      else if (event.key === 'Escape') { event.preventDefault(); onDone() }
      else if (event.key === 'Enter' && indexRef.current >= PAGE_COUNT - 1) { event.preventDefault(); onDone() }
    }
    window.addEventListener('keydown', onKey)
    return () => { window.removeEventListener('keydown', onKey) }
  }, [handleNext, handlePrev, onDone])

  // Windows desktop: the native caption buttons sample the app's sidebar fill
  // and label color from a body-level probe. While the tour owns the screen,
  // publish the tour's own computed ground and ink so the caption strip reads
  // as part of the tour in either palette; restore on hand-over. Sampling is
  // deferred a frame so theme/platform DOM writes from sibling effects have
  // landed before the computed colors are read. Re-runs when the resolved
  // palette or a token override layer changes.
  useEffect(() => {
    const body = document.body
    const priorFill = body.style.getPropertyValue('--dsw-specific-sidebar-fill')
    const priorLabel = body.style.getPropertyValue('--dsw-alias-label-primary')
    const frame = requestAnimationFrame(() => {
      const root = tourRef.current
      if (root === null || !document.documentElement.hasAttribute('data-windows-titlebar')) return
      const computed = getComputedStyle(root)
      body.style.setProperty('--dsw-specific-sidebar-fill', computed.backgroundColor)
      body.style.setProperty('--dsw-alias-label-primary', computed.color)
    })
    return () => {
      cancelAnimationFrame(frame)
      if (priorFill) body.style.setProperty('--dsw-specific-sidebar-fill', priorFill)
      else body.style.removeProperty('--dsw-specific-sidebar-fill')
      if (priorLabel) body.style.setProperty('--dsw-alias-label-primary', priorLabel)
      else body.style.removeProperty('--dsw-alias-label-primary')
    }
  }, [scheme, paletteRevision])

  // Drag-follow paging: horizontal gestures move the track with the pointer;
  // vertical gestures fall through to native scrolling (touch-action: pan-y).
  const onPointerDown = (event: React.PointerEvent<HTMLDivElement>): void => {
    if (event.pointerType === 'mouse' && event.button !== 0) return
    if ((event.target as HTMLElement).closest('button, a, input')) return
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      lastX: event.clientX,
      lastT: performance.now(),
      vx: 0,
      axis: null,
    }
  }

  const onPointerMove = (event: React.PointerEvent<HTMLDivElement>): void => {
    const d = dragRef.current
    if (!d || d.pointerId !== event.pointerId) return
    const dx = event.clientX - d.startX
    const dy = event.clientY - d.startY
    if (d.axis === null) {
      if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return
      d.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y'
      if (d.axis === 'x') {
        setDragging(true)
        event.currentTarget.setPointerCapture(event.pointerId)
      }
    }
    if (d.axis !== 'x') return
    const now = performance.now()
    const dt = now - d.lastT
    if (dt > 0) d.vx = (event.clientX - d.lastX) / dt
    d.lastX = event.clientX
    d.lastT = now
    const i = indexRef.current
    // Rubber-band resistance when dragging past the first/last page.
    const beyond = (i === 0 && dx > 0) || (i === PAGE_COUNT - 1 && dx < 0)
    setDrag(beyond ? dx * 0.35 : dx)
  }

  const endDrag = (event: React.PointerEvent<HTMLDivElement>): void => {
    const d = dragRef.current
    if (!d || d.pointerId !== event.pointerId) return
    dragRef.current = null
    const wasHorizontal = d.axis === 'x'
    const dx = event.clientX - d.startX
    setDragging(false)
    setDrag(0)
    if (!wasHorizontal) return
    const fling = Math.abs(d.vx) > 0.45
    if (Math.abs(dx) > 60 || fling) {
      if (dx < 0) goTo(indexRef.current + 1)
      else goTo(indexRef.current - 1)
    }
  }

  const cancelDrag = (): void => {
    dragRef.current = null
    setDragging(false)
    setDrag(0)
  }

  const content = (
    <div
      ref={tourRef}
      className={css.tour}
      role="dialog"
      aria-modal="true"
      aria-label={t('tourHeroTitleHl')}
    >
      <div className={css.aurora} aria-hidden="true" />
      <div className={css.gridPaper} aria-hidden="true" />

      <header className={css.topBar} data-window-drag>
        <span className={css.brandCluster}>
          <span className={css.trafficSpacer} aria-hidden="true" />
          <span className={css.brand}>
            <BrandMark className={css.brandTile} />
            LoLR Buddy Personal
          </span>
        </span>
        <button type="button" className={css.skipButton} onClick={onDone}>
          {t('tourSkip')}
        </button>
      </header>

      <div
        className={dragging ? `${css.viewport} ${css.viewportDragging}` : css.viewport}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={endDrag}
        onPointerCancel={cancelDrag}
      >
        <div
          className={dragging ? `${css.track} ${css.trackDragging}` : css.track}
          style={{ transform: `translateX(calc(${-index * 100}% + ${drag}px))` }}
        >
          {/* Page 1 — brand hero + live case diagram */}
          <section className={css.slide} data-active={index === 0} aria-hidden={index !== 0} {...(index === 0 ? {} : INERT_OFF)}>
            <div className={`${css.slideInner} ${css.heroInner}`}>
              <div className={css.hero}>
                <div className={css.intro}>
                  <span className={`${css.brand} ${css.brandBig} ${css.reveal}`} style={{ '--i': 0 } as React.CSSProperties}>
                    <BrandMark className={css.brandTile} />
                    LoLR Buddy Personal
                  </span>
                  <h1 className={`${css.heroTitle} ${css.reveal}`} style={{ '--i': 1 } as React.CSSProperties}>
                    {t('tourHeroTitlePre')}
                    {'\u200B'}
                    <span className={css.hl}>{t('tourHeroTitleHl')}</span>
                    {'\u200B'}
                    {t('tourHeroTitlePost')}
                  </h1>
                  <p className={`${css.heroDesc} ${css.reveal}`} style={{ '--i': 2 } as React.CSSProperties}>{t('tourWelcomeDesc')}</p>
                </div>
                <div className={`${css.diagram} ${css.reveal}`} style={{ '--i': 2 } as React.CSSProperties}>
                  <p className={css.caption}>{t('tourDemoCaption')}</p>
                  <HeroDiagram t={t} active={index === 0} />
                </div>
              </div>
            </div>
          </section>

          {/* Page 2 — scenario interview carousel */}
          <section className={css.slide} data-active={index === 1} aria-hidden={index !== 1} {...(index === 1 ? {} : INERT_OFF)}>
            <div className={`${css.slideInner} ${css.wideInner}`}>
              <InterviewScene t={t} active={index === 1} />
            </div>
          </section>

          {/* Page 3 — dedicated-harness reasoning board */}
          <section className={css.slide} data-active={index === 2} aria-hidden={index !== 2} {...(index === 2 ? {} : INERT_OFF)}>
            <div className={`${css.slideInner} ${css.wideInner}`}>
              <div className={css.heading}>
                <small className={`${css.kicker} ${css.reveal}`} style={{ '--i': 0 } as React.CSSProperties}>LoLR Buddy Personal · {t('tourInfKicker')}</small>
                <h1 className={`${css.sceneTitle} ${css.reveal}`} style={{ '--i': 1 } as React.CSSProperties}>
                  {t('tourInfTitlePre')}{'\u200B'}<span className={css.hl}>{t('tourInfTitleHl')}</span>
                </h1>
                <p className={`${css.sceneSub} ${css.reveal}`} style={{ '--i': 2 } as React.CSSProperties}>{t('tourInfSub')}</p>
              </div>
              <div className={`${css.sceneBody} ${css.reveal}`} style={{ '--i': 3 } as React.CSSProperties}>
                <InferenceScene t={t} active={index === 2} />
              </div>
            </div>
          </section>

          {/* Page 4 — training & evaluation */}
          <section className={css.slide} data-active={index === 3} aria-hidden={index !== 3} {...(index === 3 ? {} : INERT_OFF)}>
            <div className={`${css.slideInner} ${css.wideInner}`}>
              <div className={css.heading}>
                <small className={`${css.kicker} ${css.reveal}`} style={{ '--i': 0 } as React.CSSProperties}>LoLR Buddy Personal · {t('tourEvalKicker')}</small>
                <h1 className={`${css.sceneTitle} ${css.reveal}`} style={{ '--i': 1 } as React.CSSProperties}>
                  {t('tourEvalTitlePre')}{'\u200B'}<span className={css.hl}>{t('tourEvalTitleHl')}</span>{'\u200B'}{t('tourEvalTitlePost')}
                </h1>
                <p className={`${css.sceneSub} ${css.reveal}`} style={{ '--i': 2 } as React.CSSProperties}>{t('tourEvalSub')}</p>
              </div>
              <div className={`${css.sceneBody} ${css.reveal}`} style={{ '--i': 3 } as React.CSSProperties}>
                <EvaluationScene t={t} />
              </div>
            </div>
          </section>

          {/* Page 5 — local-inference setup walkthrough */}
          <section className={css.slide} data-active={index === 4} aria-hidden={index !== 4} {...(index === 4 ? {} : INERT_OFF)}>
            <div className={`${css.slideInner} ${css.setupInner}`}>
              <SetupScene t={t} active={index === 4} onDone={onDone} />
            </div>
          </section>
        </div>
      </div>

      <footer className={css.footer}>
        <nav className={css.pager} aria-label={t('tourNavLabel')}>
          <button type="button" onClick={handlePrev} disabled={index === 0} aria-label={t('tourPrev')}>
            <Chevron dir="left" />
          </button>
          {Array.from({ length: PAGE_COUNT }, (_, i) => (
            <button
              key={i}
              type="button"
              className={i === index ? `${css.dot} ${css.dotActive}` : css.dot}
              aria-current={i === index}
              aria-label={`${t('tourPageLabel')} ${i + 1}`}
              onClick={(): void => { goTo(i) }}
            />
          ))}
          <button type="button" onClick={handleNext} disabled={index === PAGE_COUNT - 1} aria-label={t('tourNext')}>
            <Chevron dir="right" />
          </button>
        </nav>
      </footer>
    </div>
  )

  return createPortal(content, document.body)
}