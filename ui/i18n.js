// Translate only marked UI elements. Never look up translations for
// block source, file names, or PowerShell output.
const messages = JSON.parse(byId('translations').textContent)
function t(key, params = {}) {
  const entry = messages[key]
  const text = entry?.[document.documentElement.lang] ?? entry?.en ?? key
  return text.replace(/\{(\w+)\}/g, (match, name) => params[name] ?? match)
}

function translate(root) {
  for (const el of root.querySelectorAll('[data-i18n]')) el.textContent = t(el.dataset.i18n)
  for (const el of root.querySelectorAll('[data-title]')) el.title = t(el.dataset.title)
  for (const el of root.querySelectorAll('[data-label]'))
    el.setAttribute('aria-label', t(el.dataset.label))
}

function renderLanguage() {
  translate(document)
  for (const button of document.querySelectorAll('[data-locale]')) {
    button.setAttribute('aria-pressed', button.dataset.locale === document.documentElement.lang)
  }
  list.dataset.empty = t('empty')
  if (!projectName) filename.textContent = t('untitled')
  byId('maximize').title = t(document.body.classList.contains('maximized') ? 'restore' : 'maximize')
  for (const cell of list.children) cell.translateControls()
  renderVariables()
  renderExecution()
  scheduleOutline()
  refresh()
  updateDirty()
}

for (const button of document.querySelectorAll('[data-locale]')) {
  button.onclick = () => {
    preferences.language = button.dataset.locale
    document.documentElement.lang = preferences.language
    renderLanguage()
    post('language\n' + button.dataset.locale)
  }
}
