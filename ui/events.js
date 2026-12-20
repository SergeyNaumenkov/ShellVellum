// Rust replies asynchronously. PowerShell output must leave file dialog state unchanged.
window.receive = async (event, value) => {
  if (event === 'languageError') return showDialog(t('languageError'), value)
  if (event === 'output') {
    if (running) {
      buffer += value
      if (!timer) timer = setTimeout(flushOutput, 50)
    }
    return
  }
  if (event === 'done') return finish(value)
  if (event === 'close') return byId('close').click()
  if (event === 'maximized') {
    document.body.classList.toggle('maximized', value)
    byId('maximize').innerHTML = icon(value ? 'restore' : 'maximize')
    byId('maximize').title = value ? t('restore') : t('maximize')
    return
  }
  busy = false
  if (event === 'error') showDialog(t('fileError'), value)
  if (event === 'saved') {
    projectName = value
    filename.textContent = value
    baseline = saving
  }
  saving = null
  if (event === 'opened') {
    let data
    try {
      data = parseSession(value[1])
    } catch {
      return showDialog(t('openError'), t('invalid'))
    }
    if (!(await allowDiscard())) return
    showProject(value[0], data)
    post('accept')
  }
  updateDirty()
}

renderLanguage()
