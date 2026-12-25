import type { GuideKey } from './locales.ts'

/**
 * Application guide system.
 *
 * First-run experience, two phases:
 * 0. A full-screen welcome tour (5 swipeable pages introducing the product).
 *    Finishing or skipping it always leads into the spotlight guide below.
 *
 * Spotlight guide flow (4 steps), mirroring the Local Model Center tab order:
 * 1. Highlight the settings button in the sidebar
 * 2. Highlight the "Hardware and engine" tab (settings panel and the
 *    Local inference section are opened automatically)
 * 3. Highlight the "Model market" tab
 * 4. Highlight the "My models" tab
 *
 * Uses localStorage for persistence. A same-window CustomEvent lets other
 * components of the settings surface react to step changes.
 */

/** localStorage keys. */
const GUIDE_VERSION_KEY = 'dsh-app:guide-version'
const GUIDE_STEP_KEY = 'dsh-app:guide-current-step'
const WELCOME_TOUR_VERSION_KEY = 'dsh-app:welcome-tour-version'

/**
 * Current welcome tour version.
 * - 0 means the tour is disabled.
 * - Increment to re-show the tour after content changes.
 */
export const WELCOME_TOUR_VERSION = 4

/** Check whether the welcome tour should be shown. */
export function shouldShowWelcomeTour(): boolean {
  if (WELCOME_TOUR_VERSION <= 0) return false
  try {
    const raw = localStorage.getItem(WELCOME_TOUR_VERSION_KEY)
    const seen = raw === null ? -1 : Number.parseInt(raw, 10)
    return (Number.isFinite(seen) ? seen : -1) < WELCOME_TOUR_VERSION
  } catch {
    return true
  }
}

/** Mark the welcome tour as seen. */
export function completeWelcomeTour(): void {
  try {
    localStorage.setItem(WELCOME_TOUR_VERSION_KEY, String(WELCOME_TOUR_VERSION))
  } catch {
    // ignore
  }
}

/**
 * Reset spotlight guide progress so the 4-step guide runs again.
 * Used after the welcome tour: both finishing and skipping the tour
 * lead into a fresh spotlight guide.
 */
export function restartGuide(): void {
  try {
    localStorage.removeItem(GUIDE_VERSION_KEY)
    localStorage.removeItem(GUIDE_STEP_KEY)
  } catch {
    // ignore
  }
}

/**
 * Current guide version.
 * - 0 means guide is disabled.
 * - Increment when adding new guide steps or changing existing ones.
 */
export const GUIDE_VERSION = 3

/** Guide step identifiers. */
export type GuideStepId = 'settingsButton' | 'hardwareTab' | 'marketTab' | 'modelsTab'

export interface GuideStep {
  readonly id: GuideStepId
  /** CSS selector to find the target element, or a function that returns the element. */
  readonly targetSelector: string | (() => HTMLElement | null)
  /** Translation key for the step title. */
  readonly titleKey: GuideKey
  /** Translation key for the step description. */
  readonly descriptionKey: GuideKey
}

/** Localized nav labels of the Local inference settings section. */
export const LOCAL_MODEL_CENTER_NAV_LABELS: readonly string[] = [
  '本地推理服务',  // zh
  'Local inference',  // en
  'ローカル推論サービス',  // ja
  'Servicio de inferencia local',  // es
  'Service d\'inférence local',  // fr
  'Lokaler Inferenzdienst',  // de
  'Локальный сервис вывода',  // ru
  'Serviço de inferência local',  // pt
]

/** Localized tab labels for the Model market tab. */
const MARKET_TAB_LABELS: readonly string[] = [
  '模型市场',  // zh
  'Model market',  // en
  'モデルマーケット',  // ja
  'Mercado de modelos',  // es
  'Marché des modèles',  // fr
  'Modellmarkt',  // de
  'Магазин моделей',  // ru
  'Mercado de modelos',  // pt
]

/** Localized tab labels for the Hardware and engine tab. */
const HARDWARE_TAB_LABELS: readonly string[] = [
  '硬件与引擎',  // zh
  'Hardware and engine',  // en
  'ハードウェアとエンジン',  // ja
  'Hardware y motor',  // es
  'Matériel et moteur',  // fr
  'Hardware und Engine',  // de
  'Оборудование и движок',  // ru
  'Hardware e engine',  // pt
]

/** Localized tab labels for the My models tab. */
const MODELS_TAB_LABELS: readonly string[] = [
  '我的模型',  // zh
  'My models',  // en
  'マイモデル',  // ja
  'Mis modelos',  // es
  'Mes modèles',  // fr
  'Meine Modelle',  // de
  'Мои модели',  // ru
  'Meus modelos',  // pt
]

