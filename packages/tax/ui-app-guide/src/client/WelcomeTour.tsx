/**
 * Welcome tour rebuilt from the "LoLR 导览 B" prototype: a full-screen,
 * five-page introduction shown on first launch (and after tour version
 * bumps).
 *
 * Page 1 — brand hero with a live case diagram: the question types itself
 *          into the composer, flow lights travel the wires into the four
 *          tax skills and out comes the review report.
 * Page 2 — audience world map: six sectors flanking the globe illustration
 *          above the five-step capability chain.
 * Page 3 — open-source architecture map: base model, dedicated harness and
 *          memory model wired by call arrows, with the RSI self-improvement
 *          loop hanging below.
 * Page 4 — gains flow: the contract case branches into the rule-engine and
 *          model-analysis routes and recombines into the review report,
 *          over the three architecture benefits.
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
import lxWorld from './assets/lx-world.svg'
import lxBase from './assets/lx-base.svg'
import lxHarness from './assets/lx-harness.svg'
import lxMemory from './assets/lx-memory.svg'
import lxContract from './assets/lx-contract.svg'
import lxCalculate from './assets/lx-calculate.svg'
import lxCheck from './assets/lx-check.svg'
import lxReport from './assets/lx-report.svg'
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
      <FitText x={280} y={397} max={300} anchor="middle" className={css.svgT}>LoLR TaxLexis (Harness)</FitText>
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

/**
 * Small stroke icons of the illustrated lx scenes, traced verbatim from the
 * "LoLR 导览 B" prototype. Fills that were flat white / accent blue in the
 * prototype ride on CSS classes so the night palette can retint them.
 */

/** Shared stroke props of the 42×42 sector icons. */
const SECTOR_STROKE = {
  viewBox: '0 0 42 42',
  stroke: 'currentColor',
  strokeWidth: 2.15,
  fill: 'none',
  strokeLinejoin: 'round',
  strokeLinecap: 'round',
} as const

