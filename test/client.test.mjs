import assert from 'node:assert/strict'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

// ---- Minimal hook runtime used only to exercise component logic without a DOM. ----
function createHarness() {
  return {
    hooks: [],
    cursor: 0,
    pendingEffects: [],
    rendering: false,
    dirty: false,
    tree: null,
    React: null,
  }
}

function makeReact(harness) {
  const React = {
    createElement(type, props, ...children) {
      const flat = children.length === 0 ? undefined : children.length === 1 ? children[0] : children
      return { type, props: { ...(props || {}), children: flat } }
    },
    useId() {
      return ':r0:'
    },
    useCallback(fn, deps) {
      const i = harness.cursor++
      const prev = harness.hooks[i]
      if (!prev || depsChanged(prev.deps, deps)) harness.hooks[i] = { deps, value: fn }
      return harness.hooks[i].value
    },
    useState(initial) {
      const i = harness.cursor++
      if (!harness.hooks[i]) harness.hooks[i] = { value: typeof initial === 'function' ? initial() : initial }
      const slot = harness.hooks[i]
      const set = (next) => {
        const value = typeof next === 'function' ? next(slot.value) : next
        if (Object.is(value, slot.value)) return
        slot.value = value
        schedule()
      }
      return [slot.value, set]
    },
    useEffect(fn, deps) {
      const i = harness.cursor++
      const prev = harness.hooks[i]
      if (!prev || depsChanged(prev.deps, deps)) {
        if (prev && typeof prev.cleanup === 'function') harness.pendingCleanups.push(prev.cleanup)
        const slot = { deps }
        harness.hooks[i] = slot
        harness.pendingEffects.push(() => { slot.cleanup = fn() })
      }
    },
    useSyncExternalStore(subscribe, getSnapshot) {
      const i = harness.cursor++
      if (!harness.hooks[i]) {
        harness.hooks[i] = { subscribed: true }
        harness.pendingEffects.push(() => {
          harness.hooks[i].unsubscribe = subscribe(() => schedule())
        })
      }
      return getSnapshot()
    },
  }
  function depsChanged(a, b) {
    if (!a || !b || a.length !== b.length) return true
    return a.some((v, i) => !Object.is(v, b[i]))
  }
  function schedule() {
    if (harness.rendering) { harness.dirty = true; return }
    render()
  }
  function render() {
    if (!harness.Component) return
    let guard = 0
    do {
      harness.dirty = false
      harness.rendering = true
      harness.cursor = 0
      harness.pendingEffects = []
      harness.pendingCleanups = []
      harness.tree = harness.Component(harness.props)
      harness.rendering = false
      const cleanups = harness.pendingCleanups
      harness.pendingCleanups = []
      for (const cleanup of cleanups) cleanup()
      const effects = harness.pendingEffects
      harness.pendingEffects = []
      for (const effect of effects) effect()
      if (++guard > 50) throw new Error('render loop')
    } while (harness.dirty)
  }
  harness.render = render
  return React
}

function find(tree, predicate, out = []) {
  if (tree == null || typeof tree !== 'object') return out
  if (Array.isArray(tree)) { for (const node of tree) find(node, predicate, out); return out }
  if (predicate(tree)) out.push(tree)
  if (tree.props && tree.props.children !== undefined) find(tree.props.children, predicate, out)
  return out
}
function textOf(tree) {
  if (tree == null) return ''
  if (typeof tree === 'string' || typeof tree === 'number') return String(tree)
  if (Array.isArray(tree)) return tree.map(textOf).join('')
  return tree.props ? textOf(tree.props.children) : ''
}
function byClass(tree, cls) {
  return find(tree, (n) => typeof n.props?.className === 'string' && n.props.className.split(' ').includes(cls))
}

