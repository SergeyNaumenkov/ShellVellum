// This view belongs to the live shell. Never include it in a project snapshot.
const variablesPane = byId('variablesPane')
const variableSearch = byId('variableSearch')
const variableNotice = byId('variableNotice')
const variableList = byId('variableList')
let sessionVariables = []
let variablePending = false

function selectVariables(show) {
  variablesPane.hidden = !show
  resultItems.hidden = show
  byId('resultsEmpty').hidden = show || resultItems.childElementCount > 0
  byId('resultsTitle').setAttribute('aria-pressed', String(!show))
  byId('variablesTitle').setAttribute('aria-pressed', String(show))
  resultsPanel.setAttribute('aria-labelledby', show ? 'variablesTitle' : 'resultsTitle')
  if (show) requestVariables()
}

byId('variablesTitle').onclick = () => selectVariables(true)
byId('resultsTitle').onclick = () => selectVariables(false)
variableSearch.oninput = renderVariables

function requestVariables(change = null) {
  if (running || variablesPane.hidden || resultsPanel.hidden) return
  if (variablePending) return
  variablePending = true
  variableList.inert = true
  post('variables\n' + JSON.stringify(change))
}

function resetVariables() {
  variablePending = false
  variableList.inert = false
  variableSearch.value = ''
  sessionVariables = []
  variableList.replaceChildren()
  renderVariables()
}

function receiveVariables(raw) {
  if (!variablePending) return
  try {
    const data = JSON.parse(raw)
    if (!Array.isArray(data)) return variableFailure()
    sessionVariables = data
    renderVariables()
    variablePending = false
    variableList.inert = false
  } catch {
    variableFailure()
  }
}

function variableFailure() {
  variablePending = false
  variableList.inert = false
  variableNotice.hidden = false
  variableNotice.textContent = t('variableError')
}

function variableField(className, text) {
  const span = document.createElement('span')
  span.className = className
  span.textContent = text
  return span
}

function editVariable(row, item) {
  const form = document.createElement('form')
  const input = document.createElement(item.type === 'Boolean' ? 'select' : 'input')
  if (item.type === 'Boolean') {
    for (const choice of ['True', 'False']) input.add(new Option(choice, choice))
  }
  input.value = item.value
  input.setAttribute('aria-label', '$' + item.name)
  const save = document.createElement('button')
  save.innerHTML = icon('check')
  save.title = t('save')
  const cancel = document.createElement('button')
  cancel.type = 'button'
  cancel.innerHTML = icon('close')
  cancel.title = t('cancel')
  cancel.onclick = renderVariables
  form.append(input, save, cancel)
  form.onsubmit = (event) => {
    event.preventDefault()
    requestVariables({ name: item.name, type: item.type, value: input.value })
  }
  form.onkeydown = (event) => {
    event.stopPropagation()
    if (event.key === 'Escape') renderVariables()
  }
  row.querySelector('.variable-value').replaceWith(form)
  input.focus()
  input.select?.()
}

function variableRow(item, expanded) {
  const row = document.createElement('div')
  row.className = 'variable-row'
  row.dataset.name = item.name
  const heading = document.createElement('div')
  heading.append(variableField('variable-name', '$' + item.name), variableField('variable-type', item.type))
  row.append(heading)
  const value = variableField('variable-value', item.value === '' ? '""' : item.value)
  if (item.children.length) {
    const details = document.createElement('details')
    details.open = expanded
    const summary = document.createElement('summary')
    summary.textContent = item.value
    details.append(summary)
    for (const child of item.children) {
      details.append(variableField('variable-child', child.name + ' · ' + child.value))
    }
    row.append(details)
  } else {
    row.append(value)
    if (item.editable) {
      const edit = document.createElement('button')
      edit.title = t('editVariable')
      edit.innerHTML = icon('edit')
      edit.onclick = () => {
        renderVariables()
        const target = Array.from(variableList.children).find((el) => el.dataset.name === item.name)
        if (target) editVariable(target, item)
      }
      heading.append(edit)
    }
  }
  return row
}

function renderVariables() {
  variableSearch.placeholder = t('searchVariables')
  const query = variableSearch.value.trim().toLowerCase()
  const expanded = new Set(
    Array.from(variableList.querySelectorAll('details[open]'), (details) => details.parentElement.dataset.name),
  )
  const rows = sessionVariables
    .filter((item) => ('$' + item.name + ' ' + item.type).toLowerCase().includes(query))
    .map((item) => variableRow(item, expanded.has(item.name)))
  variableList.replaceChildren(...rows)
  variableNotice.hidden = rows.length > 0 && sessionVariables.length < 100
  const emptyMessage = sessionVariables.length ? 'noVariablesFound' : 'noVariables'
  variableNotice.textContent = t(rows.length ? 'variableLimit' : emptyMessage)
}
