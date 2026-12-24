// Keeps an unsaved draft when the user switches settings sections and comes
// back. A base revision travels with it so external edits are detected
// instead of silently overwritten.
const pendingDrafts = new Map()

window.__ModuleLoader__.load({
  id: 'dsh-global-prompt',
  factory(require) {
    const React = require('react')
    const h = React.createElement

    const NS = 'globalPrompt'
    const ENTRY_ID = 'global-prompt'
    const SECTION_ID = 'global-prompt'

    const zh = {
      sectionLabel: '全局提示词',
      title: '全局提示词',
      toggleLabel: '启用全局提示词',
      toggleDescription: '开启并保存后，这段文字会加入当前配置档案中所有会话（包括子代理）的系统提示词。',
      promptLabel: '提示词内容',
      promptHint: '写给所有会话的长期指令，例如回答语言、沟通风格或固定工作习惯。留空则不添加任何内容。',
      placeholder: '例如：始终使用简体中文回答；回答简洁直接，先给结论。',
      literalHint: '纯文本；双花括号等符号会原样保留，不做变量替换。',
      charCount: '共 {count} 个字符',
      save: '保存',
      saving: '保存中…',
      discard: '放弃更改',
      reload: '重新加载',
      saved: '已保存，将从下一次模型请求开始生效。',
      unsaved: '有未保存的更改',
      conflict: '配置已在其他地方更新。你的修改尚未保存，请重新加载最新内容后再编辑。',
      saveFailed: '保存失败，配置未写入，请重试。',
      saveError: '保存失败：{message}',
      loading: '正在加载配置…',
      unavailable: '设置服务当前不可用，无法编辑全局提示词。',
      readOnly: '当前配置为只读，无法保存更改。',
    }

    const en = {
      sectionLabel: 'Global prompt',
      title: 'Global prompt',
      toggleLabel: 'Enable global prompt',
      toggleDescription: 'When on and saved, this text is added to the system prompt of every session in this profile, including subagents.',
      promptLabel: 'Prompt text',
      promptHint: 'Long-term instructions for every session, such as reply language, communication style, or working habits. Leave empty to add nothing.',
      placeholder: 'e.g. Always answer in English. Be concise and lead with the conclusion.',
      literalHint: 'Plain text; symbols such as double braces are kept literally and are not interpolated.',
      charCount: '{count} characters',
      save: 'Save',
      saving: 'Saving…',
      discard: 'Discard',
      reload: 'Reload',
      saved: 'Saved. It takes effect from the next model request.',
      unsaved: 'Unsaved changes',
      conflict: 'The configuration changed elsewhere. Your edits are not saved; reload the latest content before editing again.',
      saveFailed: 'Save failed. The configuration was not written; try again.',
      saveError: 'Save failed: {message}',
      loading: 'Loading configuration…',
      unavailable: 'The settings service is unavailable; the global prompt cannot be edited.',
      readOnly: 'The configuration is read-only; changes cannot be saved.',
    }

    const CSS = `
.dsh-gp-section{display:flex;flex-direction:column;gap:28px;width:100%;min-width:0;box-sizing:border-box;padding:8px 0;color:var(--dsw-alias-label-primary)}
.dsh-gp-title{margin:0 0 -4px;font-size:18px;line-height:28px;font-weight:500}
.dsh-gp-status{margin:0;padding:8px 0;font-size:13px;line-height:20px;color:var(--dsw-alias-label-secondary)}
.dsh-gp-group{display:flex;flex-direction:column;gap:10px;min-width:0}
.dsh-gp-card{min-width:0;padding:0 16px;border:0.5px solid var(--dsw-alias-settings-card-stroke,var(--dsw-alias-border-l2));border-radius:var(--dsw-radius-xl,16px);background:var(--dsw-alias-settings-card-fill,var(--dsw-alias-bg-layer-1))}
.dsh-gp-readonly{margin:0;padding:12px 0 0;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:1.5}
.dsh-gp-row{display:flex;align-items:center;justify-content:space-between;gap:24px;padding:16px 0;border-bottom:0.5px solid var(--dsw-alias-border-l2)}
.dsh-gp-row-text{min-width:0}
.dsh-gp-row-title{font-size:14px;line-height:20px}
.dsh-gp-row-desc{margin-top:4px;color:var(--dsw-alias-label-secondary);font-size:12px;line-height:18px}
.dsh-gp-switch{box-sizing:border-box;position:relative;flex:none;width:36px;height:20px;padding:2px;border:0;border-radius:999px;background:var(--dsw-alias-border-l3);cursor:pointer}
.dsh-gp-switch[aria-checked="true"]{background:var(--dsw-alias-brand-primary)}
.dsh-gp-switch[aria-disabled="true"]{cursor:default;opacity:.5}
.dsh-gp-switch:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:2px}
.dsh-gp-thumb{display:block;width:16px;height:16px;border-radius:50%;background:var(--dsw-alias-label-primary-foreground);transition:transform .12s}
.dsh-gp-switch[aria-checked="false"] .dsh-gp-thumb{background:var(--dsw-alias-switch-thumb)}
.dsh-gp-switch[aria-checked="true"] .dsh-gp-thumb{transform:translateX(16px)}
.dsh-gp-field{display:flex;flex-direction:column;gap:6px;padding:16px 0;border-bottom:0.5px solid var(--dsw-alias-border-l2)}
.dsh-gp-label{color:var(--dsw-alias-label-primary);font-size:13px;font-weight:500;line-height:1.5}
.dsh-gp-hint{margin:0;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:1.5}
.dsh-gp-textarea{box-sizing:border-box;width:100%;min-height:180px;margin-top:4px;padding:10px 12px;border:0.5px solid var(--dsw-alias-border-l4);border-radius:var(--dsw-radius-md);background:var(--dsw-alias-bg-layer-3);color:var(--dsw-alias-label-primary);font:inherit;font-size:13px;line-height:1.6;resize:vertical;outline:none}
.dsh-gp-textarea::placeholder{color:var(--dsw-alias-label-tertiary)}
.dsh-gp-textarea:focus-visible{border-color:var(--dsw-alias-state-business-primary);outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.dsh-gp-textarea[aria-readonly="true"]{color:var(--dsw-alias-label-secondary);resize:none}
.dsh-gp-meta{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 12px;color:var(--dsw-alias-label-tertiary);font-size:12px;line-height:1.5}
.dsh-gp-footer{display:flex;align-items:center;flex-wrap:wrap;gap:8px;padding:16px 0}
.dsh-gp-feedback{flex:1 1 160px;min-width:0;margin:0;font-size:12px;line-height:1.5;color:var(--dsw-alias-label-tertiary)}
.dsh-gp-feedback[data-tone="error"]{color:var(--dsw-alias-state-error-primary)}
.dsh-gp-feedback[data-tone="success"]{color:var(--dsw-alias-state-success-primary)}
.dsh-gp-btn{box-sizing:border-box;appearance:none;display:inline-flex;align-items:center;justify-content:center;height:32px;padding:0 14px;border:1px solid transparent;border-radius:var(--dsw-radius-md);font:inherit;font-size:13px;line-height:1.5;cursor:pointer;white-space:nowrap}
.dsh-gp-btn:focus-visible{outline:var(--dsw-focus-ring-width,2px) solid var(--dsw-focus-ring-color,var(--dsw-alias-state-business-primary));outline-offset:1px}
.dsh-gp-btn[aria-disabled="true"]{opacity:.4;cursor:default}
.dsh-gp-btn-primary{background:var(--dsw-alias-button-primary-fill);color:var(--dsw-alias-label-primary-foreground)}
.dsh-gp-btn-ghost{background:transparent;color:var(--dsw-alias-label-secondary)}
@media (hover:hover){.dsh-gp-btn-primary:hover:not([aria-disabled="true"]){background:var(--dsw-alias-button-primary-hover)}.dsh-gp-btn-ghost:hover:not([aria-disabled="true"]){background:var(--dsw-alias-interactive-bg-hover);color:var(--dsw-alias-label-primary)}}
@media (prefers-reduced-motion:reduce){.dsh-gp-thumb{transition:none}}
@media (max-width:520px){.dsh-gp-row{align-items:flex-start;gap:16px}.dsh-gp-footer{gap:8px 6px}}
`

    function readSaved(snapshot) {
      return {
        enabled: snapshot.value === undefined ? true : snapshot.value.enabled !== false,
        prompt: snapshot.value !== undefined && typeof snapshot.value.prompt === 'string' ? snapshot.value.prompt : '',
        revision: snapshot.revision,
      }
    }

    function GlobalPromptSection(props) {
      const t = props.t
      const form = props.form
      const subscribe = React.useCallback((listener) => form.subscribe(listener), [form])
      const getSnapshot = React.useCallback(() => form.getSnapshot(), [form])
      const snapshot = React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot)
      const restored = pendingDrafts.get(ENTRY_ID)
      const [draft, setDraft] = React.useState(() => (restored === undefined ? null : restored.draft))
      const [base, setBase] = React.useState(() => (restored === undefined ? null : restored.base))
      const [phase, setPhase] = React.useState('idle')
      const [error, setError] = React.useState('')
      const textareaId = React.useId()
      const hintId = textareaId + '-hint'
      const metaId = textareaId + '-meta'
      const toggleDescId = textareaId + '-toggle'

      const saved = readSaved(snapshot)
      const dirty = draft !== null && base !== null && (draft.enabled !== base.enabled || draft.prompt !== base.prompt)
      const stale = base !== null && (saved.revision !== base.revision || saved.enabled !== base.enabled || saved.prompt !== base.prompt)
      const conflict = stale && dirty

      // First ready snapshot initializes the editor.
      React.useEffect(() => {
        if (snapshot.status === 'ready' && draft === null) {
          const current = readSaved(snapshot)
          setDraft({ enabled: current.enabled, prompt: current.prompt })
          setBase(current)
        }
      }, [snapshot.status, snapshot.revision, draft])

      // Rebase a clean editor onto external changes. A dirty editor keeps its
      // base revision and surfaces a conflict instead of overwriting.
      React.useEffect(() => {
        if (snapshot.status !== 'ready' || draft === null || base === null) return
        const incoming = readSaved(snapshot)
        if (incoming.revision === base.revision && incoming.enabled === base.enabled && incoming.prompt === base.prompt) return
        const localDirty = draft.enabled !== base.enabled || draft.prompt !== base.prompt
        if (localDirty) return
        setBase(incoming)
        setDraft({ enabled: incoming.enabled, prompt: incoming.prompt })
        setPhase((current) => (current === 'saved' || current === 'failed' ? 'idle' : current))
        setError('')
      }, [snapshot.status, snapshot.revision, snapshot.value, draft, base])

      // Remember unsaved edits across section switches; drop them once clean.
      React.useEffect(() => {
        if (draft === null || base === null) return
        const localDirty = draft.enabled !== base.enabled || draft.prompt !== base.prompt
        if (localDirty) pendingDrafts.set(ENTRY_ID, { draft, base })
        else pendingDrafts.delete(ENTRY_ID)
      }, [draft, base])

      // Ask the browser to confirm closing while edits remain unsaved.
      React.useEffect(() => {
        if (!dirty) return undefined
        const warn = (event) => {
          event.preventDefault()
          event.returnValue = ''
        }
        window.addEventListener('beforeunload', warn)
        return () => window.removeEventListener('beforeunload', warn)
      }, [dirty])

      const shell = (content) => h('div', { className: 'dsh-gp-section' },
        h('style', null, CSS),
        h('h2', { className: 'dsh-gp-title' }, t('title')),
        content)

      if (snapshot.status === 'loading' || (snapshot.status === 'ready' && (draft === null || base === null))) {
        return shell(h('p', { className: 'dsh-gp-status', role: 'status' }, t('loading')))
      }
      if (snapshot.status === 'unavailable') {
        return shell(h('p', { className: 'dsh-gp-status', role: 'status' }, t('unavailable')))
      }

      const writable = snapshot.writable === true
      const busy = phase === 'saving'
      const frozen = !writable || busy || conflict
      const controlsDisabled = frozen
      const saveDisabled = controlsDisabled || !dirty
      const discardDisabled = busy || (!dirty && !conflict)

      const editDraft = (patch) => {
        if (controlsDisabled) return
        setDraft((current) => (current === null ? current : { ...current, ...patch }))
        if (phase !== 'idle') setPhase('idle')
        if (error !== '') setError('')
      }

      const reloadLatest = () => {
        if (busy) return
        const current = readSaved(snapshot)
        setBase(current)
        setDraft({ enabled: current.enabled, prompt: current.prompt })
        setPhase('idle')
        setError('')
      }

      const discardDraft = () => {
        if (conflict) {
          reloadLatest()
          return
        }
        if (busy || base === null) return
        setDraft({ enabled: base.enabled, prompt: base.prompt })
        setPhase('idle')
        setError('')
      }

      async function save() {
        if (!draft || !base || !dirty || !writable || busy || conflict) return
        const next = { enabled: draft.enabled, prompt: draft.prompt }
        setPhase('saving')
        setError('')
        try {
          const accepted = await form.mutate([
            { op: 'set', path: ['enabled'], value: next.enabled },
            { op: 'set', path: ['prompt'], value: next.prompt },
          ], base.revision)
          if (accepted) {
            const latest = readSaved(form.getSnapshot())
            setDraft(next)
            setBase(latest)
            setPhase('saved')
          } else {
            setPhase('failed')
          }
        } catch (failure) {
          const message = failure && typeof failure.message === 'string' && failure.message.length > 0
            ? failure.message
            : String(failure || '')
          setError(message)
          setPhase('failed')
        }
      }

      let feedback = ''
      let tone = 'muted'
      if (busy) {
        feedback = t('saving')
      } else if (conflict) {
        tone = 'error'
        feedback = t('conflict')
      } else if (phase === 'failed') {
        tone = 'error'
        feedback = error.length > 0 ? t('saveError', { message: error }) : t('saveFailed')
      } else if (dirty) {
        feedback = t('unsaved')
      } else if (phase === 'saved') {
        tone = 'success'
        feedback = t('saved')
      }

      const errorText = tone === 'error' ? feedback : ''
      const statusText = tone === 'error' ? '' : feedback

      return shell(h('section', { className: 'dsh-gp-group', 'aria-label': t('sectionLabel') },
        h('div', { className: 'dsh-gp-card', 'aria-busy': busy ? 'true' : 'false' },
          !writable ? h('p', { className: 'dsh-gp-readonly', role: 'status' }, t('readOnly')) : null,
          h('div', { className: 'dsh-gp-row' },
            h('div', { className: 'dsh-gp-row-text' },
              h('div', { className: 'dsh-gp-row-title' }, t('toggleLabel')),
              h('div', { className: 'dsh-gp-row-desc', id: toggleDescId }, t('toggleDescription'))),
            h('button', {
              type: 'button',
              role: 'switch',
              className: 'dsh-gp-switch',
              'aria-checked': draft.enabled ? 'true' : 'false',
              'aria-label': t('toggleLabel'),
              'aria-describedby': toggleDescId,
              'aria-disabled': controlsDisabled ? 'true' : undefined,
              onClick: () => { if (!controlsDisabled) editDraft({ enabled: !draft.enabled }) },
            }, h('span', { className: 'dsh-gp-thumb' }))),
          h('div', { className: 'dsh-gp-field' },
            h('label', { className: 'dsh-gp-label', htmlFor: textareaId }, t('promptLabel')),
            h('p', { className: 'dsh-gp-hint', id: hintId }, t('promptHint')),
            h('textarea', {
              id: textareaId,
              className: 'dsh-gp-textarea',
              value: draft.prompt,
              placeholder: t('placeholder'),
              rows: 8,
              spellCheck: false,
              autoComplete: 'off',
              readOnly: frozen,
              'aria-readonly': frozen ? 'true' : undefined,
              'aria-describedby': hintId + ' ' + metaId,
              'aria-keyshortcuts': 'Control+S Meta+S',
              onChange: (event) => editDraft({ prompt: event.target.value }),
              onKeyDown: (event) => {
                if ((event.ctrlKey || event.metaKey) && String(event.key).toLowerCase() === 's') {
                  event.preventDefault()
                  void save()
                }
              },
            }),
            h('div', { className: 'dsh-gp-meta', id: metaId },
              h('span', null, t('literalHint')),
              h('span', null, t('charCount', { count: Array.from(draft.prompt).length })))),
          h('div', { className: 'dsh-gp-footer' },
            h('p', { className: 'dsh-gp-feedback', 'data-tone': tone },
              h('span', { role: 'status', 'aria-live': 'polite' }, statusText),
              h('span', { role: 'alert', 'aria-live': 'assertive' }, errorText)),
            h('button', {
              type: 'button',
              className: 'dsh-gp-btn dsh-gp-btn-ghost',
              'aria-disabled': discardDisabled ? 'true' : undefined,
              onClick: () => { if (!discardDisabled) discardDraft() },
            }, conflict ? t('reload') : t('discard')),
            h('button', {
              type: 'button',
              className: 'dsh-gp-btn dsh-gp-btn-primary',
              'aria-disabled': saveDisabled ? 'true' : undefined,
              onClick: () => { if (!saveDisabled) void save() },
            }, busy ? t('saving') : t('save'))))))
    }

    function GlobalPromptIcon(props) {
      const size = typeof props.size === 'number' ? props.size : 16
      return h('svg', {
        width: size,
        height: size,
        viewBox: '0 0 24 24',
        fill: 'none',
        'aria-hidden': 'true',
        focusable: 'false',
      },
        h('path', {
          d: 'M6.5 3.75h7.25L18.25 8v12.25H6.5Z',
          stroke: 'currentColor',
          strokeWidth: 1.6,
          strokeLinejoin: 'round',
        }),
        h('path', {
          d: 'M13.75 3.75V8h4.5',
          stroke: 'currentColor',
          strokeWidth: 1.6,
          strokeLinejoin: 'round',
        }),
        h('path', {
          d: 'M9.5 12h5.5M9.5 15.5h5.5M9.5 19h3',
          stroke: 'currentColor',
          strokeWidth: 1.6,
          strokeLinecap: 'round',
        }))
    }

    return {
      inject: ['slots', 'locale', 'configForms'],
      apply(ctx) {
        const t = ctx.locale.bind(NS)
        ctx.effect(() => ctx.locale.register(NS, { zh, en }), 'global-prompt: dictionaries')

        const form = ctx.configForms.get(ENTRY_ID)
        ctx.effect(() => ctx.configForms.whileServed([ENTRY_ID], () => {
          const page = ctx.slots.inject('settings.section', () => ctx.slots.register({
            name: 'settings.section',
            id: SECTION_ID,
            order: 35,
            label: () => t('sectionLabel'),
            locale: NS,
            inject: () => ({ form }),
          }, GlobalPromptSection))
          const icon = ctx.slots.inject('settings.section.icon', () => ctx.slots.register({
            name: 'settings.section.icon',
            id: SECTION_ID,
            locale: NS,
          }, GlobalPromptIcon))
          return () => {
            icon()
            page()
          }
        }), 'global-prompt: settings page')
      },
    }
  },
})