// ---- Fake settings form backed by a snapshot + subscribers, like ConfigForms. ----
function createForm() {
  let snapshot = {
    status: 'ready', value: { enabled: true, prompt: '' }, base: {}, user: {},
    revision: 1, writable: true,
  }
  const listeners = new Set()
  const calls = []
  let nextOutcome = 'accept'
  const form = {
    getSnapshot: () => snapshot,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener) },
    async mutate(ops, revision) {
      calls.push({ ops: structuredClone(ops), revision })
      if (nextOutcome === 'throw') throw new Error('network down')
      if (nextOutcome === 'reject') return false
      const next = { ...snapshot.value }
      for (const op of ops) { if (op.op === 'set') next[op.path[0]] = op.value }
      snapshot = { ...snapshot, value: next, revision: snapshot.revision + 1, user: next }
      for (const listener of listeners) listener()
      return true
    },
    calls,
    setOutcome(outcome) { nextOutcome = outcome },
    emit(nextSnapshot) { snapshot = nextSnapshot; for (const listener of listeners) listener() },
  }
  return form
}

// Load the browser module through its real ModuleLoader contract.
const harness = createHarness()
harness.React = makeReact(harness)
let loaded
const windowListeners = new Map()
globalThis.window = {
  __ModuleLoader__: { load(definition) { loaded = definition } },
  addEventListener(type, listener) {
    if (!windowListeners.has(type)) windowListeners.set(type, new Set())
    windowListeners.get(type).add(listener)
  },
  removeEventListener(type, listener) {
    windowListeners.get(type)?.delete(listener)
  },
}
await import(new URL('../client.js', import.meta.url).href)
assert.equal(loaded.id, 'dsh-global-prompt')

// ---- Load the plugin with a fake Client context. ----
const form = createForm()
let dictionaries
let localeId = 'zh'
const registrations = []
const ctx = {
  effect(fn) { return fn() },
  locale: {
    bind() {
      return (key, params = {}) => {
        const template = dictionaries[localeId][key]
        if (template === undefined) throw new Error('missing locale key: ' + key)
        return template.replace(/\{(\w+)\}/g, (_, name) => String(params[name]))
      }
    },
    register(ns, tables) { dictionaries = tables; return () => {} },
  },
  configForms: {
    get(id) { assert.equal(id, 'global-prompt'); return form },
    whileServed(namespaces, register) {
      assert.deepEqual([...namespaces], ['global-prompt'])
      return register(new Set(namespaces))
    },
  },
  slots: {
    inject(name, callback) { return callback() },
    register(options, Component) {
      registrations.push({ options, Component })
      return () => {}
    },
  },
}

const plugin = loaded.factory((name) => {
  if (name === 'react') return harness.React
  throw new Error('unexpected require: ' + name)
})
assert.deepEqual(plugin.inject, ['slots', 'locale', 'configForms'])
plugin.apply(ctx)

assert.equal(dictionaries.zh.title, '全局提示词')
assert.equal(dictionaries.en.title, 'Global prompt')
assert.deepEqual(Object.keys(dictionaries.zh).sort(), Object.keys(dictionaries.en).sort(), 'locale dictionaries have the same keys')
assert.equal(registrations.length, 2)
const page = registrations.find((r) => r.options.name === 'settings.section')
const icon = registrations.find((r) => r.options.name === 'settings.section.icon')
assert.equal(page.options.id, 'global-prompt')
assert.equal(page.options.order, 35)
assert.equal(page.options.locale, 'globalPrompt')
assert.equal(icon.options.id, 'global-prompt')
assert.equal(page.options.label(), '全局提示词')
localeId = 'en'
assert.equal(page.options.label(), 'Global prompt')
localeId = 'zh'
assert.deepEqual(page.options.inject(), { form })
console.log('Client registration: section + icon, localized label, injected form OK')

// ---- Render and drive the page. ----
harness.Component = page.Component
harness.props = { t: ctx.locale.bind('globalPrompt'), form }
harness.render()

let textarea = find(harness.tree, (n) => n.type === 'textarea')[0]
let toggle = find(harness.tree, (n) => n.props?.role === 'switch')[0]
let feedback = byClass(harness.tree, 'dsh-gp-feedback')[0]
let buttons = find(harness.tree, (n) => n.type === 'button' && n.props?.className?.includes('dsh-gp-btn'))
const discardBtn = () => buttons.find((b) => b.props.className.includes('ghost'))
const saveBtn = () => buttons.find((b) => b.props.className.includes('primary'))
const isOff = (node) => node.props['aria-disabled'] === 'true'
const refresh = () => {
  textarea = find(harness.tree, (n) => n.type === 'textarea')[0]
  toggle = find(harness.tree, (n) => n.props?.role === 'switch')[0]
  feedback = byClass(harness.tree, 'dsh-gp-feedback')[0]
  buttons = find(harness.tree, (n) => n.type === 'button' && n.props?.className?.includes('dsh-gp-btn'))
}
const feedbackText = () => textOf(feedback)
const alertText = (tree = harness.tree) => {
  const node = find(tree, (n) => n.props?.role === 'alert')[0]
  return node ? textOf(node) : ''
}

