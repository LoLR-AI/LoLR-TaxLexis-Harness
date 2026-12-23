/**
 * The built-in daily international tax brief automation. Seeds one paused
 * Schedule task on first activation, arms it once a local model finishes
 * loading, and pauses it again when no local model is running. The task's
 * deliveries create fresh sessions under the intl-tax preset.
 *
 * @module @deepseek-ai/dsh-intl-tax-agent/automation
 */

import { z } from 'zod'
import type { Context } from '@deepseek-ai/cordis'
import { defineDomain, domainTable, type Domain } from '@deepseek-ai/dsh-storage-domain'
import { ScheduleId } from '@deepseek-ai/dsh-schedule'
import type {} from '@deepseek-ai/dsh-agent-default-model'
import type {} from '@deepseek-ai/dsh-api-workspace-controller'
import type {} from '@deepseek-ai/dsh-local-model-center'
import { INTL_TAX_PRESET_ID } from './preset-definition.ts'

/** Fixed display title of the built-in task. */
const TASK_TITLE = '国际税务每日简报'

/** Brief-writing instruction, also the exact prompt of pre-unattended seeds. */
const TASK_PROMPT_BASE = '请生成今日国际税务简报：使用联网搜索工具检索过去 24 小时内税收协定、'
  + 'OECD/G20 BEPS 包容性框架、支柱二（GloBE）、转让定价、预提税与跨境税收争议领域的最新政策、'
  + '裁决与官方指引；按主题归纳为中文简报，每条注明来源链接与发布日期，区分已生效规则与征求意见稿；'
  + '如当日无重大更新，请明确说明并列出值得持续关注的议题。'

/** Unattended-run rule appended so a delivery never waits for a human answer. */
const UNATTENDED_NOTE = '本任务为无人值守自动化：不要向用户提问或等待确认，遇到不确定处自行做出合理假设并在简报中注明。'

/** Instruction delivered to each fresh intl-tax session. */
const TASK_PROMPT = TASK_PROMPT_BASE + UNATTENDED_NOTE

/** Local wall-clock delivery time of the daily brief. */
const TASK_TIME = '09:00:00'

/** Provider route every loaded local model is published under. */
const LOCAL_PROVIDER = 'local-model-center'

/** Key of the single seed record in the state table. */
const SEED_KEY = 'daily-brief'

/** Durable seed record: the identity of the built-in task once created. */
const seedStateSchema = z.object({ taskId: z.string().min(1) }).strict()

/** Plugin-owned domain remembering the seeded task across restarts. */
const automationDomain = defineDomain({
  name: 'intl_tax_agent', version: 1,
  tables: { state: domainTable<string, z.infer<typeof seedStateSchema>>(seedStateSchema) },
})

/**
 * Resolve the directory of the default Workspace, initializing it on first use.
 * The brief delivers there so its sessions join the user's default Workspace
 * instead of the Host project directory. A resolution failure degrades to the
 * Host default rather than blocking the automation.
 * @param ctx - Context carrying the Workspace controller.
 * @returns the default Workspace path, or undefined when it cannot be resolved.
 */
async function defaultWorkspaceCwd(ctx: Context): Promise<string | undefined> {
  try {
    const initialized = await ctx.workspaceController.initializeDefault(AbortSignal.timeout(15_000))
    return initialized?.workspace.path
  } catch (error: unknown) {
    ctx.logger.warn(`intl-tax-agent: could not resolve the default workspace: ${String(error)}`)
    return undefined
  }
}

/**
 * Seed the built-in task once and return its identity. A stored record whose
 * task the user deleted is respected: the automation stays disarmed instead of
 * recreating the task. User edits to title, prompt, or timing are never
 * overwritten; the delivery directory is kept pointed at the default
 * Workspace, and an untouched pre-unattended seed prompt is upgraded once.
 * @param ctx - Context with the schedule service and the opened state domain.
 * @param domain - Opened plugin state domain.
 * @param cwd - Default Workspace directory for each delivery, when resolved.
 * @returns the built-in task id, or undefined when seeding is impossible or declined.
 */
