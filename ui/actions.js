const actionDialog = byId('actionDialog')

function newCommandId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

function validCommandId(id) {
  return typeof id === 'string' && /^[a-f0-9]{32}$/.test(id)
}

function validAction(item) {
  return !!item && typeof item.label === 'string' && !!item.label.trim() &&
    item.label.length <= 80 && validCommandId(item.target) && typeof item.confirm === 'boolean'
}

function commandFor(id) {
  return Array.from(list.querySelectorAll('.code')).find((cell) => cell.commandId === id)
}

async function runAction(item) {
  if (busy || running || pendingInput || modal.open) return
  const target = commandFor(item.target)
  if (!target) return showDialog(item.label, t('actionMissing'))
  if (item.confirm) {
    modalText.hidden = true
    byId('modalTitle').textContent = item.label
    byId('message').textContent = t('actionQuestion') + '\n' + target.editor.getValue().trim().split('\n', 1)[0]
    byId('cancel').hidden = false
    byId('ok').textContent = t('run')
    byId('ok').className = 'primary'
    const answer = openDialog()
    byId('cancel').focus()
    if (!(await answer)) return
  }
  runCells([target], true)
}

function editAction(cell, index = cell.actionItems.length) {
  const item = cell.actionItems[index]
  const label = byId('actionLabel')
  const target = byId('actionTarget')
  const confirm = byId('actionConfirm')
  label.value = item?.label ?? ''
  confirm.checked = item?.confirm ?? false
  target.replaceChildren(new Option(t('actionChoose'), ''))
  Array.from(list.querySelectorAll('.code')).forEach((command, i) => {
    const source = commandLabel(command)
    target.add(new Option((i + 1) + '. ' + source.slice(0, 100), command.commandId))
  })
  target.value = commandFor(item?.target) ? item.target : ''
  target.options[0].textContent = item && !target.value ? t('actionMissing') : t('actionChoose')
  const remove = byId('removeAction')
  remove.hidden = !item
  remove.onclick = () => {
    cell.actionItems.splice(index, 1)
    apply()
  }
  function apply() {
    actionDialog.close()
    renderActionButtons(cell)
    updateDirty()
  }
  label.setCustomValidity('')
  label.oninput = () => label.setCustomValidity('')
  byId('actionEditor').onsubmit = (event) => {
    event.preventDefault()
    const value = { label: label.value.trim(), target: target.value, confirm: confirm.checked }
    if (!value.label) {
      label.setCustomValidity(t('actionLabel'))
      label.reportValidity()
      return
    }
    if (!validAction(value)) return
    cell.actionItems[index] = value
    apply()
  }
  actionDialog.showModal()
}

byId('cancelAction').onclick = () => actionDialog.close()

function renderActionButtons(cell) {
  const body = cell.querySelector('.source')
  body.replaceChildren()
  cell.actionItems.forEach((item, index) => {
    const pair = document.createElement('span')
    pair.className = 'action-pair'
    const run = document.createElement('button')
    run.className = 'action-run'
    run.textContent = item.label
    run.onclick = () => runAction(item)
    const edit = document.createElement('button')
    edit.innerHTML = icon('edit')
    edit.title = t('actionSettings')
    edit.setAttribute('aria-label', edit.title + ' · ' + item.label)
    edit.onclick = () => editAction(cell, index)
    pair.append(run, edit)
    body.append(pair)
  })
  const addButton = document.createElement('button')
  addButton.className = 'action-add'
  addButton.innerHTML = icon('plus')
  addButton.append(t('addAction'))
  addButton.onclick = () => editAction(cell)
  body.append(addButton)
}

function addActionsBlock(buttons = [], before = null, focus = false) {
  const cell = byId('cell-template').content.firstElementChild.cloneNode(true)
  cell.className = 'action-block'
  cell.actionItems = buttons
  const bar = cell.querySelector('.bar')
  bar.querySelector('.run').remove()
  bar.querySelector('.language').dataset.i18n = 'actions'
  setupBlockTools(cell, false)
  blockActions(cell, bar)
  const fold = setupFold(cell)
  cell.translateControls = () => {
    fold.title = t(cell.classList.contains('collapsed') ? 'expand' : 'collapse')
    renderActionButtons(cell)
  }
  cell.onmousedown = cell.onfocusin = () => activate(cell)
  renderActionButtons(cell)
  translate(cell)
  list.insertBefore(cell, before)
  refresh()
  if (focus) {
    cell.querySelector('.action-add').focus()
    cell.scrollIntoView({ block: 'nearest' })
  }
  return cell
}

byId('addActions').onclick = () => addActionsBlock([], null, true)
