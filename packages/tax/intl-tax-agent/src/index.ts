/**
 * International Tax Agent, node half: registers the built-in intl-tax agent
 * preset with its knowledge skill, and runs the daily tax brief automation
 * that arms itself once a local model finishes loading. Mounted through the
 * base bundle row, next to the Local Model Center it follows.
 *
 * @module @deepseek-ai/dsh-intl-tax-agent
 */

import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-agent-preset-registry'
import type {} from '@deepseek-ai/dsh-api-session-controller'
import type {} from '@deepseek-ai/dsh-api-workspace-controller'
import type {} from '@deepseek-ai/dsh-schedule'
import type {} from '@deepseek-ai/dsh-storage-domain'
import { intlTaxPresetDefinition } from './preset-definition.ts'
import { startAutomation } from './automation.ts'

export const name = 'intl-tax-agent'

/**
 * Register the preset and start the automation. Both halves wait for their
 * services through optional injection, so a deployment without the preset
 * registry or the Schedule service simply skips the corresponding half. The
 * automation also waits for the Session controller: seeding a `target: new`
 * task is refused until this Host can create Sessions, and for the Workspace
 * controller so the task runs inside the default workspace.
 * @param ctx - Plugin context of the host composition.
 */
export function apply(ctx: Context): void {
  ctx.inject(['agentPresets'], (child) => {
    child.effect(async () => child.agentPresets.register(intlTaxPresetDefinition()), 'intl-tax-agent: preset registration')
  })
  ctx.inject(['schedule', 'storageDomain', 'sessionController', 'workspaceController'], (child) => {
    void startAutomation(child)
  })
}
