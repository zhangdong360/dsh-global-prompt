/**
 * Host half of dsh-global-prompt.
 *
 * Registers one global system-prompt section whose text is read from two
 * volatile Config fields. Settings writes those fields in place, so a save
 * needs no restart and the next prompt assembly picks up the new text.
 */
// Vendored MIT copy of @deepseek-ai/schemastery 3.20.0 + its cosmokit runtime,
// so this directory can be linked directly from the workspace without its own
// package installation. Both licenses ship in vendor/.
import z from './vendor/schemastery.mjs'

export const inject = ['systemPrompt']

export const Config = z.object({
  /** Whether the custom global prompt is included. */
  enabled: z.boolean().default(true).volatile(),
  /** Plain-text instructions appended to every agent's system prompt. */
  prompt: z.string().default('').volatile(),
})

export function apply(ctx, config) {
  ctx.effect(() => ctx.systemPrompt.section({
    // Stable identity across reloads, updates, resume, and forks.
    name: 'global-prompt',
    // After every built-in section, including the deployment persona suffix.
    order: 10250,
    // Keep braces and any other template-like syntax literally.
    interpolate: false,
    text: () => {
      if (config.enabled.get() === false) return ''
      const prompt = config.prompt.get()
      return typeof prompt === 'string' ? prompt : ''
    },
    replacement: 'The user updated the global prompt. If no instructions follow, earlier global prompt instructions no longer apply.',
    retirement: 'The user removed the global prompt; earlier global prompt instructions no longer apply.',
  }), 'global-prompt: system prompt section')

  // Optional: this bundle ships its own settings page, so tell the Settings
  // service not to build an automatic schema page for this entry. The prompt
  // section keeps working in profiles that do not load Settings.
  ctx.inject(['settings'], (child) => {
    child.effect(() => child.settings.configure({ auto: false }, ctx.fiber), 'global-prompt: settings presentation')
  })
}
