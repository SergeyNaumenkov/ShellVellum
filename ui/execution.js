// Each PowerShell session has one queue. Only the done event advances it.
let lastStatus = 'ready'
function renderExecution() {
  const button = byId('all')
  button.innerHTML = running || pendingInput ? t('stop') : icon('play') + t('runAll')
  button.title = pendingInput ? t('cancel') : running ? t('stopHint') : ''
  const status = checkingCondition ? t('checking') : pendingInput ? t('waitingForInput')
    : running ? t('runningBlock', { number: running.dataset.execution }) : t(lastStatus)
  byId('status').textContent = 'PowerShell · ' + status
}
let running = null
let pendingInput = null
let queue = []
let checkingCondition = false
let previousOutcome = null
let runFailed = false
let buffer = ''
let timer = null
let startedAt = 0
let clockTimer

function renderDuration(cell, ms) {
  const label = cell.querySelector('.duration')
  label.textContent = formatDuration(ms)
  if (cell.resultRow) cell.resultRow.duration.textContent = label.textContent || '—'
}

function formatDuration(ms) {
  if (ms === undefined) return ''
  const seconds = Math.floor(ms / 1000)
  const pad = (n) => String(n).padStart(2, '0')
  return ms < 1000
    ? ms + ' ' + t('milliseconds')
    : seconds < 60
      ? (ms / 1000).toFixed(2) + ' ' + t('seconds')
      : [
          Math.floor(seconds / 3600) || null,
          pad(Math.floor(seconds / 60) % 60),
          pad(seconds % 60),
        ]
          .filter(Boolean)
          .join(':')
}

// Each block owns its elapsed time. Only completed intervals enter the project file.
function elapsedMs() {
  return Math.round(performance.now() - startedAt)
}
function flushOutput() {
  clearTimeout(timer)
  timer = null
  if (!running || checkingCondition || !buffer) return
  const pre = running.querySelector('.output')
  const atEnd = pre.scrollTop + pre.clientHeight >= pre.scrollHeight - 8
  pre.append(document.createTextNode(buffer))
  buffer = ''
  if (preferences.autoScroll && atEnd) pre.scrollTop = pre.scrollHeight
}
function runCells(cells, followLinks = false) {
  if (busy || running || pendingInput || modal.open) return
  queue = cells.filter((el) => el.editor.getValue().trim())
  if (!queue.length) return
  previousOutcome = null
  runFailed = false
  if (followLinks) {
    let next = queue[0].nextElementSibling
    while (next && queue.at(-1).runNext) {
      if (next.classList.contains('code') && next.editor.getValue().trim()) queue.push(next)
      next = next.nextElementSibling
    }
  }
  byId('all').classList.add('running')

  list
    .querySelectorAll('.bar,.source,.preview,.actions,.grip,.fold,.insert,.condition-summary')
    .forEach((node) => (node.inert = true))
  for (const id of ['code', 'md', 'snippet', 'addForm', 'addActions', 'open', 'newProject']) byId(id).disabled = true
  byId('variablesPane').inert = true
  nextCell()
}
function nextCell() {
  running = null
  while (queue.length) {
    const cell = queue.shift()
    if (!canRun(cell.condition, previousOutcome, runFailed)) {
      markSkipped(cell)
      continue
    }
    if (cell.condition?.mode === 'expression') {
      running = cell
      checkingCondition = true
      cell.clearResult()
      cell.querySelector('.time').textContent = t('checking')
      renderExecution()
      sendCommand({ code: '', condition: cell.condition.expression })
      return
    }
    return prepareCell(cell)
  }
  endRun(runFailed ? 'error' : previousOutcome ?? 'skipped')
}

function prepareCell(cell) {
  if (cell.inputPrompt) showBlockInput(cell)
  else startCell(cell)
}

