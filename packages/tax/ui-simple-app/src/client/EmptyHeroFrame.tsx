import type { ReactNode } from 'react'
import type { HeroFrameOwnerProps } from '@deepseek-ai/dsh-client-ui-conversation/client'

/**
 * Empty replacement for the home hero frame. The official brand plugin paints
 * a pixel whale canvas below the conversation content; this plugin removes
 * that decoration by passing children through without a canvas layer.
 * @param props - the hero state and the wrapped scroll body.
 * @returns a layout-neutral wrapper around the children.
 */
export function EmptyHeroFrame({ children }: HeroFrameOwnerProps & { children: ReactNode }) {
  return <div style={{ display: 'contents' }}>{children}</div>
}
