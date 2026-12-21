// Rebuild once per frame after edits or reordering. Output and timer updates
// do not affect the outline, so we only observe direct children of the list.
const outline = byId('outline')
const outlineItems = byId('outlineItems')
const narrowWindow = matchMedia('(max-width: 979px)')
let outlineFrame = null
let desktopOpen = preferences.showOutline

function showOutline(open) {
  if (open && narrowWindow.matches && !byId('results').hidden) showResults(false)
  outline.hidden = !open
  if (open) revealOutlineItem(outlineItems.querySelector('[aria-current]'))
  byId('toggleOutline').setAttribute('aria-expanded', String(open))
  if (!narrowWindow.matches) desktopOpen = open
  refreshWorkspace()
}

function refreshWorkspace() {
  // CodeMirror needs to measure wrapped lines after the workspace changes width.
  requestAnimationFrame(() => {
    for (const cell of list.children) {
      if (cell.editor && cell.querySelector('.source').offsetWidth) cell.editor.refresh()
    }
  })
}
byId('toggleOutline').onclick = () => showOutline(outline.hidden)
narrowWindow.onchange = () => showOutline(!narrowWindow.matches && desktopOpen)
showOutline(!narrowWindow.matches && desktopOpen)
byId('workspace').addEventListener('pointerdown', () => {
  if (narrowWindow.matches && !outline.hidden) showOutline(false)
})
window.addEventListener(
  'keydown',
  (event) => {
    if (actionDialog.open || conditionDialog.open || formDialog.open || settingsDialog.open || modal.open || document.body.classList.contains('home')) return
    if (event.ctrlKey && event.code === 'KeyB') {
      event.preventDefault()
      if (!event.repeat) byId('toggleOutline').click()
    }
    if (event.key === 'Escape' && narrowWindow.matches && !outline.hidden) showOutline(false)
  },
  true,
)

function highlightOutline(cell, line) {
  const entries = cell?.outlineEntries
  const selected = entries?.find((item) => item.line === line) ?? entries?.[0]
  const previous = outlineItems.querySelector('[aria-current]')
  if (previous === selected) return
  previous?.removeAttribute('aria-current')
  selected?.setAttribute('aria-current', 'location')
  revealOutlineItem(selected)
}

function revealOutlineItem(selected) {
  if (selected && !outline.hidden) {
    const bounds = outlineItems.getBoundingClientRect()
    const row = selected.getBoundingClientRect()
    if (row.top < bounds.top) outlineItems.scrollTop += row.top - bounds.top
    else if (row.bottom > bounds.bottom) outlineItems.scrollTop += row.bottom - bounds.bottom
  }
}

function jumpToBlock(cell, line) {
  if (narrowWindow.matches) showOutline(false)
  if (cell.classList.contains('collapsed')) {
    cell.setCollapsed(false)
    updateDirty()
  }
  if (floatingResults.matches) showResults(false)
  activate(cell)
  highlightOutline(cell, line)
  const workspace = byId('workspace')
  let top = cell.getBoundingClientRect().top
  if (cell.classList.contains('markdown')) {
    top = cell.querySelector('.preview').children[line]?.getBoundingClientRect().top ?? top
  } else if (line > 0) {
    top = cell.editor.charCoords({ line, ch: 0 }, 'window').top
  }
  workspace.scrollTop += top - workspace.getBoundingClientRect().top - 32
  // A jump near the end may be clamped. Keep the requested item selected.
  cancelAnimationFrame(scrollFrame)
  scrollFrame = null
  jumpOffset = workspace.scrollTop
}

function outlineItem(cell, text, level, line = 0) {
  const button = document.createElement('button')
  cell.outlineEntries.push(button)
  button.cell = cell
  button.line = line
  button.style.paddingLeft = 10 + 13 * Math.max(0, level - 1) + 'px'
  const label = document.createElement('span')
  label.textContent = text
  button.title = text
  if (cell.actionItems) button.innerHTML = icon('play')
  else if (cell.formData) button.innerHTML = icon('general')
  else if (cell.snippet) button.innerHTML = icon('editor')
  else if (cell.classList.contains('code')) button.innerHTML = icon('command')
  else {
    const prefix = document.createElement('b')
    prefix.textContent = level ? 'H' + level : 'M'
    button.append(prefix)
  }
  button.append(label)
  button.onclick = () => jumpToBlock(cell, line)
  return button
}

function rebuildOutline() {
  outlineFrame = null
  const items = document.createDocumentFragment()
  let depth = 0
  for (const cell of list.children) {
    cell.outlineEntries = []
    if (cell.actionItems) {
      items.append(outlineItem(cell, t('actions'), depth + 1))
      continue
    }
    if (cell.formData) {
      items.append(outlineItem(cell, '$forms.' + cell.formData.name, depth + 1))
      continue
    }
    if (cell.snippet) {
      items.append(outlineItem(cell, cell.snippet.name, depth + 1))
      continue
    }
    const source = cell.editor.getValue()
    const first = source.trim().split('\n', 1)[0]
    if (cell.classList.contains('code')) {
      items.append(outlineItem(cell, commandLabel(cell), depth + 1))
      continue
    }
    let hasHeading = false
    source.split('\n').forEach((line, index) => {
      const match = line.match(/^(#{1,3}) (.+)$/)
      if (!match) return
      hasHeading = true
      depth = match[1].length
      items.append(outlineItem(cell, match[2], depth, index))
    })
    if (!hasHeading) items.append(outlineItem(cell, first || 'Markdown', depth + 1))
  }
  const current = outlineItems.querySelector('[aria-current]')
  outlineItems.replaceChildren(items)
  rebuildResults()
  byId('outlineEmpty').hidden = !!list.children.length
  const cell = current?.cell
  if (cell && list.contains(cell)) highlightOutline(cell, current.line)
  else if (list.querySelector('.active')) highlightOutline(list.querySelector('.active'))
  else followScroll()
}
function scheduleOutline() {
  if (outlineFrame === null) outlineFrame = requestAnimationFrame(rebuildOutline)
}
new MutationObserver(scheduleOutline).observe(list, { childList: true })

// Reading position is independent of editor focus and the saved active block.
const scrollArea = byId('workspace')
let jumpOffset = null
let scrollFrame = null

function followScroll() {
  scrollFrame = null
  const cells = list.children
  if (!cells.length || !scrollArea.clientHeight) return
  const marker = scrollArea.getBoundingClientRect().top + 40
  const atEnd = scrollArea.scrollTop > 0 &&
    scrollArea.scrollTop + scrollArea.clientHeight >= scrollArea.scrollHeight - 1
  // Block tops are ordered, so long notebooks need only a few geometry reads.
  let low = atEnd ? cells.length - 1 : 0
  let high = cells.length
  while (low + 1 < high) {
    const mid = Math.floor((low + high) / 2)
    if (cells[mid].getBoundingClientRect().top <= marker) low = mid
    else high = mid
  }
  const cell = cells[low]
  let line = 0
  if (cell.matches('.markdown:not(.collapsed)')) {
    const lines = cell.querySelector('.preview').children
    for (let i = 0; i < lines.length; i++) {
      if (!lines[i].matches('h1,h2,h3')) continue
      if (!atEnd && lines[i].getBoundingClientRect().top > marker) break
      line = i
    }
  }
  highlightOutline(cell, line)
}

scrollArea.addEventListener('scroll', () => {
  if (scrollArea.scrollTop === jumpOffset) return
  jumpOffset = null
  if (scrollFrame === null) scrollFrame = requestAnimationFrame(followScroll)
})
