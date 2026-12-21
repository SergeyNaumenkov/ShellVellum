// Rust replies asynchronously. PowerShell output must leave file dialog state unchanged.
window.receive = async (event, value) => {
  if (event === 'variables') return receiveVariables(value)
  if (event === 'variableError') return variableFailure()
  if (event === 'sessionLost') {
    resetVariables()
    if (running) finish('closed')
    else if (pendingInput) endRun('closed')
    return
  }
  if (event === 'settingsSaved') return finishSettings(value)
  if (event === 'settingsError') return settingsFailure(value)
  if (event === 'close' && conditionDialog.open) return conditionDialog.close()
  if (event === 'close' && actionDialog.open) return actionDialog.close()
  if (event === 'close' && formDialog.open) return formDialog.close()
  if (event === 'close' && settingsDialog.open) return cancelPreferences()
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

applyPreferences(preferences)
renderLanguage()
