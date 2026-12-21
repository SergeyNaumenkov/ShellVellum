const settingsDialog = byId('settingsDialog')
const fields = JSON.parse(byId('settingsSchema').textContent)
const defaults = Object.fromEntries(
  Object.entries(fields).map(([key, spec]) => [key, spec.default]),
)
let preferences = { ...defaults, ...JSON.parse(byId('initialSettings').textContent) }
let originalPreferences
let savingPreferences = false
let settingsPage = 'general'

function editorOptions(markdown) {
  return {
    lineNumbers: preferences.lineNumbers,
    lineWrapping: preferences.wordWrap,
    indentUnit: preferences.tabSize,
    tabSize: preferences.tabSize,
    autoCloseBrackets:
      markdown || !preferences.autoClose ? false : { pairs: '()[]{}\'\'""', explode: '[]{}' },
  }
}

// Reconfigure existing editors in place to preserve undo history and selections.
function applyPreferences(next) {
  const previous = preferences
  preferences = next
  const root = document.documentElement
  applyTheme(next.theme, next.accent)
  root.style.setProperty('--page-width', next.pageWidth + 'px')
  root.style.setProperty('--output-height', next.outputHeight + 'px')
  root.style.setProperty('--editor-font', next.editorFont)
  root.style.setProperty('--editor-size', next.fontSize + 'px')
  root.classList.toggle('compact', next.compact)
  root.classList.toggle('no-duration', !next.showDuration)
  if (root.lang !== next.language) {
    root.lang = next.language
    renderLanguage()
  }
  if (previous.showOutline !== next.showOutline) {
    desktopOpen = next.showOutline
    showOutline(!narrowWindow.matches && desktopOpen)
  }
  if (previous.showResults !== next.showResults) {
    resultsDesktopOpen = next.showResults
    showResults(!floatingResults.matches && resultsDesktopOpen)
  }
  for (const cell of list.children) {
    if (!cell.editor) continue
    const editor = cell.editor
    const options = editorOptions(cell.matches('.markdown, .editing'))
    editor.operation(() => {
      for (const [option, value] of Object.entries(options)) {
        if (option === 'autoCloseBrackets' && previous.autoClose === next.autoClose) continue
        if (editor.getOption(option) !== value) editor.setOption(option, value)
      }
    })
    if (cell.querySelector('.source').offsetWidth) editor.refresh()
  }
}

function preview(key, value) {
  applyPreferences({ ...preferences, [key]: value })
  if (key === 'language') renderSettings()
}

function makeControl(key, field) {
  if (key === 'theme') return themePicker()
  const row = document.createElement('label')
  row.className = 'preference'
  const title = document.createElement('span')
  title.textContent = t(key)
  row.append(title)
  const value = preferences[key]
  if (key === 'accent') {
    const palette = document.createElement('div')
    palette.className = 'palette'
    for (const color of field.options) {
      const swatch = document.createElement('button')
      swatch.style.background = color === 'auto' ? 'var(--theme-accent)' : color
      swatch.title = color === 'auto' ? t('themeAccent') : color
      if (color === 'auto') swatch.textContent = 'A'
      swatch.setAttribute('aria-pressed', String(color === value))
      swatch.onclick = () => {
        preview(key, color)
        for (const item of palette.children)
          item.setAttribute('aria-pressed', String(item === swatch))
      }
      palette.append(swatch)
    }
    const group = document.createElement('div')
    group.className = 'preference'
    group.append(title, palette)
    return group
  }
  const input = document.createElement(field.options ? 'select' : 'input')
  input.name = key
  if (field.options) {
    for (const option of field.options) {
      const unit = ['pageWidth', 'fontSize', 'outputHeight'].includes(key) ? ' px' : ''
      const text = key === 'language' ? (option === 'en' ? 'English' : 'Русский') : option + unit
      input.add(new Option(text, option, false, value === option))
    }
    input.onchange = () => preview(key, field.options[input.selectedIndex])
  } else {
    input.type = 'checkbox'
    input.checked = value
    input.onchange = () => preview(key, input.checked)
  }
  row.append(input)
  return row
}

function renderSettings() {
  for (const button of byId('settingsNav').children) {
    button.setAttribute('aria-pressed', String(button.dataset.page === settingsPage))
    button.querySelector('span').textContent = t(button.dataset.page)
  }
  byId('pageTitle').textContent = t(settingsPage)
  byId('pageInfo').textContent = t(settingsPage + 'Info')
  const controls = Object.entries(fields).filter(([, field]) => field.group === settingsPage)
  byId('settingsFields').replaceChildren(...controls.map(([key, field]) => makeControl(key, field)))
  byId('settingsPage').scrollTop = 0
}

for (const group of new Set(Object.values(fields).map((field) => field.group))) {
  const tab = document.createElement('button')
  tab.dataset.page = group
  tab.innerHTML = icon(group) + '<span></span>'
  tab.onclick = () => {
    settingsPage = group
    renderSettings()
  }
  byId('settingsNav').append(tab)
}

byId('openSettings').onclick = () => {
  if (busy || modal.open || settingsDialog.open) return
  closeMenus()
  originalPreferences = { ...preferences }
  byId('settingsNotice').textContent = ''
  renderSettings()
  settingsDialog.showModal()
}
function cancelPreferences() {
  if (savingPreferences) return
  applyPreferences(originalPreferences)
  settingsDialog.close()
}
settingsDialog.oncancel = (event) => {
  event.preventDefault()
  cancelPreferences()
}
byId('settingsClose').onclick = byId('cancelSettings').onclick = cancelPreferences
byId('resetSettings').onclick = () => {
  applyPreferences({ ...defaults })
  renderSettings()
}
function lockSettings(locked) {
  savingPreferences = locked
  for (const control of settingsDialog.querySelectorAll('button,input,select'))
    control.disabled = locked
}
byId('saveSettings').onclick = () => {
  const changes = Object.entries(preferences).filter(
    ([key, value]) => value !== originalPreferences[key],
  )
  if (!changes.length) return settingsDialog.close()
  lockSettings(true)
  post('settings\n' + JSON.stringify(Object.fromEntries(changes)))
}
function finishSettings(language) {
  lockSettings(false)
  if (language !== preferences.language) applyPreferences({ ...preferences, language })
  settingsDialog.close()
}
function settingsFailure(message) {
  lockSettings(false)
  byId('settingsNotice').textContent = t('settingsError') + ' — ' + message
  byId('settingsNotice').scrollIntoView({ block: 'nearest' })
}
