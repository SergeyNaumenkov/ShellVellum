const list = document.querySelector('#cells')
let counter = 1
function refresh() {
  let n = 0
  for (const el of list.children) {
    if (el.classList.contains('code'))
      el.querySelector('.index').textContent = '[ ' + (el.dataset.execution || ' ') + ' ]'
    n++
  }
  document.querySelector('#count').textContent = t('blocks') + n
}
function activate(el) {
  list.querySelector('.active')?.classList.remove('active')
  el.classList.add('active')
  highlightOutline(el)
}
function setupFold(el, onChange) {
  const fold = document.createElement('button')
  fold.className = 'fold'
  fold.innerHTML = icon('down')
  el.prepend(fold)
  el.setCollapsed = (collapsed) => {
    el.classList.toggle('collapsed', collapsed)
    fold.setAttribute('aria-expanded', String(!collapsed))
    fold.title = collapsed ? t('expand') : t('collapse')
    onChange?.(collapsed)
  }
  el.setCollapsed(false)
  fold.onclick = () => {
    el.setCollapsed(!el.classList.contains('collapsed'))
    updateDirty()
  }
  return fold
}

function commandLabel(cell) {
  return cell.commandName || cell.editor.getValue().trim().split('\n', 1)[0] || t('command')
}

function blockActions(el, bar, edit, editTitle = 'edit') {
  const actions = document.createElement('div')
  actions.className = 'row'
  bar.append(actions)
  function action(name, fn, title = name) {
    const btn = document.createElement('button')
    btn.dataset.title = btn.dataset.label = title
    btn.innerHTML = icon(name)
    btn.onclick = fn
    actions.append(btn)
  }
  if (edit) action('edit', edit, editTitle)
  action('copy', el.duplicate)
  action('up', () => {
    if (el.previousElementSibling) list.insertBefore(el, el.previousElementSibling)
  })
  action('down', () => {
    if (el.nextElementSibling) list.insertBefore(el.nextElementSibling, el)
  })
  action('trash', () => {
    el.remove()
    refresh()
  })
  return actions
}

