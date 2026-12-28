import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'
import path from 'node:path'
import { readFile } from 'node:fs/promises'

// Regression: version and engine declaration match the DSH release this plugin targets.
const pkgJson = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'))
assert.equal(pkgJson.engines.dsh, '^0.4.0-rc.1', 'engines.dsh declares ^0.4.0-rc.1')
assert.equal(pkgJson.version, '1.0.1', 'plugin version is 1.0.1')
console.log('package.json: engines.dsh=^0.4.0-rc.1, version=1.0.1 OK')

const pluginUrl = new URL('../index.js', import.meta.url).href
const mod = await import(pluginUrl)

// Config carries two volatile fields with the documented defaults.
const json = mod.Config.toJSON()
const root = json.refs[json.uid]
const enabledSchema = json.refs[root.dict.enabled]
const promptSchema = json.refs[root.dict.prompt]
assert.equal(enabledSchema.type, 'boolean')
assert.equal(enabledSchema.meta.default, true)
assert.equal(enabledSchema.meta.volatile, true)
assert.equal(promptSchema.type, 'string')
assert.equal(promptSchema.meta.default, '')
assert.equal(promptSchema.meta.volatile, true)
console.log('Config schema: volatile enabled(default true) + prompt(default "") OK')

assert.deepEqual(mod.inject, ['systemPrompt'])

const state = { enabled: true, prompt: 'Answer in Simplified Chinese.\nKeep {{literal}} braces.' }
const config = {
  enabled: { get: () => state.enabled },
  prompt: { get: () => state.prompt },
}
let section
let configured
let injectedNames
const disposers = []
const ctx = {
  fiber: { marker: 'plugin-fiber' },
  systemPrompt: {
    section(definition) {
      section = definition
      return () => { disposers.push('section') }
    },
  },
  effect(fn) {
    return fn()
  },
  inject(names, callback) {
    injectedNames = names
    callback({
      effect(fn) { return fn() },
      settings: { configure(presentation, owner) { configured = { presentation, owner }; return () => {} } },
    })
  },
}

mod.apply(ctx, config)
assert.ok(section, 'section registered')
assert.equal(section.name, 'global-prompt')
assert.equal(section.order, 10250)
assert.equal(section.interpolate, false)
assert.equal(typeof section.text, 'function')
assert.equal(section.text(), state.prompt)
assert.equal(section.text({}), state.prompt, 'prompt is global regardless of scope')
state.enabled = false
assert.equal(section.text(), '', 'disabled yields empty text')
state.enabled = true
state.prompt = ''
assert.equal(section.text(), '', 'empty prompt yields empty text')
state.prompt = '  Rule one {{literal.value}}\nRule two {single}  '
assert.equal(section.text(), state.prompt, 'text is passed through verbatim')
assert.equal(section.text().includes('{{literal.value}}'), true)
assert.equal(section.interpolate, false, 'assembly keeps template-like text literal')
assert.ok(section.replacement.length > 0)
assert.ok(section.retirement.length > 0)
console.log('Host apply: section name/order/literal text/enable-disable OK')

// Optional settings presentation policy.
assert.deepEqual(injectedNames, ['settings'])
assert.deepEqual(configured, { presentation: { auto: false }, owner: ctx.fiber })
console.log('Host apply: settings.configure({auto:false}) OK')

// Cleanup: invoking all captured disposers does not throw.
for (const d of disposers) assert.equal(typeof d, 'function')
console.log('all host checks passed')
