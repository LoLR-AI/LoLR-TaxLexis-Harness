/**
 * First-run experience orchestrator.
 *
 * Phase 1: the full-screen welcome tour (swipeable product introduction).
 * Phase 2: the spotlight guide that highlights target elements step by step.
 * Finishing OR skipping the tour always leads into a fresh spotlight guide.
 *
 * Both phases use createPortal at document.body level so they are never
 * clipped by ancestor overflow or z-index stacking contexts.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import {
  GUIDE_STEPS,
  LOCAL_MODEL_CENTER_NAV_LABELS,
  shouldShowGuide,
  shouldShowWelcomeTour,
  completeWelcomeTour,
  restartGuide,
  getCurrentStepIndex,
  advanceGuide,
  completeGuide,
  dispatchGuideStepEvent,
} from './guide.ts'
import type { GlobalStandardProps } from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-theme/client'
import type { GuideKey } from './locales.ts'
import { WelcomeTour } from './WelcomeTour.tsx'
import css from './GuideOverlay.module.css'

interface GuideOverlayProps extends GlobalStandardProps {
  t: (key: GuideKey) => string
}

/**
 * Find the target element for the current step.
 */
function findTargetElement(selector: string | (() => HTMLElement | null)): HTMLElement | null {
  if (typeof selector === 'function') {
    return selector()
  }
  return document.querySelector(selector) as HTMLElement | null
}

/**
 * Calculate the position for the tooltip relative to the target element.
 * Places the tooltip to the right of the target by default, or above if
 * there's not enough space on the right. Uses the tooltip's real rendered
 * size so long copy never pushes the actions row out of the viewport.
 */
function calculateTooltipPosition(target: HTMLElement, tooltipWidth: number, tooltipHeight: number): { top: number; left: number } {
  const rect = target.getBoundingClientRect()
  const margin = 16

  // Try placing to the right of the target first
  let top = rect.top + rect.height / 2 - tooltipHeight / 2
  let left = rect.right + margin

  // If not enough space on the right, place above the target
  if (left + tooltipWidth > window.innerWidth - margin) {
    left = rect.left + rect.width / 2 - tooltipWidth / 2
    top = rect.top - tooltipHeight - margin
  }

  // Clamp to viewport
  if (top < margin) top = margin
  if (top + tooltipHeight > window.innerHeight - margin) {
    top = Math.max(margin, window.innerHeight - tooltipHeight - margin)
  }
  if (left < margin) left = margin
  if (left + tooltipWidth > window.innerWidth - margin) {
    left = Math.max(margin, window.innerWidth - tooltipWidth - margin)
  }

  return { top, left }
}

