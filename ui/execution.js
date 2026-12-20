// Each PowerShell session has one queue. Only the done event advances it.
let lastStatus = 'ready'
function renderExecution() {
  const button = byId('all')
  button.innerHTML = running ? t('stop') : icon('play') + t('runAll')
  button.title = running ? t('stopHint') : ''
  const status = running ? t('runningBlock', { number: running.dataset.execution }) : t(lastStatus)
  byId('status').textContent = 'PowerShell · ' + status
}
let running = null
let queue = []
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
  if (!running || !buffer) return
  const pre = running.querySelector('.output')
  const atEnd = pre.scrollTop + pre.clientHeight >= pre.scrollHeight - 8
  pre.append(document.createTextNode(buffer))
  buffer = ''
  if (preferences.autoScroll && atEnd) pre.scrollTop = pre.scrollHeight
}
function runCells(cells, followLinks = false) {
  if (busy || running || modal.open) return
  queue = cells.filter((el) => el.editor.getValue().trim())
  if (!queue.length) return
  if (followLinks) {
    let next = queue[0].nextElementSibling
    while (next && queue.at(-1).runNext) {
      if (next.classList.contains('code') && next.editor.getValue().trim()) queue.push(next)
      next = next.nextElementSibling
    }
  }
  byId('all').classList.add('running')

  list
    .querySelectorAll('.bar,.source,.preview,.actions,.grip,.insert')
    .forEach((node) => (node.inert = true))
  for (const id of ['code', 'md', 'snippet', 'open', 'newProject']) byId(id).disabled = true
  nextCell()
}
function nextCell() {
  running = queue.shift()
  byId('variablesPane').inert = true
  running.showResult('', counter++, 'running')
  updateResult(running)
  renderExecution()
  refresh()
  startedAt = performance.now()
  renderDuration(running, 0)
  clockTimer = setInterval(() => renderDuration(running, elapsedMs()), 100)
  const snippets = Array.from(list.querySelectorAll('.snippet'), (cell) => ({
    name: cell.snippet.name,
    source: cell.editor.getValue(),
  }))
  post('run\n' + JSON.stringify({ code: running.editor.getValue(), snippets }))
}
function finish(result) {
  if (!running) return
  clearInterval(clockTimer)
  running.durationMs = elapsedMs()
  renderDuration(running, running.durationMs)
  flushOutput()
  const label = running.querySelector('.time')
  lastStatus = result
  const status = t(result)
  running.dataset.result = result
  label.textContent = status
  updateResult(running)
  if (queue.length && (result === 'ok' || result === 'warning')) return nextCell()
  running = null
  byId('variablesPane').inert = false
  if (result === 'stopped' || result === 'closed') resetVariables()
  else requestVariables()
  queue = []
  list
    .querySelectorAll('.bar,.source,.preview,.actions,.grip,.insert')
    .forEach((node) => (node.inert = false))
  for (const id of ['code', 'md', 'snippet', 'open', 'newProject']) byId(id).disabled = false
  byId('all').classList.remove('running')
  renderExecution()

  updateDirty()
}
function stopShell() {
  post('stop')
  finish('stopped')
}
document.querySelector('#all').onclick = () => {
  if (running) return stopShell()
  runCells([...list.querySelectorAll('.code')])
}