assert.equal(textarea.props.value, '')
assert.equal(toggle.props['aria-checked'], 'true')
assert.equal(isOff(toggle), false)
assert.equal(isOff(saveBtn()), true)
assert.equal(isOff(discardBtn()), true)
assert.equal(textarea.props.readOnly, false)
assert.equal(feedbackText(), '')

// Edit + toggle stage locally, never writing until Save.
toggle.props.onClick(); refresh()
assert.equal(toggle.props['aria-checked'], 'false')
const draftText = '始终用中文回答。\n保留 {{braces}} 原样。'
textarea.props.onChange({ target: { value: draftText } })
refresh()
assert.equal(textarea.props.value, draftText)
assert.equal(isOff(saveBtn()), false)
assert.equal(feedbackText(), '有未保存的更改')
assert.equal(form.calls.length, 0)
const countNode = byClass(harness.tree, 'dsh-gp-meta')[0]
assert.ok(textOf(countNode).includes('共 ' + Array.from(draftText).length + ' 个字符'), 'character count updates: ' + textOf(countNode))
assert.equal(windowListeners.get('beforeunload')?.size, 1, 'dirty page warns before unload')

// Discard restores the saved values.
discardBtn().props.onClick(); refresh()
assert.equal(textarea.props.value, '')
assert.equal(toggle.props['aria-checked'], 'true')
assert.equal(isOff(saveBtn()), true)
assert.equal(feedbackText(), '')

// Save writes both fields atomically with the base revision fence.
textarea.props.onChange({ target: { value: 'Always answer in Chinese.' } })
refresh()
assert.equal(toggle.props['aria-checked'], 'true')
saveBtn().props.onClick()
await Promise.resolve(); await Promise.resolve()
refresh()
assert.equal(form.calls.length, 1)
assert.deepEqual(form.calls[0], {
  ops: [
    { op: 'set', path: ['enabled'], value: true },
    { op: 'set', path: ['prompt'], value: 'Always answer in Chinese.' },
  ],
  revision: 1,
})
assert.equal(feedbackText(), '已保存，将从下一次模型请求开始生效。')
assert.equal(feedback.props['data-tone'], 'success')
assert.equal(isOff(saveBtn()), true)
assert.equal(isOff(discardBtn()), true)

// Failure: thrown transport error keeps the draft and reports through the alert region.
form.setOutcome('throw')
textarea.props.onChange({ target: { value: 'changed while offline' } })
refresh()
saveBtn().props.onClick()
await Promise.resolve(); await Promise.resolve()
refresh()
assert.equal(textarea.props.value, 'changed while offline')
assert.equal(feedback.props['data-tone'], 'error')
assert.equal(alertText(), '保存失败：network down')
assert.equal(isOff(saveBtn()), false)

// Rejected write: generic failure, draft retained, retry succeeds.
form.setOutcome('reject')
saveBtn().props.onClick()
await Promise.resolve(); await Promise.resolve()
refresh()
assert.equal(textarea.props.value, 'changed while offline')
assert.equal(alertText(), '保存失败，配置未写入，请重试。')

form.setOutcome('accept')
saveBtn().props.onClick()
await Promise.resolve(); await Promise.resolve()
refresh()
assert.equal(form.calls.length, 4)
assert.equal(form.calls[3].revision, 2)
assert.equal(form.calls[3].ops[1].value, 'changed while offline')
assert.equal(feedback.props['data-tone'], 'success')
assert.equal(isOff(saveBtn()), true)

// A clean editor follows an external edit without writing back.
form.emit({
  ...form.getSnapshot(),
  value: { enabled: true, prompt: 'Updated in another window' },
  user: { enabled: true, prompt: 'Updated in another window' },
  revision: 4,
})
refresh()
assert.equal(textarea.props.value, 'Updated in another window')
assert.equal(feedbackText(), '')
assert.equal(isOff(saveBtn()), true)