function showBlockInput(cell) {
  const form = byId('block-input-template').content.firstElementChild.cloneNode(true)
  const input = form.querySelector('input')
  form.querySelector('label').textContent = cell.inputPrompt
  translate(form)
  form.onsubmit = (event) => {
    event.preventDefault()
    if (pendingInput !== form) return
    const answer = input.value
    clearBlockInput()
    startCell(cell, answer)
  }
  form.querySelector('.cancel-input').onclick = cancelBlockInput
  form.onkeydown = (event) => {
    if (event.key === 'Escape' && !event.isComposing) {
      event.preventDefault()
      event.stopPropagation()
      cancelBlockInput()
    }
  }
  pendingInput = form
  cell.querySelector('.source').after(form)
  activate(cell)
  renderExecution()
  form.scrollIntoView({ block: 'nearest' })
  input.focus({ preventScroll: true })
}
function clearBlockInput() {
  pendingInput?.remove()
  pendingInput = null
}
function cancelBlockInput() {
  const run = pendingInput?.closest('.code')?.querySelector('.run')
  endRun('inputCanceled')
  run?.focus({ preventScroll: true })
}
function startCell(cell, blockInput) {
  running = cell
  running.showResult('', counter++, 'running')
  updateResult(running)
  renderExecution()
  refresh()
  startedAt = performance.now()
  renderDuration(running, 0)
  clockTimer = setInterval(() => renderDuration(running, elapsedMs()), 100)
  sendCommand({ code: cell.editor.getValue(), blockInput })
}

function sendCommand(request) {
  const snippets = Array.from(list.querySelectorAll('.snippet'), (cell) => ({
    name: cell.snippet.name,
    source: cell.editor.getValue(),
  }))
  const forms = Array.from(list.querySelectorAll('.form-block'), ({ formData }) => ({
    name: formData.name,
    fields: formData.fields.map(({ key, value }) => ({ key, value })),
  }))
  post('run\n' + JSON.stringify({ ...request, snippets, forms }))
}
function finishCondition(result) {
  const cell = running
  running = null
  checkingCondition = false
  clearTimeout(timer)
  timer = null
  const diagnostic = buffer
  buffer = ''
  cell.querySelector('.time').textContent = ''
  if (result === 'ok') return prepareCell(cell)
  if (result === 'skipped') {
    markSkipped(cell)
    return nextCell()
  }
  cell.showResult(diagnostic, counter++, result)
  updateResult(cell)
  refresh()
  advance(result)
}

function finish(result) {
  if (!running) return
  if (checkingCondition) return finishCondition(result)
  clearInterval(clockTimer)
  running.durationMs = elapsedMs()
  renderDuration(running, running.durationMs)
  flushOutput()
  const label = running.querySelector('.time')
  const status = t(result)
  running.dataset.result = result
  label.textContent = status
  updateResult(running)
  advance(result)
}

function advance(result) {
  if (result === 'stopped' || result === 'closed') return endRun(result)
  previousOutcome = result
  if (result === 'error') {
    // Preserve untouched output in legacy notebooks that stop on the first failure.
    if (!queue.some((cell) => cell.condition)) return endRun('error')
    runFailed = true
  }
  nextCell()
}
function endRun(result) {
  clearBlockInput()
  lastStatus = result
  running = null
  byId('variablesPane').inert = false
  if (result === 'stopped' || result === 'closed') resetVariables()
  else requestVariables()
  queue = []
  list
    .querySelectorAll('.bar,.source,.preview,.actions,.grip,.fold,.insert,.condition-summary')
    .forEach((node) => (node.inert = false))
  for (const id of ['code', 'md', 'snippet', 'addForm', 'addActions', 'open', 'newProject']) byId(id).disabled = false
  byId('all').classList.remove('running')
  renderExecution()

  updateDirty()
}
function stopShell() {
  post('stop')
  finish('stopped')
}
document.querySelector('#all').onclick = () => {
  if (pendingInput) return cancelBlockInput()
  if (running) return stopShell()
  runCells([...list.querySelectorAll('.code')])
}
