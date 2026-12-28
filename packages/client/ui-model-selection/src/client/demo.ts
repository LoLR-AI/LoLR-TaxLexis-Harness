/**
 * Demo-route display decoration. The built-in `lolr-cloud` route's models
 * carry a localized "(Demo)" suffix on their display names; the decoration
 * lives at the render faces (composer seat + /model popup) so a locale switch
 * re-renders the suffix, and model ids / selections stay untouched.
 */
import type { TranslateNS } from '@deepseek-ai/dsh-client-ui-slots/client'

/** Provider id of the built-in demo route (base bundle row `llm-pi-ai-lolr-cloud`). */
export const DEMO_PROVIDER = 'lolr-cloud'

/** Append the localized demo suffix to a demo-route model's display name. */
export function modelDisplayName(providerId: string, name: string, t: TranslateNS<'model'>): string {
  return providerId === DEMO_PROVIDER ? `${name} ${t('demo.suffix')}` : name
}

/** Append the localized demo suffix to the demo route's provider display name. */
export function providerDisplayName(providerId: string, name: string, t: TranslateNS<'model'>): string {
  return providerId === DEMO_PROVIDER ? `${name} ${t('demo.suffix')}` : name
}