// A dirty editor keeps its draft and raises a conflict on external change.
textarea.props.onChange({ target: { value: 'My local draft' } })
refresh()
assert.equal(isOff(saveBtn()), false)
form.emit({
  ...form.getSnapshot(),
  value: { enabled: true, prompt: 'Newer external value' },
  user: { enabled: true, prompt: 'Newer external value' },
  revision: 5,
})
refresh()
assert.equal(textarea.props.value, 'My local draft')
assert.equal(textarea.props.readOnly, true)
assert.equal(textarea.props['aria-readonly'], 'true')
assert.equal(feedback.props['data-tone'], 'error')
assert.equal(alertText(), '配置已在其他地方更新。你的修改尚未保存，请重新加载最新内容后再编辑。')
assert.equal(textOf(discardBtn()), '重新加载')
assert.equal(isOff(saveBtn()), true)
assert.equal(isOff(discardBtn()), false)

// Switching settings sections unmounts the page: a fresh mount restores the unsaved draft and its conflict.
const second = createHarness()
second.React = makeReact(second)
const secondRegistrations = []
const plugin2 = loaded.factory((name) => {
  if (name === 'react') return second.React
  throw new Error('unexpected require: ' + name)
})
plugin2.apply({
  ...ctx,
  slots: {
    inject(name, callback) { return callback() },
    register(options, Component) {
      secondRegistrations.push({ options, Component })
      return () => {}
    },
  },
})
second.Component = secondRegistrations.find((r) => r.options.name === 'settings.section').Component
second.props = { t: ctx.locale.bind('globalPrompt'), form }
second.render()
const tree2 = second.tree
const textarea2 = find(tree2, (n) => n.type === 'textarea')[0]
assert.equal(textarea2.props.value, 'My local draft')
assert.ok(textOf(tree2).includes('配置已在其他地方更新'))

// Reload adopts the latest snapshot and clears the conflict.
const reloadBtn2 = find(tree2, (n) => n.type === 'button' && n.props?.className?.includes('ghost'))[0]
reloadBtn2.props.onClick()
const tree2b = second.tree
const textarea2b = find(tree2b, (n) => n.type === 'textarea')[0]
assert.equal(textarea2b.props.value, 'Newer external value')
assert.equal(textarea2b.props.readOnly, false)
assert.equal(textOf(byClass(tree2b, 'dsh-gp-feedback')[0]), '')
assert.equal(find(tree2b, (n) => n.type === 'button' && n.props?.className?.includes('primary'))[0].props['aria-disabled'], 'true')

// English locale copy renders on the same page.
localeId = 'en'
second.render()
const treeEn = second.tree
assert.ok(textOf(treeEn).includes('Global prompt'))
assert.ok(textOf(treeEn).includes('Discard'))

// Read-only keeps the textarea focusable and copyable; only mutating controls are off.
form.emit({ ...form.getSnapshot(), writable: false })
const treeRo = second.tree
const textareaRo = find(treeRo, (n) => n.type === 'textarea')[0]
const toggleRo = find(treeRo, (n) => n.props?.role === 'switch')[0]
assert.equal(textareaRo.props.readOnly, true)
assert.equal(textareaRo.props['aria-readonly'], 'true')
assert.equal(textareaRo.props.value, 'Newer external value')
assert.equal(toggleRo.props['aria-disabled'], 'true')
assert.equal(find(treeRo, (n) => n.type === 'button' && n.props?.className?.includes('primary'))[0].props['aria-disabled'], 'true')
assert.ok(textOf(treeRo).includes('The configuration is read-only; changes cannot be saved.'))

// Unavailable and loading states render status text without throwing.
form.emit({ ...form.getSnapshot(), status: 'unavailable', writable: false })
assert.ok(textOf(second.tree).includes('The settings service is unavailable'))
form.emit({ ...form.getSnapshot(), status: 'loading', value: undefined, writable: false })
assert.ok(textOf(second.tree).includes('Loading configuration'))
console.log('Client interaction logic: load, edit, discard, save, throw/reject/retry, external rebase, conflict, remount draft, reload, read-only, unavailable, en/zh OK')
console.log('all client logic checks passed')
