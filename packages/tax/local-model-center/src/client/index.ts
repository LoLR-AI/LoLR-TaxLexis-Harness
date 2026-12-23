/**
 * Local Model Center settings section, browser half: registers the
 * `local-model-center` row in the Settings navigation with the three-tab
 * surface (market, local models, hardware and engine). Live data comes from
 * the same package's Host routes at `/api/local-model-center/*` via `api.ts`.
 */
import type { Context as ClientContext } from '@deepseek-ai/cordis'
// Type-only: pulls the renderer's Context merge (ctx.slots service face).
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
// Type-only: pulls the settings shell's SlotMap merge (the 'settings.section' entry).
import type {} from '@deepseek-ai/dsh-client-ui-settings/client'
// Type-only: pulls the locale plugin's Context merge (ctx.locale).
import type {} from '@deepseek-ai/dsh-client-locale/client'
import { LocalModelCenterSection } from './pages/LocalModelCenterSection.tsx'
import type { LocalModelCenterSectionInjected } from './pages/LocalModelCenterSection.tsx'
import { en, ja, es, fr, de, ru, pt, zh, type LocalModelCenterKey } from './locales.ts'

export type { LocalModelCenterSectionInjected, LocalModelCenterSectionProps } from './pages/LocalModelCenterSection.tsx'
export type { LocalModelCenterKey } from './locales.ts'

/** Dictionary namespace owned by this plugin. */
const NS = 'settings.local-model-center'

declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** The Local Model Center settings copy. */
    'settings.local-model-center': LocalModelCenterKey
  }
}

/** Required services: the UI slot registry and the locale dictionaries. */
export const inject = ['slots', 'locale']

/**
 * Register the Local Model Center section on the Settings page.
 * @param ctx - Client root context.
 */
export function apply(ctx: ClientContext): void {
  ctx.effect(() => ctx.locale.register(NS, { zh, en, ja, es, fr, de, ru, pt }), 'ui-settings-local-model-center: copy dictionaries')
  const t = ctx.locale.bind(NS) as LocalModelCenterSectionInjected['t']
  ctx.slots.inject('settings.section', () => ctx.slots.register({
    name: 'settings.section',
    id: 'local-model-center',
    order: 12,
    label: () => t('nav'),
    inject: (): LocalModelCenterSectionInjected => ({ t }),
  }, LocalModelCenterSection))
}
