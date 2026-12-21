// Form definitions are edited in a draft. Only Apply changes the notebook.
const formDialog = byId('formDialog')
const fieldRows = byId('fieldRows')
const fieldTypes = { text: 'formText', number: 'formNumber', select: 'formSelect', checkbox: 'formCheckbox' }

function formNamesExcept(except) {
  return new Set(Array.from(list.querySelectorAll('.form-block'))
    .filter((cell) => cell !== except)
    .map((cell) => cell.formData.name.toLowerCase()))
}

function nextFormName(base = 'deploy') {
  const names = formNamesExcept()
  let name = base
  for (let n = 2; names.has(name.toLowerCase()); n++) {
    name = base.slice(0, 64 - String(n).length) + n
  }
  return name
}

// PowerShell's hashtable keys are case insensitive. Reject collisions on import too.
function validateForm(data, names) {
  if (!validIdentifier(data.name) || names.has(data.name.toLowerCase())) throw Error('formInvalid')
  names.add(data.name.toLowerCase())
  if (!Array.isArray(data.fields) || !data.fields.length) throw Error('formEmpty')
  const keys = new Set()
  for (const field of data.fields) {
    if (!validIdentifier(field?.key) || keys.has(field.key.toLowerCase())) throw Error('formInvalid')
    keys.add(field.key.toLowerCase())
    if (typeof field.label !== 'string' || field.label.length > 80 ||
        typeof field.type !== 'string' || !Object.hasOwn(fieldTypes, field.type)) throw Error('formInvalid')
    const value = field.value
    if (field.type === 'select') {
      const options = field.options
      if (!Array.isArray(options) || !options.includes(value) || new Set(options).size !== options.length ||
          options.some((s) => typeof s !== 'string' || !s.trim() || /[,\r\n]/.test(s))) throw Error('formChoices')
    } else if (field.type === 'number') {
      if (value !== null && !Number.isFinite(value)) throw Error('formInvalid')
    } else if (field.type === 'checkbox') {
      if (typeof value !== 'boolean') throw Error('formInvalid')
    } else if (typeof value !== 'string' || /[\r\n]/.test(value)) throw Error('formInvalid')
  }
}

function appendField(field) {
  const row = byId('fieldTemplate').content.firstElementChild.cloneNode(true)
  row.original = field
  const type = row.querySelector('select')
  for (const [value, key] of Object.entries(fieldTypes)) type.add(new Option(t(key), value))
  type.value = field?.type ?? 'text'
  row.querySelector('.field-key').value = field?.key ?? ''
  row.querySelector('.field-label').value = field?.label ?? ''
  const options = row.querySelector('.field-options')
  options.querySelector('input').value = field?.type === 'select' ? field.options.join(', ') : ''
  type.onchange = () => { options.hidden = type.value !== 'select' }
  type.onchange()
  const remove = row.querySelector('button')
  remove.innerHTML = icon('trash')
  remove.onclick = () => row.remove()
  translate(row)
  fieldRows.append(row)
  return row
}

function readField(row) {
  const key = row.querySelector('.field-key').value.trim()
  const label = row.querySelector('.field-label').value.trim()
  const type = row.querySelector('select').value
  const original = row.original
  const defaults = { text: '', number: null, checkbox: false }
  const value = original?.type === type ? original.value : defaults[type]
  if (type !== 'select') return { key, label, type, value }
  const options = row.querySelector('.field-options input').value.split(',').map((s) => s.trim())
  return { key, label, type, options, value: options.includes(value) ? value : options[0] }
}

function designForm(cell = null, before = null) {
  if (running || pendingInput || formDialog.open) return
  const name = byId('formName')
  name.value = cell?.formData.name ?? nextFormName()
  byId('formError').textContent = ''
  fieldRows.replaceChildren()
  if (cell) cell.formData.fields.forEach(appendField)
  else appendField()
  byId('formDesigner').onsubmit = (event) => {
    event.preventDefault()
    const data = { name: name.value.trim(), fields: Array.from(fieldRows.children, readField) }
    try {
      validateForm(data, formNamesExcept(cell))
    } catch (error) {
      byId('formError').textContent = t(error.message)
      return
    }
    formDialog.close()
    if (cell) {
      renderForm(cell, data)
      scheduleOutline()
      updateDirty()
    } else addFormBlock(data, before, true)
  }
  formDialog.showModal()
  name.select()
}

byId('addForm').onclick = () => designForm()
byId('addField').onclick = () => appendField().querySelector('input').focus()
byId('cancelForm').onclick = () => formDialog.close()
formDialog.onclose = () => {
  fieldRows.replaceChildren()
  byId('formDesigner').onsubmit = null
}

function renderForm(cell, data) {
  cell.formData = data
  const reference = '$forms.' + data.name
  cell.querySelector('.language').textContent = reference
  const body = cell.querySelector('.source')
  body.replaceChildren()
  for (const field of data.fields) {
    const row = document.createElement('label')
    const caption = document.createElement('span')
    caption.textContent = field.label || field.key
    const path = document.createElement('code')
    path.textContent = reference + '.' + field.key
    caption.append(path)
    const control = document.createElement(field.type === 'select' ? 'select' : 'input')
    if (field.type === 'select') {
      for (const value of field.options) control.add(new Option(value, value))
    } else control.type = field.type
    if (field.type === 'number') control.step = 'any'
    if (field.type === 'checkbox') control.checked = field.value
    else control.value = field.value ?? ''
    control.autocomplete = 'off'
    control.oninput = () => {
      if (field.type === 'checkbox') field.value = control.checked
      else if (field.type === 'number') field.value = control.value === '' ? null : control.valueAsNumber
      else field.value = control.value
      updateDirty()
    }
    row.append(caption, control)
    body.append(row)
  }
}

function addFormBlock(data, before = null, focus = false) {
  const cell = byId('cell-template').content.firstElementChild.cloneNode(true)
  cell.className = 'form-block'
  const bar = cell.querySelector('.bar')
  const badge = bar.querySelector('.run')
  badge.className = 'form-settings'
  badge.innerHTML = icon('general')
  badge.dataset.title = badge.dataset.label = 'formSettings'
  badge.onclick = () => designForm(cell)
  setupBlockTools(cell, false)
  blockActions(cell, bar)
  const fold = setupFold(cell)
  cell.translateControls = () => {
    fold.title = t(cell.classList.contains('collapsed') ? 'expand' : 'collapse')
  }
  cell.onmousedown = cell.onfocusin = () => activate(cell)
  renderForm(cell, data)
  translate(cell)
  list.insertBefore(cell, before)
  refresh()
  if (focus) {
    cell.querySelector('.source input, .source select').focus()
    cell.scrollIntoView({ block: 'nearest' })
  }
  return cell
}
