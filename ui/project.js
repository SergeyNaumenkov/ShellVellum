// Project JSON stores source and output. Restoring a project never runs commands.
let projectName = null
const filename = document.querySelector('#filename')

function snapshot() {
  const cells = Array.from(list.children)
  const blocks = cells.map((el) => {
    if (el.actionItems) return { type: 'actions', buttons: el.actionItems, collapsed: el.classList.contains('collapsed') }
    if (el.formData) return { type: 'form', ...el.formData, collapsed: el.classList.contains('collapsed') }
    const source = el.editor.getValue()
    const collapsed = el.classList.contains('collapsed')
    if (el.snippet) return { type: 'snippet', ...el.snippet, source, collapsed }
    if (!el.classList.contains('code')) {
      return { type: 'markdown', source, collapsed, editing: el.classList.contains('editing') }
    }
    return {
      type: 'code',
      id: el.commandId,
      name: el.commandName,
      shell: 'PowerShell',
      source,
      collapsed,
      runNext: el.runNext,
      inputPrompt: el.inputPrompt,
      condition: el.condition,
      outputCollapsed: el.outputCollapsed,
      execution: Number(el.dataset.execution) || null,
      durationMs: el.durationMs,
      result: el.dataset.result === 'running' ? undefined : el.dataset.result,
      output: el.querySelector('.output')?.textContent ?? null,
    }
  })
  return {
    // Older builds must not silently run guarded commands unconditionally.
    version: blocks.some((b) => b.type === 'actions' || b.condition || b.result === 'skipped') ? 2 : 1,
    nextExecution: counter,
    active: cells.findIndex((el) => el.classList.contains('active')),
    blocks,
  }
}
function parseSession(text) {
  const data = JSON.parse(text.replace(/^\uFEFF/, ''))
  if (
    ![1, 2].includes(data?.version) ||
    !Array.isArray(data.blocks) ||
    !Number.isInteger(data.active) ||
    data.active < -1 ||
    data.active >= data.blocks.length ||
    !Number.isSafeInteger(data.nextExecution) ||
    data.nextExecution < 1
  )
    throw Error('session')
  const commandIds = new Set()
  const formNames = new Set()
  const names = new Set()
  for (const b of data.blocks) {
    if (!b) throw Error('block')
    if (b.collapsed !== undefined && typeof b.collapsed !== 'boolean') throw Error('collapsed')
    if (b.type === 'actions') {
      if (!Array.isArray(b.buttons) || !b.buttons.every(validAction)) throw Error('actions')
      continue
    }
    if (b.type === 'form') {
      validateForm(b, formNames)
      continue
    }
    if (typeof b.source !== 'string') throw Error('source')
    if (b.type === 'snippet') {
      if (!validIdentifier(b.name) || names.has(b.name.toLowerCase()) ||
          typeof b.language !== 'string' || !Object.hasOwn(snippetLanguages, b.language)) throw Error('snippet')
      names.add(b.name.toLowerCase())
      continue
    }
    if (b.type === 'markdown' && typeof b.editing === 'boolean') continue
    if (b.type !== 'code' || b.shell !== 'PowerShell') throw Error('type')
    if (b.name !== undefined &&
        (typeof b.name !== 'string' || b.name.length > 100 || !b.name.trim() || /[\r\n]/.test(b.name))) {
      throw Error('command name')
    }
    if (b.id !== undefined) {
      if (!validCommandId(b.id) || commandIds.has(b.id)) throw Error('command id')
      commandIds.add(b.id)
    }
    if (
      b.durationMs !== undefined &&
      (!Number.isSafeInteger(b.durationMs) || b.durationMs < 0 || b.execution === null)
    )
      throw Error('durationMs')
    if (b.outputCollapsed !== undefined && typeof b.outputCollapsed !== 'boolean')
      throw Error('outputCollapsed')
    if (b.runNext !== undefined && typeof b.runNext !== 'boolean') throw Error('runNext')
    if (b.condition !== undefined && !validCondition(b.condition)) throw Error('condition')
    if (b.inputPrompt !== undefined &&
        (typeof b.inputPrompt !== 'string' || b.inputPrompt.length > 200 ||
          !b.inputPrompt.trim() || /[\r\n]/.test(b.inputPrompt))) throw Error('inputPrompt')
    if (b.result === 'skipped' && b.execution === null && b.output === null) continue
    if (b.result !== undefined && !['ok', 'warning', 'error', 'stopped', 'closed'].includes(b.result))
      throw Error('status')
    if (b.execution === null && b.output === null && b.result === undefined) continue
    if (
      !Number.isSafeInteger(b.execution) ||
      b.execution < 1 ||
      b.execution >= data.nextExecution ||
      typeof b.output !== 'string'
    )
      throw Error('result')
  }
  return data
}
function restore(data) {
  list.replaceChildren()
  counter = data.nextExecution
  for (const block of data.blocks) {
    if (block.type === 'actions') {
      addActionsBlock(block.buttons).setCollapsed(!!block.collapsed)
      continue
    }
    if (block.type === 'form') {
      const el = addFormBlock({ name: block.name, fields: block.fields })
      if (block.collapsed) el.setCollapsed(true)
      continue
    }
    const snippet = block.type === 'snippet' ? { name: block.name, language: block.language } : null
    const el = add(block.type === 'markdown', block.source, false, block.editing, null, snippet)
    if (block.collapsed) el.setCollapsed(true)
    if (block.type === 'code') {
      el.commandId = block.id ?? el.commandId
      el.setCommandName(block.name)
      el.setInputPrompt(block.inputPrompt)
      el.setCondition(block.condition)
      if (block.result === 'skipped') markSkipped(el)
    }
    if (block.type === 'code' && block.runNext) el.setRunNext(true)
    if (block.type === 'code' && block.execution !== null)
      el.showResult(block.output, block.execution, block.result, block.durationMs)
    if (block.type === 'code' && block.outputCollapsed && block.execution != null) el.setOutputCollapsed(true)
  }
  if (data.active >= 0) activate(list.children[data.active])
  refresh()
}
// Changing the active block or previewing Markdown leaves the project content unchanged.
function content(session = snapshot()) {
  return JSON.stringify(session, (key, value) =>
    key === 'active' || key === 'editing' ? undefined : value,
  )
}
let baseline = content()
let saving = null
let busy = false
function updateDirty() {
  const changed = content() !== baseline
  byId('dirty').hidden = !changed
  byId('save').title = changed ? t('dirtyHint') : t('saveHint')
  return changed
}
// Watch only the block list because CodeMirror frequently rebuilds its own lines.
new MutationObserver(updateDirty).observe(list, { childList: true })
function allowDiscard() {
  return !updateDirty() || showDialog(t('unsaved'), t('lost', { name: filename.textContent }), true)
}
function showProject(name, data) {
  resetVariables()
  document.body.classList.remove('home')
  document.querySelector('header').style.display = ''
  lastStatus = 'ready'
  renderExecution()
  projectName = name
  filename.textContent = name ?? t('untitled')
  restore(data)
  baseline = content()
  updateDirty()
  byId('workspace').scrollTo(0, 0)
}
byId('newProject').onclick = async () => {
  if (busy || modal.open || !(await allowDiscard())) return
  post('new')
  showProject(null, { blocks: [], active: -1, nextExecution: 1 })
}
function save(action) {
  if (busy || modal.open) return
  if (document.body.classList.contains('home')) return
  const data = snapshot()
  saving = content(data)
  busy = true
  post(action + '\n' + JSON.stringify(data, null, 2))
}
byId('save').onclick = () => save('save')
byId('saveAs').onclick = () => save('saveAs')
byId('open').onclick = () => {
  if (busy || modal.open) return
  busy = true
  post('open')
}
byId('close').onclick = async () => {
  if (modal.open) return modal.close('cancel')
  if (!busy && (await allowDiscard())) post('exit')
}
