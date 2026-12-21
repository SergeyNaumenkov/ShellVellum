// Shared UI controls and commands sent to Rust.
const byId = (id) => document.getElementById(id)
const post = (message) => window.ipc.postMessage(message)
const logoUrl = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(byId('brand').innerHTML)
document.querySelectorAll('img.logo').forEach((image) => (image.src = logoUrl))
const paths = {
  settings:
    'M10 3h4l.6 2.5 2 .9 2.2-1.2 2 3.6-2 1.7v3l2 1.7-2 3.6-2.2-1.2-2 .9L14 21h-4l-.6-2.5-2-.9-2.2 1.2-2-3.6 2-1.7v-3l-2-1.7 2-3.6 2.2 1.2 2-.9z M15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  general: 'M3 7h5m4 0h9M3 17h10m4 0h4M8 5h4v4H8zM13 15h4v4h-4z',
  appearance: 'M12 3a9 9 0 1 0 9 9 9 9 0 0 0-9-9zm0 0v18',
  editor: 'M8 6l-6 6 6 6m8-12 6 6-6 6M14 4l-4 16',
  terminal: 'M3 4h18v16H3z M6 9l3 3-3 3m6 0h5',
  sidebar: 'M3 4h18v16H3z M9 4v16',
  command: 'M4 6l6 6-6 6m9 0h7',
  open: 'M3 17V5h7l2 3h8v3M3 19l3-8h16l-3 8z',
  save: 'M4 3h12l5 5v13H4z M8 3v7h8V3M8 21v-7h9v7',
  minimize: 'M4 12h16',
  maximize: 'M4 4h16v16H4z',
  restore: 'M4 8h12v12H4zM8 8V4h12v12h-4',
  close: 'M4 4l16 16M20 4L4 20',

  file: 'M5 3h9l5 5v13H5z M14 3v6h5 M9 13h6m-6 4h4',
  play: 'M6 4l13 8-13 8z',
  plus: 'M5 12h14M12 5v14',
  up: 'M6 15l6-6 6 6',
  down: 'M6 9l6 6 6-6',
  copy: 'M9 9h12v12H9z M15 6V3H3v12h3',
  trash: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7m4-7v7',
  edit: 'M4 16L16 4l4 4L8 20H4zM13 7l4 4',
  condition: 'M6 3a3 3 0 1 0 0 6 3 3 0 1 0 0-6M6 9v9m0-4h7a5 5 0 0 0 5-5V4m-4 4 4-4 4 4M3 16l3 4 3-4',
  prompt: 'M3 5h18v14H3z M7 12h5m4-3v6',
  check: 'M4 12l5 5L20 6',
}
function validIdentifier(name) {
  return typeof name === 'string' && /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(name)
}

function icon(name) {
  return '<svg aria-hidden="true" viewBox="0 0 24 24"><path d="' + paths[name] + '"/></svg>'
}
document
  .querySelectorAll('[data-icon]')
  .forEach((el) => el.insertAdjacentHTML('afterbegin', icon(el.dataset.icon)))
const modal = byId('modal')
const modalText = byId('modalText')
function showDialog(title, message, discard = false) {
  if (modal.open) return Promise.resolve(false)
  modalText.hidden = true
  byId('modalTitle').textContent = title
  byId('message').textContent = message
  byId('cancel').hidden = !discard
  byId('ok').textContent = discard ? t('discard') : t('gotIt')
  byId('ok').className = discard ? 'danger' : 'primary'
  const result = openDialog()
  if (discard) byId('cancel').focus()
  return result
}
async function askForText(title, message, confirm, value = '', maxLength = null) {
  if (modal.open) return null
  byId('modalTitle').textContent = title
  byId('message').textContent = message
  byId('cancel').hidden = false
  byId('ok').textContent = confirm
  byId('ok').className = 'primary'
  modalText.hidden = false
  modalText.value = value
  if (maxLength === null) modalText.removeAttribute('maxlength')
  else modalText.maxLength = maxLength
  const result = openDialog()
  modalText.focus()
  const answer = (await result) ? modalText.value : null
  modalText.value = ''
  modalText.hidden = true
  return answer
}
function openDialog() {
  modal.returnValue = 'cancel'
  modal.showModal()
  return new Promise((resolve) => {
    modal.addEventListener('close', () => resolve(modal.returnValue === 'ok'), { once: true })
  })
}
