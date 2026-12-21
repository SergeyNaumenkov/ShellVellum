// Read the source directly from CodeMirror when saving or running a block.
// The editor may render only the visible lines.
function createEditor(cell, markdown, text, execute) {
  const editor = CodeMirror(cell.querySelector('.source'), {
    value: text,
    mode: markdown ? null : 'powershell',
    theme: 'shellvellum',
    ...editorOptions(markdown),
    screenReaderLabel: markdown ? 'Markdown' : t('shellLabel'),
    extraKeys: {
      Tab(cm) {
        if (cm.somethingSelected()) cm.indentSelection('add')
        else cm.execCommand('insertSoftTab')
      },
      'Shift-Tab': 'indentLess',
      'Shift-Enter'() {
        execute()
        const next = cell.nextElementSibling
        if (!next || running) return
        activate(next)
        if (next.matches('.collapsed, .markdown')) {
          next.querySelector('.fold').focus()
        } else if (next.formData || next.actionItems) next.querySelector('.source input, .source select, .source button').focus()
        else next.editor.focus()
      },
    },
  })
  editor.on('focus', () => activate(cell))
  return editor
}

function setupBlockTools(cell, markdown) {
  const insert = (isMarkdown) => add(isMarkdown, '', true, true, cell)
  cell.querySelector('.insert-actions').onclick = () => addActionsBlock([], cell, true)
  cell.querySelector('.insert-form').onclick = () => designForm(null, cell)
  cell.querySelector('.insert-code').onclick = () => insert(false)
  cell.querySelector('.insert-snippet').onclick = () => addSnippet(cell)
  cell.querySelector('.insert-md').onclick = () => insert(true)
  cell.duplicate = () => {
    if (cell.actionItems) {
      addActionsBlock(structuredClone(cell.actionItems), cell.nextElementSibling, true)
      return
    }
    if (cell.formData) {
      const copy = structuredClone(cell.formData)
      copy.name = nextFormName(copy.name)
      addFormBlock(copy, cell.nextElementSibling, true)
      return
    }
    // Keep the output and run chain with the original block.
    const copy = add(
      markdown,
      cell.editor.getValue(),
      false,
      cell.classList.contains('editing'),
      cell.nextElementSibling,
      cell.snippet ? { language: cell.snippet.language, name: nextSnippetName() } : null,
    )
    copy.setCommandName?.(cell.commandName)
    copy.setInputPrompt?.(cell.inputPrompt)
    copy.setCondition?.(cell.condition)
    activate(copy)
    copy.scrollIntoView({ block: 'nearest' })
  }
  cell.querySelector('.grip').onpointerdown = (event) => dragCell(event, cell)
}

// Show only the insertion marker until the pointer is released. Pressing Escape
// or losing pointer capture preserves the original order and edit history.
function dragCell(event, cell) {
  if (event.button !== 0 || running) return
  event.preventDefault()
  const grip = event.currentTarget
  const workspace = byId('workspace')
  const marker = document.createElement('div')
  marker.className = 'drop-marker'
  workspace.append(marker)
  grip.setPointerCapture(event.pointerId)
  cell.classList.add('dragging')
  let y = event.clientY
  let before = cell
  let frame
  function position() {
    const cells = [...list.children].filter((other) => other !== cell)
    before =
      cells.find((other) => {
        const rect = other.getBoundingClientRect()
        return y < rect.top + rect.height / 2
      }) || null
    const anchor = before || cells.at(-1)
    if (!anchor) return
    const rect = anchor.getBoundingClientRect()
    marker.style.left = rect.left + 'px'
    marker.style.width = rect.width + 'px'
    marker.style.top = (before ? rect.top - 13 : rect.bottom + 13) + 'px'
  }
  function scroll() {
    const rect = workspace.getBoundingClientRect()
    const delta = y < rect.top + 36 ? -10 : y > rect.bottom - 36 ? 10 : 0
    if (delta) {
      workspace.scrollTop += delta
      position()
    }
    frame = requestAnimationFrame(scroll)
  }
  function cancel() {
    cancelAnimationFrame(frame)
    document.removeEventListener('keydown', escape)
    marker.remove()
    cell.classList.remove('dragging')
    grip.onpointermove = grip.onpointerup = grip.onlostpointercapture = null
    if (grip.hasPointerCapture(event.pointerId)) grip.releasePointerCapture(event.pointerId)
  }
  function escape(e) {
    if (e.key === 'Escape') cancel()
  }
  document.addEventListener('keydown', escape)
  grip.onpointermove = (e) => {
    y = e.clientY
    position()
  }
  grip.onlostpointercapture = cancel
  grip.onpointerup = () => {
    cancel()
    if (!running && before !== cell && cell.parentNode === list) list.insertBefore(cell, before)
  }
  scroll()
}

function setupOutput(cell) {
  const button = cell.querySelector('.toggle-output')
  cell.setOutputCollapsed = (hidden) => {
    cell.outputCollapsed = hidden
    cell.classList.toggle('output-hidden', hidden)
    button.setAttribute('aria-expanded', String(!hidden))
    button.innerHTML =
      icon(hidden ? 'down' : 'up') + (hidden ? t('expandOutput') : t('collapseOutput'))
  }
  cell.setOutputCollapsed(false)
  button.onclick = () => {
    cell.setOutputCollapsed(!cell.outputCollapsed)
    updateDirty()
  }
}
