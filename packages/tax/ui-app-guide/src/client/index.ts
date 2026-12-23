/**
 * Application guide plugin: the first-run experience in two phases —
 * a 5-page swipeable welcome tour introducing the product, then a 4-step
 * spotlight overlay (Settings → Hardware & Engine → Model Market → My Models).
 * Finishing or skipping the tour always leads into the spotlight guide.
 *
 * Uses `shell.overlay` slot to render at the frame level,
 * without modifying any native source code.
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-locale/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-slots/client'
import type {} from '@deepseek-ai/dsh-client-ui-theme/client'
import { GuideOverlay } from './GuideOverlay.tsx'
import { en, ja, es, fr, de, ru, pt, zh, type GuideKey } from './locales.ts'

/** Dictionary namespace owned by this plugin. */
const NS = 'appGuide'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** The app guide copy. */
    'appGuide': GuideKey
  }
}

/** Required services: the UI slot registry, the locale dictionaries and the theme runtime. */
export const inject = ['slots', 'locale', 'theme']

/**
 * Register the guide overlay into the `shell.overlay` slot.
 * @param ctx - Client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), 'ui-app-guide: copy dictionaries')
  const t = ctx.locale.bind(NS) as (key: GuideKey) => string

  ctx.slots.inject('shell.overlay', () => ctx.slots.register({
    name: 'shell.overlay',
    id: 'app-guide-overlay',
    locale: NS,
    inject: () => ({ t }),
  }, GuideOverlay))
}