async function seedTask(
  ctx: Context,
  domain: Domain<typeof automationDomain>,
  cwd: string | undefined,
): Promise<ReturnType<typeof ScheduleId> | undefined> {
  const state = domain.table('state')
  const saved = state.get(SEED_KEY)
  if (saved !== undefined) {
    const id = ScheduleId(saved.taskId)
    const view = await ctx.schedule.view({ id })
    if ('code' in view) {
      ctx.logger.info('intl-tax-agent: the built-in task was deleted; not recreating it')
      return undefined
    }
    // Keep the built-in task delivering into the default Workspace; a target
    // patch alone leaves the stored status and timing untouched.
    if (cwd !== undefined && view.target.kind === 'new' && view.target.create.cwd !== cwd) {
      await ctx.schedule.edit({ id, action: 'update', patch: { target: { kind: 'new', create: { ...view.target.create, cwd } } } })
      ctx.logger.info(`intl-tax-agent: pointed the daily tax brief task at the default workspace ${cwd}`)
    }
    // Upgrade an untouched pre-unattended seed prompt once; user-edited
    // prompts differ from the old seed text and are left alone.
    if (view.prompt === TASK_PROMPT_BASE) {
      await ctx.schedule.edit({ id, action: 'update', patch: { prompt: TASK_PROMPT } })
      ctx.logger.info('intl-tax-agent: upgraded the daily tax brief prompt to the unattended wording')
    }
    return id
  }
  const entry = await ctx.schedule.create({
    title: TASK_TITLE,
    prompt: TASK_PROMPT,
    timing: { kind: 'daily', daily: { time: TASK_TIME, time_zone: Intl.DateTimeFormat().resolvedOptions().timeZone } },
    target: { kind: 'new', create: { agentPreset: INTL_TAX_PRESET_ID, ...(cwd === undefined ? {} : { cwd }) } },
  })
  // Creation always arms the task; the brief must wait for a loaded model.
  await ctx.schedule.edit({ id: entry.id, action: 'update', patch: { active: false } })
  await state.put(SEED_KEY, { taskId: entry.id })
  ctx.logger.info(`intl-tax-agent: seeded the daily tax brief task ${entry.id} (paused until a local model loads)`)
  return entry.id
}

/**
 * Point the default model at a running local model when the current default is
 * not one, so scheduled sessions can run fully offline.
 * @param ctx - Context optionally carrying the default-model service.
 * @param modelId - freshly loaded local model to prefer.
 */
async function ensureLocalDefaultModel(ctx: Context, modelId: string): Promise<void> {
  const defaults = ctx.get('agentDefaultModel')
  if (defaults === undefined) return
  const current = defaults.currentSelection()
  const running = ctx.get('localModelCenter')?.runningModels() ?? []
  const alreadyLocal = current.provider === LOCAL_PROVIDER && running.some(model => model.modelId === current.model)
  if (alreadyLocal) return
  await defaults.saveSelection({ provider: LOCAL_PROVIDER, model: modelId })
}

/**
 * Start the automation: seed the task, reconcile its active state with the
 * models already running, and follow later load/unload events. Every failure
 * is logged and never blocks host startup.
 * @param ctx - Context with the schedule and storageDomain services.
 */
export async function startAutomation(ctx: Context): Promise<void> {
  let domain: Domain<typeof automationDomain>
  try {
    domain = await ctx.storageDomain.open(automationDomain)
  } catch (error: unknown) {
    ctx.logger.warn(`intl-tax-agent: could not open the automation state domain: ${String(error)}`)
    return
  }
  ctx.effect(() => () => domain.close(), 'intl-tax-agent: automation domain')

  let taskId: ReturnType<typeof ScheduleId> | undefined
  try {
    const cwd = await defaultWorkspaceCwd(ctx)
    taskId = await seedTask(ctx, domain, cwd)
  } catch (error: unknown) {
    ctx.logger.warn(`intl-tax-agent: could not seed the daily tax brief task: ${String(error)}`)
    return
  }
  if (taskId === undefined) return
  const id = taskId

  /** Toggle the task only when its stored status differs, leaving user timing edits untouched. */
  const setActive = async (active: boolean): Promise<void> => {
    try {
      const view = await ctx.schedule.view({ id })
      if ('code' in view || (view.status === 'active') === active) return
      await ctx.schedule.edit({ id, action: 'update', patch: { active } })
    } catch (error: unknown) {
      ctx.logger.warn(`intl-tax-agent: could not ${active ? 'arm' : 'pause'} the daily tax brief task: ${String(error)}`)
    }
  }

  const onModelLoaded = async (modelId: string): Promise<void> => {
    try {
      await ensureLocalDefaultModel(ctx, modelId)
    } catch (error: unknown) {
      ctx.logger.warn(`intl-tax-agent: could not set the local default model: ${String(error)}`)
    }
    await setActive(true)
  }

  ctx.on('local-model-center/model-loaded', ({ modelId }) => { void onModelLoaded(modelId) })
  ctx.on('local-model-center/model-unloaded', () => {
    const running = ctx.get('localModelCenter')?.runningModels() ?? []
    if (running.length === 0) void setActive(false)
  })

  // Startup reconciliation: restored models may already be running, and a task
  // left active by a previous process must pause when nothing restored.
  const running = ctx.get('localModelCenter')?.runningModels() ?? []
  const first = running[0]
  if (first !== undefined) await onModelLoaded(first.modelId)
  else await setActive(false)
}
