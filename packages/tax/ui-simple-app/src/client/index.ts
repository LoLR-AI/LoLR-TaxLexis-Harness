/**
 * Simple app brand plugin: replaces the official DeepSeek sidebar brand and
 * home hero frame with custom branding. Also updates the document title.
 *
 * The companion patch in `packages/bundle/web-app/cordis.patch.yml` disables
 * `ui-brand-official`, `ui-settings-account`, `ui-account-notifications`,
 * `ui-message-feedback`, and `message-feedback`; this plugin fills the brand
 * slots those rows would have occupied.
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-sidebar/client'
import type {} from '@deepseek-ai/dsh-client-ui-conversation/client'
// Type-only: pulls the locale plugin's Context merge (ctx.locale).
import type {} from '@deepseek-ai/dsh-client-locale/client'
import { SimpleAppMark } from './SimpleAppMark.tsx'
import { SimpleAppName } from './SimpleAppName.tsx'
import { EmptyHeroFrame } from './EmptyHeroFrame.tsx'
import { en, ja, es, fr, de, ru, pt, zh, type SimpleAppKey } from './locales.ts'

/** Dictionary namespace owned by this plugin. */
const NS = 'simple-app'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** The simple-app brand copy. */
    'simple-app': SimpleAppKey
  }
}

/** Required services: the UI slot registry and the locale dictionaries. */
export const inject = ['slots', 'locale']

/**
 * Fill sidebar brand slots with custom artwork and replace the home hero
 * frame with an empty container (removing the pixel whale decoration).
 * @param ctx - Client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), 'ui-simple-app: copy dictionaries')
  const t = ctx.locale.bind(NS) as (key: SimpleAppKey) => string

  ctx.slots.inject('sidebar.brand.mark', () =>
    ctx.slots.inject('sidebar.brand.name', function* () {
      yield ctx.slots.register({ name: 'sidebar.brand.mark' }, SimpleAppMark)
      yield ctx.slots.register({ name: 'sidebar.brand.name', inject: (): { t: (key: SimpleAppKey) => string } => ({ t }) }, SimpleAppName)
    }))

  ctx.slots.inject('conversation.hero.brand.mark', () => ctx.slots.register({
    name: 'conversation.hero.brand.mark',
  }, SimpleAppMark))

  ctx.slots.inject('conversation.hero.frame', () => ctx.slots.register({
    name: 'conversation.hero.frame',
    id: 'simple-app-hero',
  }, EmptyHeroFrame))

  // Update document title to reflect the new brand.
  if (typeof document !== 'undefined') {
    const updateTitle = (): void => {
      if (document.title !== 'LoLR TaxLexis (Harness)') {
        document.title = 'LoLR TaxLexis (Harness)'
      }
    }
    updateTitle()
    const titleEl = document.querySelector('title')
    if (titleEl) {
      const observer = new MutationObserver(updateTitle)
      observer.observe(titleEl, { childList: true, characterData: true, subtree: true })
    }
  }
}