/** Find the settings panel dialog in the document. */
function getSettingsPanel(): Element | null {
  return document.querySelector('[data-shortcut-modal="settings"]')
}

/** Find a tab inside the settings panel by its localized label. */
function findSettingsTab(labels: readonly string[]): HTMLElement | null {
  const panel = getSettingsPanel()
  if (!panel) return null
  const tabs = panel.querySelectorAll('[role="tab"]')
  for (const tab of tabs) {
    const tabText = tab.textContent?.trim() || ''
    for (const label of labels) {
      if (tabText.includes(label)) {
        return tab as HTMLElement
      }
    }
  }
  return null
}

/** Ordered list of guide steps. */
export const GUIDE_STEPS: readonly GuideStep[] = [
  {
    id: 'settingsButton',
    targetSelector: 'button[aria-haspopup="dialog"]',
    titleKey: 'guideStepSettingsTitle',
    descriptionKey: 'guideStepSettingsDesc',
  },
  {
    id: 'hardwareTab',
    targetSelector: () => findSettingsTab(HARDWARE_TAB_LABELS),
    titleKey: 'guideStepHardwareTitle',
    descriptionKey: 'guideStepHardwareDesc',
  },
  {
    id: 'marketTab',
    targetSelector: () => findSettingsTab(MARKET_TAB_LABELS),
    titleKey: 'guideStepMarketTitle',
    descriptionKey: 'guideStepMarketDesc',
  },
  {
    id: 'modelsTab',
    targetSelector: () => findSettingsTab(MODELS_TAB_LABELS),
    titleKey: 'guideStepModelsTitle',
    descriptionKey: 'guideStepModelsDesc',
  },
]

/** Read the last-seen guide version from localStorage. */
export function getLastSeenGuideVersion(): number {
  try {
    const raw = localStorage.getItem(GUIDE_VERSION_KEY)
    if (raw === null) return -1
    const parsed = Number.parseInt(raw, 10)
    return Number.isFinite(parsed) ? parsed : -1
  } catch {
    return -1
  }
}

/** Check whether the guide should be shown. */
export function shouldShowGuide(): boolean {
  if (GUIDE_VERSION <= 0) return false
  return getLastSeenGuideVersion() < GUIDE_VERSION
}

/** Mark the guide as completed. */
export function completeGuide(): void {
  try {
    localStorage.setItem(GUIDE_VERSION_KEY, String(GUIDE_VERSION))
    localStorage.removeItem(GUIDE_STEP_KEY)
  } catch {
    // ignore
  }
}

/** Get the current step index from localStorage. */
export function getCurrentStepIndex(): number {
  if (!shouldShowGuide()) return -1
  try {
    const raw = localStorage.getItem(GUIDE_STEP_KEY)
    if (raw === null) return 0
    const parsed = Number.parseInt(raw, 10)
    return Number.isFinite(parsed) && parsed >= 0 && parsed < GUIDE_STEPS.length ? parsed : 0
  } catch {
    return 0
  }
}

/** Set the current step index in localStorage. */
export function setCurrentStepIndex(index: number): void {
  try {
    localStorage.setItem(GUIDE_STEP_KEY, String(index))
  } catch {
    // ignore
  }
}

/** Advance to the next step. Returns the new step index, or -1 if guide is complete. */
export function advanceGuide(): number {
  const current = getCurrentStepIndex()
  const next = current + 1
  if (next >= GUIDE_STEPS.length) {
    completeGuide()
    return -1
  }
  setCurrentStepIndex(next)
  return next
}

/**
 * Same-window DOM event for guide step changes, so other components of the
 * settings surface can react by navigating themselves.
 */
export const GUIDE_STEP_EVENT = 'dsh-guide:step'

/** Announce a guide step change to same-window listeners. */
export function dispatchGuideStepEvent(stepIndex: number): void {
  window.dispatchEvent(new CustomEvent(GUIDE_STEP_EVENT, { detail: { stepIndex } }))
}

/** Listen for same-window guide step changes. */
export function onGuideStepEvent(callback: (stepIndex: number) => void): () => void {
  const handler = (event: Event): void => {
    const detail = (event as CustomEvent<{ stepIndex: number }>).detail
    if (detail !== null && typeof detail.stepIndex === 'number') callback(detail.stepIndex)
  }
  window.addEventListener(GUIDE_STEP_EVENT, handler)
  return () => { window.removeEventListener(GUIDE_STEP_EVENT, handler) }
}