function add(markdown, text = '', focus = true, editing = false, before = null, snippet = null) {
  const command = !markdown && !snippet
  const el = byId('cell-template').content.firstElementChild.cloneNode(true)
  el.className = snippet ? 'snippet' : markdown ? 'editing' : 'code'
  el.snippet = snippet
  const bar = el.querySelector('.bar'),
    source = el.querySelector('.source'),
    preview = el.querySelector('.preview'),
    run = bar.querySelector('.run')
  list.insertBefore(el, before)
  const editor = createEditor(el, markdown, text, execute)
  el.editor = editor
  setupBlockTools(el, markdown)
  if (command) {
    el.commandId = newCommandId()
    setupOutput(el)
  }
  bar.querySelector('.language').textContent = markdown ? 'Markdown' : 'PowerShell'
  const summary = document.createElement('span')
  summary.className = 'summary'
  if (markdown) el.append(summary)
  else if (command) bar.querySelector('.language').after(summary)
  const fold = setupFold(el, (collapsed) => {
    if (collapsed) {
      const first = editor.getValue().trim().split('\n', 1)[0]
      summary.textContent = markdown
        ? first.replace(/^#{1,6}\s+/, '') || 'Markdown'
        : el.commandName || first || 'PowerShell'
    } else if (preview.hidden) editor.refresh()
  })
  run.innerHTML = icon(markdown ? 'check' : 'play')
  run.dataset.title = markdown ? 'preview' : 'run'
  if (snippet) setupSnippet(el)
  if (command) {
    const chain = document.createElement('button')
    chain.className = 'chain'
    chain.innerHTML = icon('down') + '<span data-i18n="chain"></span>'
    chain.dataset.label = 'chainLabel'
    el.setRunNext = (enabled) => {
      el.runNext = enabled
      chain.setAttribute('aria-pressed', String(enabled))
      chain.title = enabled ? t('unchain') : t('chainHint')
    }
    el.setRunNext(false)
    chain.onclick = () => {
      el.setRunNext(!el.runNext)
      updateDirty()
    }
    bar.querySelector('.duration').after(chain)
    const prompt = document.createElement('button')
    prompt.className = 'prompt'
    prompt.innerHTML = icon('prompt')
    prompt.dataset.label = prompt.dataset.title = 'inputSettings'
    el.setInputPrompt = (text) => {
      el.inputPrompt = text || undefined
      prompt.setAttribute('aria-pressed', String(Boolean(text)))
    }
    el.setInputPrompt()
    prompt.onclick = async () => {
      const text = await askForText(
        t('inputSettings'), t('inputSettingsHint'), t('applyInputSettings'), el.inputPrompt, 200,
      )
      if (text === null) return
      el.setInputPrompt(text.trim())
      updateDirty()
    }
    chain.after(prompt)
    setupCondition(el, prompt)
    const heading = document.createElement('div')
    heading.className = 'command-name'
    heading.hidden = true
    bar.after(heading)
    el.setCommandName = (name) => {
      el.commandName = name?.trim() || undefined
      heading.textContent = el.commandName ?? ''
      heading.hidden = !el.commandName
      if (el.classList.contains('collapsed')) {
        summary.textContent = el.commandName || editor.getValue().trim().split('\n', 1)[0] || 'PowerShell'
      }
    }
  }
  const actions = blockActions(el, bar, markdown ? edit : command ? rename : null,
    command ? 'renameCommand' : 'edit')
  async function rename() {
    const name = await askForText(t('renameCommand'), t('commandNameHint'),
      t('applyInputSettings'), el.commandName, 100)
    if (name === null) return
    el.setCommandName(name)
    scheduleOutline()
    updateDirty()
  }
  function edit() {
    preview.hidden = true
    el.className = 'editing'
    activate(el)
    actions.className = 'row'
    bar.append(actions)
    bar.style.display = ''
    source.style.display = ''
    editor.refresh()
    editor.focus()
  }
  function showResult(value, number, result, durationMs) {
    el.durationMs = durationMs
    renderDuration(el, durationMs)
    const output = el.querySelector('.output') || document.createElement('pre')
    output.className = 'output'
    el.querySelector('.toggle-output').hidden = false
    output.textContent = value
    el.append(output)
    el.dataset.execution = number
    if (result) el.dataset.result = result
    bar.querySelector('.time').textContent = t(result || 'savedOutput')
  }
  el.showResult = showResult
  function execute() {
    if (snippet) return
    if (markdown) {
      preview.replaceChildren()
      for (const line of (editor.getValue() || t('emptyMarkdown')).split('\n')) {
        const match = line.match(/^(#{1,3}) (.*)$/)
        const node = document.createElement(match ? 'h' + match[1].length : 'p')
        node.textContent = match ? match[2] : line
        preview.append(node)
      }
      bar.style.display = source.style.display = 'none'
      el.className = 'markdown'
      actions.className = 'actions'
      el.append(actions)
      preview.hidden = false
    } else if (editor.getValue().trim()) {
      runCells([el], true)
    }
  }
  el.execute = execute
  if (!snippet) run.onclick = execute
  preview.ondblclick = edit
  el.onmousedown = () => activate(el)
  el.clearResult = () => {
    el.querySelector('.output')?.remove()
    el.querySelector('.toggle-output').hidden = true
    el.setOutputCollapsed(false)
    delete el.dataset.execution
    delete el.dataset.result
    el.durationMs = undefined
    renderDuration(el)
    bar.querySelector('.time').textContent = ''
    updateResult(el)
    el.querySelector('.index').textContent = '[   ]'
  }
  editor.on('change', () => {
    scheduleOutline()
    if (command) el.clearResult()
    updateDirty()
  })
  el.translateControls = () => {
    fold.title = t(el.classList.contains('collapsed') ? 'expand' : 'collapse')
    if (markdown) {
      if (!editor.getValue() && !preview.hidden) preview.firstChild.textContent = t('emptyMarkdown')
    } else if (command) {
      if (el.dataset.result !== 'running') renderDuration(el, el.durationMs)
      editor.setOption('screenReaderLabel', t('shellLabel'))
      el.setRunNext(el.runNext)
      el.setOutputCollapsed(el.outputCollapsed)
      el.renderCondition()
      if (el.dataset.execution || el.dataset.result)
        bar.querySelector('.time').textContent = t(el.dataset.result || 'savedOutput')
    }
  }
  translate(el)
  if (focus) {
    editor.focus()
    el.scrollIntoView({ block: 'nearest' })
  } else if (markdown && !editing) execute()
  refresh()
  return el
}
byId('code').onclick = () => add(false)
byId('md').onclick = () => add(true)
