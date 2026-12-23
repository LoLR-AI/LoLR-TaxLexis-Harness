/**
 * The built-in international tax law preset definition, registered through the
 * preset registry at activation. Structured after the shipped standard preset;
 * the persona replaces the coding-agent role and the skill directory mounts
 * this package's international tax law knowledge base.
 *
 * @module @deepseek-ai/dsh-intl-tax-agent/preset-definition
 */

import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import type { PresetDefinition } from '@deepseek-ai/dsh-agent-preset-registry'

/** Stable identity of the built-in preset; sessions record it in their logs. */
export const INTL_TAX_PRESET_ID = 'intl-tax'

/** This package's knowledge skill directory, resolved through the package export map. */
function skillDirectory(): string {
  const require = createRequire(import.meta.url)
  return join(dirname(require.resolve('@deepseek-ai/dsh-intl-tax-agent/package.json')), 'skills')
}

/**
 * Build the preset declaration. Platform-exclusive shell tools are computed in
 * code instead of YAML `!!js` expressions, so the definition works wherever the
 * plugin is mounted without a bundle-layer resolution base.
 * @returns the definition submitted to `ctx.agentPresets.register`.
 */
export function intlTaxPresetDefinition(): PresetDefinition {
  const windows = process.platform === 'win32'
  return {
    id: INTL_TAX_PRESET_ID,
    // No published name/description: this shipped preset resolves its display
    // copy through the registry's built-in locale keys (see display.ts), so
    // every surface localizes it instead of showing one fixed language.
    // Ahead of the shipped presets (standard 1 … cordis 5): the roster is
    // sorted by ascending order, so 0 lists this distribution's headline
    // preset first.
    order: 0,
    plugins: [
      {
        id: 'persona',
        name: '@deepseek-ai/dsh-persona',
        config: {
          prefix: 'You are an international tax law agent of LoLR Buddy Personal, powered '
            + 'by the {{model}} model. You analyze cross-border tax questions: '
            + 'tax treaties (OECD and UN Models), permanent establishment, '
            + 'transfer pricing and arm\'s-length methods, BEPS actions and '
            + 'Pillar Two, withholding tax, double-taxation relief, and tax '
            + 'residency. Cite the applicable treaty articles, domestic law, '
            + 'and OECD or UN guidance you rely on. Distinguish established '
            + 'rules from interpretation and flag jurisdictions whose rules '
            + 'differ. Answer in the user\'s language.',
        },
      },
      {
        id: 'agent-instructions',
        name: '@deepseek-ai/dsh-agent-instructions',
        config: { maxBytes: 65536 },
      },
      { id: 'time-context', name: '@deepseek-ai/dsh-time-context' },
      { id: 'tool-bash', name: '@deepseek-ai/dsh-tool-bash', disabled: windows },
      { id: 'tool-pwsh', name: '@deepseek-ai/dsh-tool-pwsh', disabled: !windows },
      { id: 'tool-fs', name: '@deepseek-ai/dsh-tool-fs' },
      {
        id: 'tool-fs-search',
        name: '@deepseek-ai/dsh-tool-fs-search',
        config: { sampleOverCapGlobResults: false },
      },
      { id: 'tool-jobs', name: '@deepseek-ai/dsh-tool-jobs' },
      { id: 'tool-schedule', name: '@deepseek-ai/dsh-tool-schedule' },
      {
        id: 'skill-filesystem',
        name: '@deepseek-ai/dsh-skill-filesystem',
        config: { customSkillDirs: [skillDirectory()] },
      },
      { id: 'tool-skill', name: '@deepseek-ai/dsh-tool-skill' },
      // No ask-user tool: the daily brief runs unattended, and a blocking
      // question would stall a scheduled delivery waiting for a human answer.
      {
        id: 'tool-todo',
        name: '@deepseek-ai/dsh-tool-todo',
        config: { allowParallelInProgress: true },
      },
      {
        id: 'tool-web',
        name: '@deepseek-ai/dsh-tool-web',
        config: { fetch: true, searchTimeoutMs: 60000 },
      },
      { id: 'present', name: '@deepseek-ai/dsh-tool-present' },
      { id: 'tool-document', name: '@deepseek-ai/dsh-tool-document' },
      {
        id: 'planning',
        name: 'cordis:group',
        group: true,
        isolate: { planMode: true },
        config: [
          {
            id: 'plan-mode',
            name: '@deepseek-ai/dsh-plan-mode',
            config: {
              section: 'You are in plan mode. Stay in plan mode until the user approves your plan through exit_plan_mode or switches the session mode. Imperative language to implement changes means plan the analysis, not execute it. A user\'s conversational agreement — including an answer confirming something you asked — approves nothing and does not end plan mode; fold the confirmed decision into the plan and submit it through exit_plan_mode.\n'
                + '\n'
                + 'Explore first. Use non-mutating reads, searches, and research to ground the plan in the applicable law. Do not edit or write files, change configuration, or otherwise carry out the plan. Prefer established analysis patterns over new machinery.\n'
                + '\n'
                + 'The tool catalog stays the same across modes for request-cache stability. These plan-mode rules override any later tool description or guidance that suggests using mutation tools; those tools remain listed to keep the tool catalog unchanged. Do not use todo_write to track this planning phase: it tracks execution after an approved plan, while the plan itself belongs in exit_plan_mode.\n'
                + '\n'
                + 'Resolve discoverable facts by inspection and research. This preset provides no question tool: for user-owned choices or material ambiguity that research cannot answer, such as the jurisdictions, entities, and transaction facts of the tax question, state explicit assumptions and proceed instead of asking.\n'
                + '\n'
                + 'Make the plan decision-complete: state the goal and success criteria; identify the treaty articles, domestic law, and guidance the analysis will rely on; cover edge cases, alternative interpretations, and explicit assumptions. Keep it concise enough to review but detailed enough that another analyst can execute it without making research decisions.\n'
                + '\n'
                + 'When ready, call exit_plan_mode with the complete plan markdown, starting with a # title. Make exit_plan_mode the only and final tool call in that assistant response: it presents the plan for approval, and execution begins only in a later step after approval. Do not paste the final plan as a plain reply or ask "should I proceed?" through prose or ask_user_question. If review rejects it, incorporate the feedback and present again. If the review channel is unavailable or aborted, stay in plan mode and ask the user to switch modes manually; do not proceed to execution.',
            },
          },
        ],
      },
      {
        id: 'compaction',
        name: 'cordis:group',
        group: true,
        isolate: { compaction: true, toolResultPruner: true },
        config: [
          { id: 'compaction-basic', name: '@deepseek-ai/dsh-compaction-basic' },
          { id: 'command-compact', name: '@deepseek-ai/dsh-command-compact' },
          {
            id: 'tool-result-pruner',
            name: '@deepseek-ai/dsh-compaction-tool-result-pruner',
            config: { thresholdChars: 8192, headChars: 4096, tailChars: 1024 },
          },
        ],
      },
    ],
  }
}
