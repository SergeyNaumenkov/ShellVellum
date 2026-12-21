const conditionDialog = byId('conditionDialog')
const conditionMode = byId('conditionMode')
const conditionExpression = byId('conditionExpression')
const conditionLabels = {
  default: 'conditionDefault',
  always: 'conditionAlways',
  success: 'conditionSuccess',
  failure: 'conditionFailure',
  expression: 'conditionExpression',
}

function validCondition(condition) {
  if (!condition || typeof condition.mode !== 'string') return false
  if (condition.mode !== 'expression') return ['always', 'success', 'failure'].includes(condition.mode)
  return typeof condition.expression === 'string' &&
    condition.expression.length <= 2048 && !!condition.expression.trim()
}

function editCondition(cell) {
  conditionMode.replaceChildren()
  for (const [mode, label] of Object.entries(conditionLabels)) {
    conditionMode.add(new Option(t(label), mode))
  }
  conditionMode.value = cell.condition?.mode ?? 'default'
  conditionExpression.value = cell.condition?.expression ?? ''
  conditionMode.onchange = () => {
    conditionExpression.hidden = conditionMode.value !== 'expression'
    conditionExpression.setCustomValidity('')
    byId('conditionHelp').textContent = t(conditionLabels[conditionMode.value] + 'Help')
  }
  conditionMode.onchange()
  conditionExpression.oninput = () => conditionExpression.setCustomValidity('')
  byId('conditionEditor').onsubmit = (event) => {
    event.preventDefault()
    const mode = conditionMode.value
    const condition = mode === 'default' ? undefined : { mode }
    if (mode === 'expression') {
      condition.expression = conditionExpression.value.trim()
      if (!condition.expression) {
        conditionExpression.setCustomValidity(t('conditionInvalid'))
        conditionExpression.reportValidity()
        return
      }
    }
    conditionDialog.close()
    if (cell.condition?.mode === condition?.mode &&
        cell.condition?.expression === condition?.expression) return
    cell.setCondition(condition)
    cell.clearResult()
    updateDirty()
  }
  conditionDialog.showModal()
}

byId('cancelCondition').onclick = () => conditionDialog.close()
conditionDialog.onclose = () => { byId('conditionEditor').onsubmit = null }

function setupCondition(cell, prompt) {
  const button = document.createElement('button')
  button.className = 'condition-button'
  button.innerHTML = icon('condition')
  prompt.after(button)
  // Show executable conditions inline so they are visible during notebook review.
  const summary = document.createElement('button')
  summary.className = 'condition-summary'
  cell.querySelector('.bar').after(summary)
  button.onclick = summary.onclick = () => editCondition(cell)
  cell.renderCondition = () => {
    const condition = cell.condition
    const label = t(conditionLabels[condition?.mode ?? 'default'])
    button.title = t('runCondition') + ' · ' + label
    button.setAttribute('aria-label', button.title)
    button.setAttribute('aria-pressed', String(!!condition))
    summary.hidden = !condition
    summary.textContent = condition?.expression ? label + ' · ' + condition.expression : label
  }
  cell.setCondition = (condition) => {
    cell.condition = condition
    cell.renderCondition()
  }
  cell.renderCondition()
}

// Only outcomes from this run count. A successful cleanup must not resume
// ordinary commands after a failure or erase the overall error status.
function canRun(condition, previous, failed) {
  switch (condition?.mode) {
    case 'always': return true
    case 'success': return previous === 'ok' || previous === 'warning'
    case 'failure': return previous === 'error'
    default: return !failed
  }
}

function markSkipped(cell) {
  cell.clearResult()
  cell.dataset.result = 'skipped'
  cell.querySelector('.time').textContent = t('skipped')
  updateResult(cell)
}