/** Spotlight phase: highlights targets and walks the user through 4 steps. */
function SpotlightGuide({ t }: Pick<GuideOverlayProps, 't'>) {
  const [currentStepIndex, setCurrentStepIndexState] = useState(() => {
    // Clear old cached data if step count changed
    const cached = getCurrentStepIndex()
    if (cached >= GUIDE_STEPS.length) {
      localStorage.removeItem('dsh-app:guide-current-step')
      return 0
    }
    return cached
  })
  const [tooltipPos, setTooltipPos] = useState({ top: 0, left: 0 })
  const [targetRect, setTargetRect] = useState<DOMRect | null>(null)
  const overlayRef = useRef<HTMLDivElement>(null)
  const tooltipRef = useRef<HTMLDivElement>(null)

  const currentStep = GUIDE_STEPS[currentStepIndex]
  const isLastStep = currentStepIndex === GUIDE_STEPS.length - 1

  // Announce each step to same-window listeners (settings panel navigation,
  // plugin tab switches) once the step becomes active here.
  // Also perform auto-navigation for steps 2-4: open the settings panel,
  // enter the Local inference section, and activate the highlighted tab so
  // the visible content always matches the step being explained.
  useEffect(() => {
    if (currentStepIndex < 0) return
    dispatchGuideStepEvent(currentStepIndex)
    if (currentStepIndex === 0 || !currentStep) return

    let cancelled = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let attempts = 0

    const findNavButton = (panel: Element): HTMLElement | null => {
      const navButtons = panel.querySelectorAll('button[type="button"]')
      for (const button of navButtons) {
        const buttonText = button.textContent?.trim() || ''
        for (const label of LOCAL_MODEL_CENTER_NAV_LABELS) {
          if (buttonText.includes(label)) return button as HTMLElement
        }
      }
      return null
    }

    const ensureStepVisible = (): void => {
      if (cancelled) return
      const retry = (): void => {
        if (attempts++ < 20) timer = setTimeout(ensureStepVisible, 150)
      }

      // 1) Settings panel must be open.
      const panel = document.querySelector('[data-shortcut-modal="settings"]')
      if (!panel) {
        const settingsButton = document.querySelector('button[aria-haspopup="dialog"]') as HTMLElement | null
        settingsButton?.click()
        retry()
        return
      }

      // 2) The Local inference section must be active.
      const navButton = findNavButton(panel)
      if (!navButton) {
        retry()
        return
      }
      if (navButton.getAttribute('aria-current') !== 'true') {
        navButton.click()
        retry()
        return
      }

      // 3) The tab of the current step must be selected. Programmatic clicks
      // are untrusted, so they never advance the guide (see click handler).
      const target = findTargetElement(currentStep.targetSelector)
      if (!target) {
        retry()
        return
      }
      if (target.getAttribute('aria-selected') !== 'true') {
        target.click()
      }
    }

    // Give a real user click (e.g. on the settings button) time to settle
    // before checking prerequisites, so we never toggle the panel twice.
    timer = setTimeout(ensureStepVisible, 150)

    return () => {
      cancelled = true
      if (timer !== undefined) clearTimeout(timer)
    }
  }, [currentStepIndex, currentStep])

  // Update position when step changes
  useEffect(() => {
    if (currentStepIndex < 0 || !currentStep) {
      return
    }

    let timeoutId: ReturnType<typeof setTimeout> | undefined

    const updatePosition = () => {
      const target = findTargetElement(currentStep.targetSelector)
      if (target) {
        // Bring the target into view so the highlight is always visible.
        target.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'smooth' })
        const rect = target.getBoundingClientRect()
        setTargetRect(rect)
        // Measure the tooltip's real rendered size — copy length varies per
        // step and locale, so a fixed estimate would misplace the clamp.
        const tooltipEl = tooltipRef.current
        const tooltipWidth = tooltipEl?.offsetWidth || 320
        const tooltipHeight = tooltipEl?.offsetHeight || 220
        setTooltipPos(calculateTooltipPosition(target, tooltipWidth, tooltipHeight))
      } else {
        // Target not found yet, retry after a short delay
        timeoutId = setTimeout(updatePosition, 100)
      }
    }

    updatePosition()
    window.addEventListener('resize', updatePosition)
    window.addEventListener('scroll', updatePosition, true)
    // Reposition when the tooltip itself changes size (step copy, fonts).
    const resizeObserver = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(updatePosition) : null
    if (tooltipRef.current) resizeObserver?.observe(tooltipRef.current)

    return () => {
      window.removeEventListener('resize', updatePosition)
      window.removeEventListener('scroll', updatePosition, true)
      resizeObserver?.disconnect()
      if (timeoutId !== undefined) clearTimeout(timeoutId)
    }
  }, [currentStepIndex, currentStep])

  const handleNext = useCallback(() => {
    const nextIndex = advanceGuide()
    if (nextIndex === -1) {
      // Guide complete — force re-render by toggling index
      setCurrentStepIndexState(-1)
    } else {
      setCurrentStepIndexState(nextIndex)
      dispatchGuideStepEvent(nextIndex)
    }
  }, [])

  // Clicking the highlighted target performs its real action and also
  // advances the guide, so the flow follows the user instead of waiting
  // for the tooltip's Next button. Only trusted (real user) clicks advance;
  // the auto-navigation above clicks elements programmatically.
  useEffect(() => {
    if (currentStepIndex < 0 || !currentStep) return
    const handler = (event: MouseEvent): void => {
      if (!event.isTrusted) return
      const target = findTargetElement(currentStep.targetSelector)
      if (target !== null && target.contains(event.target as Node)) {
        handleNext()
      }
    }
    document.addEventListener('click', handler, true)
    return () => { document.removeEventListener('click', handler, true) }
  }, [currentStepIndex, currentStep, handleNext])

  const handleSkip = () => {
    // Mark guide as complete
    completeGuide()
    setCurrentStepIndexState(-1)
  }

  if (currentStepIndex < 0 || !currentStep || !shouldShowGuide()) {
    return null
  }

  const content = (
    <>
      {/* Dark overlay with hole for target */}
      <div ref={overlayRef} className={css.overlay}>
        {targetRect && (
          <div
            className={css.highlight}
            style={{
              top: targetRect.top - 4,
              left: targetRect.left - 4,
              width: targetRect.width + 8,
              height: targetRect.height + 8,
            }}
          />
        )}
      </div>

      {/* Tooltip */}
      <div
        ref={tooltipRef}
        className={css.tooltip}
        style={{
          top: tooltipPos.top,
          left: tooltipPos.left,
        }}
      >
        <div className={css.tooltipHeader}>
          <span className={css.stepIndicator}>
            {currentStepIndex + 1} / {GUIDE_STEPS.length}
          </span>
          <button className={css.closeButton} onClick={handleSkip} aria-label={t('guideSkip')}>
            ✕
          </button>
        </div>
        <h3 className={css.tooltipTitle}>{t(currentStep.titleKey)}</h3>
        <p className={css.tooltipDescription}>{t(currentStep.descriptionKey)}</p>
        <div className={css.tooltipActions}>
          <button className={css.skipButton} onClick={handleSkip}>
            {t('guideSkip')}
          </button>
          <button className={css.nextButton} onClick={handleNext}>
            {isLastStep ? t('guideFinish') : t('guideNext')}
          </button>
        </div>
      </div>
    </>
  )

  return createPortal(content, document.body)
}

/**
 * Entry component registered in the `shell.overlay` slot.
 * Decides which phase to show: welcome tour first, then the spotlight guide.
 */
export function GuideOverlay({ t, useTheme }: GuideOverlayProps): React.ReactElement | null {
  // Resolved palette (system preference included) and theme revision, so the
  // tour follows appearance changes live and retints the Windows caption.
  const colorScheme = useTheme(snapshot => snapshot.active.colorScheme)
  const paletteRevision = useTheme(snapshot => snapshot.revision)
  const [phase, setPhase] = useState<'tour' | 'spotlight' | 'done'>(() => {
    if (shouldShowWelcomeTour()) return 'tour'
    return shouldShowGuide() ? 'spotlight' : 'done'
  })

  // Both finishing and skipping the tour reset and start the 4-step guide,
  // so no user lands in the app without seeing the configuration walkthrough.
  const handleTourDone = useCallback((): void => {
    completeWelcomeTour()
    restartGuide()
    setPhase('spotlight')
  }, [])

  if (phase === 'tour') return <WelcomeTour t={t} onDone={handleTourDone} scheme={colorScheme} paletteRevision={paletteRevision} />
  if (phase === 'spotlight') return <SpotlightGuide t={t} />
  return null
}