/** Shared stroke props of the 24×24 chain / benefit icons. */
const ICON_STROKE = {
  viewBox: '0 0 24 24',
  fill: 'none',
  stroke: 'currentColor',
  strokeWidth: 1.65,
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const

/** Outbound enterprise: crate with a growth arc. */
function SectorEnterprise(): React.ReactElement {
  return (
    <svg aria-hidden="true" className={css.lxSectorIcon} {...SECTOR_STROKE}>
      <path className={css.lxSectorFill} d="M6 19h19v16H6z" />
      <path d="m6 19 9.5-5L25 19l-9.5 5Zm0 0v12l9.5 5 9.5-5V19M15.5 24v12M11 16.5l9.5 5v4M19 9c8-5 17-.5 18 7m-6-4 6 4 2-7M29 29c4-1 7-4 8-8" />
    </svg>
  )
}

/** Inbound investor: rising bar chart. */
function SectorInvestor(): React.ReactElement {
  return (
    <svg aria-hidden="true" className={css.lxSectorIcon} {...SECTOR_STROKE}>
      <path className={css.lxSectorFill} d="M6 20h8v15H6zm12-5h8v20h-8z" />
      <path d="M4 36h33M7 35V23h6v12m5 0V17h6v18m5 0V12h6v23M5 8h13m-5-5 5 5-5 5" />
    </svg>
  )
}

/** Tax professional: ledger with a review check. */
function SectorProfessional(): React.ReactElement {
  return (
    <svg aria-hidden="true" className={css.lxSectorIcon} {...SECTOR_STROKE}>
      <path className={css.lxSectorFill} d="M8 7h22v28H8z" />
      <path d="M22 36H9a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h19a2 2 0 0 1 2 2v9M13 12h11m-11 6h7m-7 6h3" />
      <circle cx="28.5" cy="28" r="9.5" className={css.lxSectorPaper} />
      <path d="m24 28 3 3 6-6" />
    </svg>
  )
}

/** Cross-border individual: passport with meridians. */
function SectorIndividual(): React.ReactElement {
  return (
    <svg aria-hidden="true" className={css.lxSectorIcon} {...SECTOR_STROKE}>
      <rect x="7" y="4" width="27" height="34" rx="4" className={css.lxSectorFill} />
      <circle cx="20.5" cy="17" r="8.6" className={css.lxSectorPaper} />
      <path d="M12 17h17M15 30.5h11M20.5 8.5c-5 4.5-5 12.5 0 17 5-4.5 5-12.5 0-17Z" />
    </svg>
  )
}

/** Academia: graduation cap. */
function SectorAcademic(): React.ReactElement {
  return (
    <svg aria-hidden="true" className={css.lxSectorIcon} {...SECTOR_STROKE}>
      <path className={css.lxSectorFill} d="M3 15 21 6l18 9-18 9Z" />
      <path d="M3 15 21 6l18 9-18 9Zm7 4v10c6 6 16 6 22 0V19M38 16v11m0 0-1.5 4h3L38 27" />
    </svg>
  )
}

/** Open-source developer: code window. */
function SectorDeveloper(): React.ReactElement {
  return (
    <svg aria-hidden="true" className={css.lxSectorIcon} {...SECTOR_STROKE}>
      <rect x="3.5" y="7" width="35" height="28" rx="5" className={css.lxSectorPaper} />
      <path d="M4 14h34" className={css.lxSectorRule} />
      <circle cx="9" cy="10.5" r="1" stroke="none" fill="currentColor" />
      <circle cx="13" cy="10.5" r="1" stroke="none" fill="currentColor" />
      <path d="m15 20-6 5 6 5m12-10 6 5-6 5m-4-11-4 12" />
    </svg>
  )
}

/** Capability chain icons, in chain order. */
const CAP_ICONS = [
  function CapQuestion(): React.ReactElement {
    return (
      <svg className={css.lxIcon} aria-hidden="true" {...ICON_STROKE}>
        <path d="M20.5 11.2a8.5 8.5 0 0 1-8.5 8.5c-1.6 0-2.8-.3-4.1-.9l-5.2 1.7 1.7-5a8.5 8.5 0 1 1 16.1-4.3Z" />
        <path d="M8 10h8m-8 3.6h5" />
      </svg>
    )
  },
  function CapSearch(): React.ReactElement {
    return (
      <svg className={css.lxIcon} aria-hidden="true" {...ICON_STROKE}>
        <circle cx="10.5" cy="10.5" r="7.3" />
        <path d="m16 16 5 5M7.4 12.5V10m3.1 2.5V7.4m3.1 5.1v-1.7" />
      </svg>
    )
  },
  function CapBook(): React.ReactElement {
    return (
      <svg className={css.lxIcon} aria-hidden="true" {...ICON_STROKE}>
        <path d="M12 5.8C9 4 5 3.6 2 4.5v14c3-.8 7-.5 10 1.3 3-1.8 7-2.1 10-1.3v-14c-3-.9-7-.5-10 1.3Zm0 0v14M5.5 9h3.1M15.4 9h3.1M5.5 12.5h3.1M15.4 12.5h3.1" />
      </svg>
    )
  },
  function CapCalc(): React.ReactElement {
    return (
      <svg className={css.lxIcon} aria-hidden="true" {...ICON_STROKE}>
        <rect x="4" y="2" width="16" height="20" rx="2.6" />
        <path d="M8 6.5h8M8 11h.1m3.9 0h.1m3.9 0h.1M8 14.5h.1m3.9 0h.1m3.9 0v3.7M8 18h.1m3.9 0h.1" />
      </svg>
    )
  },
  function CapReport(): React.ReactElement {
    return (
      <svg className={css.lxIcon} aria-hidden="true" {...ICON_STROKE}>
        <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8l-6-6Zm0 0v6h6M8 11h8M8 15h8M8 18.5h4" />
      </svg>
    )
  },
] as const

/** Chevron between capability chain steps. */
function ChainNext(): React.ReactElement {
  return (
    <svg className={`${css.lxIcon} ${css.lxIconNext}`} aria-hidden="true" {...ICON_STROKE}>
      <path d="m8 4 8 8-8 8" />
    </svg>
  )
}

/** RSI loop icon, reused by the cycle card and the benefits row. */
function RsiIcon(): React.ReactElement {
  return (
    <svg className={css.lxIcon} aria-hidden="true" {...ICON_STROKE}>
      <path d="M21 10A9 9 0 0 0 5 6L3 9m0-5v5h5M3 14a9 9 0 0 0 16 4l2-3m0 5v-5h-5" />
      <path d="m9.4 12.2 1.9 1.9 3.6-4" />
    </svg>
  )
}

/** Benefits row: knowledge / reasoning separation. */
function StackIcon(): React.ReactElement {
  return (
    <svg className={css.lxIcon} aria-hidden="true" {...ICON_STROKE}>
      <path d="m2 7 10-5 10 5-10 5Z M2 12l10 5 10-5M2 17l10 5 10-5" />
    </svg>
  )
}

/** Benefits row: local deployment shield-lock. */
function LockIcon(): React.ReactElement {
  return (
    <svg className={css.lxIcon} aria-hidden="true" {...ICON_STROKE}>
      <path d="M12 2 3.5 5v6.2C3.5 16 7.1 19.8 12 22c4.9-2.2 8.5-6 8.5-10.8V5Z" />
      <rect x="9" y="10.5" width="6" height="5" rx="1.2" />
      <path d="M10.3 10.5V9a1.7 1.7 0 1 1 3.4 0v1.5" />
    </svg>
  )
}

/** Call arrow between architecture units; `flip` mirrors the second call. */
function CallLine({ flip }: { flip?: boolean | undefined }): React.ReactElement {
  return (
    <svg
      aria-hidden="true"
      className={flip ? `${css.lxCallLine} ${css.lxCallLineFlip}` : css.lxCallLine}
      viewBox="0 0 120 34"
      preserveAspectRatio="none"
      fill="none"
    >
      <g strokeLinecap="round" strokeLinejoin="round">
        <path d="M5 17H114" className={css.lxCallWire} />
        <path d="m13 11-8 6 8 6" className={css.lxCallArrow} />
        <circle cx="114" cy="17" r="3.8" className={css.lxCallDot} />
      </g>
    </svg>
  )
}

/** Branch wire of the gains flow; mirrored on the recombining side. */
function BranchWire({ flip }: { flip?: boolean | undefined }): React.ReactElement {
  return (
    <svg aria-hidden="true" className={flip ? `${css.lxBranch} ${css.lxBranchFlip}` : css.lxBranch} viewBox="0 0 120 230" preserveAspectRatio="none" fill="none">
      <g className={css.lxBranchWire} strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.6">
        <path d="M2 115H34Q52 115 52 97V23Q52 5 70 5H117 M34 115Q52 115 52 133V207Q52 225 70 225H117" />
        <circle cx="4" cy="115" r="3.5" className={css.lxBranchDot} />
        <circle cx="115" cy="5" r="3.5" className={css.lxBranchDot} />
        <circle cx="115" cy="225" r="3.5" className={css.lxBranchDot} />
      </g>
    </svg>
  )
}

/** The six audience sectors, left column then right column. */
const SECTORS_LEFT = [
  { icon: SectorEnterprise, title: 'tourUsersSector0', desc: 'tourUsersSector0Desc' },
  { icon: SectorInvestor, title: 'tourUsersSector1', desc: 'tourUsersSector1Desc' },
  { icon: SectorProfessional, title: 'tourUsersSector2', desc: 'tourUsersSector2Desc' },
] as const satisfies readonly { icon: () => React.ReactElement; title: GuideKey; desc: GuideKey }[]

const SECTORS_RIGHT = [
  { icon: SectorIndividual, title: 'tourUsersSector3', desc: 'tourUsersSector3Desc' },
  { icon: SectorAcademic, title: 'tourUsersSector4', desc: 'tourUsersSector4Desc' },
  { icon: SectorDeveloper, title: 'tourUsersSector5', desc: 'tourUsersSector5Desc' },
] as const satisfies readonly { icon: () => React.ReactElement; title: GuideKey; desc: GuideKey }[]

/**
 * Page 2 audience map. Six sectors flank the globe illustration; the card
 * below chains the five core capabilities from understanding the request
 * to explaining the result.
 */
function AudienceScene({ t }: { t: TFn }): React.ReactElement {
  return (
    <div className={`${css.slideInner} ${css.wideInner} ${css.lxUsers}`}>
      <div className={css.heading}>
        <small className={`${css.kicker} ${css.reveal}`} style={{ '--i': 0 } as React.CSSProperties}>LoLR TaxLexis · {t('tourUsersKicker')}</small>
        <h1 className={`${css.sceneTitle} ${css.reveal}`} style={{ '--i': 1 } as React.CSSProperties}>
          {t('tourUsersTitlePre')}{'\u200B'}<span className={css.hl}>{t('tourUsersTitleHl1')}</span>{'\u200B'}{t('tourUsersTitleMid')}{'\u200B'}<span className={css.hl}>{t('tourUsersTitleHl2')}</span>
        </h1>
      </div>
      <div className={`${css.lxWorld} ${css.reveal}`} style={{ '--i': 2 } as React.CSSProperties} role="group" aria-label={t('tourUsersWorldAria')}>
        <ul className={`${css.lxSectors} ${css.lxSectorsLeft}`}>
          {SECTORS_LEFT.map(s => (
            <li key={s.title}>
              <s.icon />
              <div><b>{t(s.title)}</b><span>{t(s.desc)}</span></div>
            </li>
          ))}
        </ul>
        <img className={css.lxWorldGraphic} src={lxWorld} alt="" aria-hidden="true" />
        <ul className={`${css.lxSectors} ${css.lxSectorsRight}`}>
          {SECTORS_RIGHT.map(s => (
            <li key={s.title}>
              <s.icon />
              <div><b>{t(s.title)}</b><span>{t(s.desc)}</span></div>
            </li>
          ))}
        </ul>
      </div>
      <div className={`${css.lxCap} ${css.reveal}`} style={{ '--i': 3 } as React.CSSProperties} role="group" aria-label={t('tourUsersCapAria')}>
        {CAP_ICONS.map((Icon, i) => (
          <Fragment key={i}>
            {i > 0 ? <ChainNext /> : null}
            <div><Icon /><b>{t(`tourUsersCap${i}` as GuideKey)}</b></div>
          </Fragment>
        ))}
      </div>
    </div>
  )
}

/**
 * Page 3 architecture map. The base model calls the dedicated harness which
 * calls the memory model; the RSI loop hangs below all three and feeds its
 * approved improvements back up the dashed arrows.
 */
function ArchitectureScene({ t }: { t: TFn }): React.ReactElement {
  return (
    <div className={`${css.slideInner} ${css.wideInner} ${css.lxMap}`}>
      <div className={css.heading}>
        <small className={`${css.kicker} ${css.reveal}`} style={{ '--i': 0 } as React.CSSProperties}>LoLR TaxLexis · {t('tourMapKicker')}</small>
        <h1 className={`${css.sceneTitle} ${css.reveal}`} style={{ '--i': 1 } as React.CSSProperties}>
          {t('tourMapTitlePre')}{'\u200B'}<span className={css.hl}>{t('tourMapTitleHl')}</span>{'\u200B'}{t('tourMapTitlePost')}
        </h1>
      </div>
      <div className={`${css.lxUnits} ${css.reveal}`} style={{ '--i': 2 } as React.CSSProperties}>
        <div className={`${css.lxUnit} ${css.lxBase}`}>
          <img className={css.lxArt} src={lxBase} alt="" aria-hidden="true" />
          <div>
            <b>{t('tourMapBaseTitle')}</b>
            <p>
              <span><em>35B</em> {t('tourMapBaseMoe')}</span>
              <i>＋</i>
              <span><em>20B</em> {t('tourMapBaseNgram')}</span>
            </p>
          </div>
        </div>
        <div className={css.lxCall}>
          {t('tourMapCall')}
          <CallLine />
        </div>
        <div className={`${css.lxUnit} ${css.lxHarness}`}>
          <img className={css.lxArt} src={lxHarness} alt="" aria-hidden="true" />
          <div>
            <b>{t('tourMapHarnessTitle')}</b>
            <p>{t('tourMapHarnessDesc')}</p>
          </div>
        </div>
        <div className={`${css.lxCall} ${css.lxCallFlip}`}>
          {t('tourMapCall')}
          <CallLine flip />
        </div>
        <div className={`${css.lxUnit} ${css.lxMemory}`}>
          <img className={css.lxArt} src={lxMemory} alt="" aria-hidden="true" />
          <div>
            <b><em>1.7B</em> {t('tourMapMemoryTitle')}</b>
            <p>{t('tourMapMemoryDesc')}</p>
          </div>
        </div>
      </div>
      <div className={`${css.lxImprove} ${css.reveal}`} style={{ '--i': 3 } as React.CSSProperties}>
        <div className={css.lxUp} aria-hidden="true" />
        <div className={css.lxCycle}>
          <RsiIcon />
          <div>
            <b>{t('tourMapRsiTitle')}</b>
            <p>
              {t('tourMapRsi0')}<ChainNext />{t('tourMapRsi1')}<ChainNext />{t('tourMapRsi2')}<ChainNext />{t('tourMapRsi3')}
            </p>
          </div>
        </div>
        <div className={css.lxUp} aria-hidden="true" />
      </div>
    </div>
  )
}

/**
 * Page 4 gains flow. The contract case branches into the deterministic
 * rule-engine route and the model-analysis route, then recombines into the
 * reviewable report; the benefits row names the three architectural wins.
 */
function GainsScene({ t }: { t: TFn }): React.ReactElement {
  return (
    <div className={`${css.slideInner} ${css.wideInner} ${css.lxGains}`}>
      <div className={css.heading}>
        <small className={`${css.kicker} ${css.reveal}`} style={{ '--i': 0 } as React.CSSProperties}>LoLR TaxLexis · {t('tourGainsKicker')}</small>
        <h1 className={`${css.sceneTitle} ${css.reveal}`} style={{ '--i': 1 } as React.CSSProperties}>
          {t('tourGainsTitlePre')}{'\u200B'}<span className={css.hl}>{t('tourGainsTitleHl1')}</span>{'\u200B'}{t('tourGainsTitleMid')}{'\u200B'}<span className={css.hl}>{t('tourGainsTitleHl2')}</span>{'\u200B'}{t('tourGainsTitlePost')}
        </h1>
      </div>
      <div className={`${css.lxFlow} ${css.reveal}`} style={{ '--i': 2 } as React.CSSProperties}>
        <div className={css.lxEnd}>
          <img className={css.lxArt} src={lxContract} alt="" aria-hidden="true" />
          <div>
            <b>{t('tourGainsInTitle')}</b>
            <p>{t('tourGainsInDesc')}</p>
          </div>
        </div>
        <BranchWire />
        <div className={css.lxOptions}>
          <div>
            <img className={css.lxArt} src={lxCalculate} alt="" aria-hidden="true" />
            <div>
              <span>{t('tourGainsOpt0Cond')}</span>
              <b>{t('tourGainsOpt0Title')}</b>
            </div>
          </div>
          <div>
            <img className={css.lxArt} src={lxCheck} alt="" aria-hidden="true" />
            <div>
              <span>{t('tourGainsOpt1Cond')}</span>
              <b>{t('tourGainsOpt1Title')}</b>
            </div>
          </div>
        </div>
        <BranchWire flip />
        <div className={css.lxEnd}>
          <img className={css.lxArt} src={lxReport} alt="" aria-hidden="true" />
          <div>
            <b>{t('tourGainsOutTitle')}</b>
            <p>{t('tourGainsOutDesc')}</p>
          </div>
        </div>
      </div>
      <div className={`${css.lxBenefits} ${css.reveal}`} style={{ '--i': 3 } as React.CSSProperties}>
        <div><StackIcon /><div><b>{t('tourGainsBenefit0')}</b><p>{t('tourGainsBenefit0Desc')}</p></div></div>
        <div><RsiIcon /><div><b>{t('tourGainsBenefit1')}</b><p>{t('tourGainsBenefit1Desc')}</p></div></div>
        <div><LockIcon /><div><b>{t('tourGainsBenefit2')}</b><p>{t('tourGainsBenefit2Desc')}</p></div></div>
      </div>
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
              <span>LoLR TaxLexis (Harness)</span>
              <b>{t('tourMockDemoTag')}</b>
            </div>
            <div className={css.mockApp}>
              <aside className={css.mockAppSidebar} aria-hidden="true">
                <b>LoLR TaxLexis</b>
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
            LoLR TaxLexis (Harness)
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
                    LoLR TaxLexis (Harness)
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

          {/* Page 2 — audience world map + capability chain */}
          <section className={css.slide} data-active={index === 1} aria-hidden={index !== 1} {...(index === 1 ? {} : INERT_OFF)}>
            <AudienceScene t={t} />
          </section>

          {/* Page 3 — open-source architecture map + RSI loop */}
          <section className={css.slide} data-active={index === 2} aria-hidden={index !== 2} {...(index === 2 ? {} : INERT_OFF)}>
            <ArchitectureScene t={t} />
          </section>

          {/* Page 4 — gains flow + architecture benefits */}
          <section className={css.slide} data-active={index === 3} aria-hidden={index !== 3} {...(index === 3 ? {} : INERT_OFF)}>
            <GainsScene t={t} />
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