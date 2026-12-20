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
function flushOutput() {
  clearTimeout(timer)
  timer = null
  if (!running || !buffer) return
  const pre = running.querySelector('.output')
  const atEnd = pre.scrollTop + pre.clientHeight >= pre.scrollHeight - 8
  pre.append(document.createTextNode(buffer))
  buffer = ''
  if (atEnd) pre.scrollTop = pre.scrollHeight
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
  for (const id of ['code', 'md', 'open', 'newProject']) byId(id).disabled = true
  nextCell()
}
function nextCell() {
  running = queue.shift()
  running.showResult('', counter++, 'running')
  renderExecution()
  refresh()
  post('run\n' + running.editor.getValue())
}
function finish(result) {
  if (!running) return
  flushOutput()
  const label = running.querySelector('.time')
  lastStatus = result
  const status = t(result)
  running.dataset.result = result
  label.textContent = status
  if (queue.length && result === 'ok') return nextCell()
  running = null
  queue = []
  list
    .querySelectorAll('.bar,.source,.preview,.actions,.grip,.insert')
    .forEach((node) => (node.inert = false))
  for (const id of ['code', 'md', 'open', 'newProject']) byId(id).disabled = false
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
