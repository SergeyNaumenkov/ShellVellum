const resultsPanel = byId('results')
const resultItems = byId('resultItems')
const floatingResults = matchMedia('(max-width: 1099px)')
let resultsDesktopOpen = preferences.showResults

function showResults(open) {
  if (open && narrowWindow.matches && !outline.hidden) showOutline(false)
  byId('toggleResults').setAttribute('aria-expanded', String(open))
  if (open === !resultsPanel.hidden) return
  resultsPanel.hidden = !open
  if (open && !byId('variablesPane').hidden) requestVariables()
  if (!floatingResults.matches) resultsDesktopOpen = open
  refreshWorkspace()
}

byId('toggleResults').onclick = () => showResults(resultsPanel.hidden)
floatingResults.onchange = () => showResults(!floatingResults.matches && resultsDesktopOpen)
showResults(!floatingResults.matches && resultsDesktopOpen)

scrollArea.addEventListener('pointerdown', () => {
  if (floatingResults.matches) showResults(false)
})
window.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && floatingResults.matches && !settingsDialog.open && !modal.open)
    showResults(false)
})

// Keep each row attached to its command through reordering. The timer only
// updates the live duration, never the entire panel or its scroll position.
function makeResultRow(cell) {
  const button = document.createElement('button')
  button.className = 'result-row'
  button.onclick = () => jumpToBlock(cell, 0)
  function field(className) {
    const span = document.createElement('span')
    span.className = className
    button.append(span)
    return span
  }
  return {
    button,
    command: field('result-command'),
    status: field('result-status'),
    duration: field('result-duration'),
    output: field('result-preview'),
  }
}

function updateResult(cell) {
  const row = cell.resultRow
  if (!row) return
  const status = cell.dataset.result || (cell.dataset.execution ? 'savedOutput' : 'notRun')
  row.button.dataset.status = status
  row.status.textContent = t(status)
  row.duration.textContent = cell.querySelector('.duration').textContent || '—'
  // Only inspect a short prefix, even when PowerShell produced a large log.
  let prefix = ''
  let chunk = cell.querySelector('.output')?.firstChild
  while (chunk && prefix.length < 180) {
    prefix += chunk.substringData(0, 180 - prefix.length)
    chunk = chunk.nextSibling
  }
  row.output.textContent = prefix.trim()
}

function rebuildResults() {
  const rows = []
  for (const cell of list.querySelectorAll('.code')) {
    cell.resultRow ??= makeResultRow(cell)
    const row = cell.resultRow
    const command = cell.editor.getValue().trim().split('\n', 1)[0] || t('command')
    row.command.textContent = command
    row.button.title = command
    updateResult(cell)
    rows.push(row.button)
  }
  resultItems.replaceChildren(...rows)
  byId('resultsEmpty').hidden = resultItems.hidden || rows.length > 0
}
