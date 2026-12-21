// Window controls, menus, and keyboard shortcuts.
for (const id of ['minimize', 'maximize']) byId(id).onclick = () => post(id)
byId('drag').onmousedown = (e) => {
  if (e.button === 0) post(e.detail === 2 ? 'maximize' : 'drag')
}
byId('toggleToolbar').onclick = () => {
  const bar = document.querySelector('header')
  bar.style.display = bar.style.display ? '' : 'none'
}
byId('help').onclick = () => showDialog(t('shortcuts'), t('keys'))
document
  .querySelectorAll('[data-do]')
  .forEach((btn) => (btn.onclick = () => byId(btn.dataset.do).click()))
function closeMenus(except) {
  document.querySelectorAll('#titlebar details[open]').forEach((menu) => {
    if (menu !== except) menu.open = false
  })
}
document.addEventListener('mousedown', (e) => closeMenus(e.target.closest('details')))
document.addEventListener('click', (e) => {
  if (e.target.closest('.menu')) closeMenus()
})
window.addEventListener('keydown', (e) => {
  if (actionDialog.open || conditionDialog.open || formDialog.open) {
    if (e.key === 'F5' || (e.ctrlKey && ['Comma', 'KeyS', 'KeyN', 'KeyO', 'KeyR'].includes(e.code)))
      e.preventDefault()
    return
  }
  if (e.ctrlKey && e.code === 'Comma') {
    e.preventDefault()
    if (!e.repeat) byId('openSettings').click()
    return
  }
  if (settingsDialog.open) {
    if ((e.ctrlKey && ['KeyS', 'KeyO', 'KeyN', 'KeyR'].includes(e.code)) || e.key === 'F5')
      e.preventDefault()
    return
  }
  if (e.key === 'Escape') closeMenus()
  if (e.key === 'F5' || (e.ctrlKey && e.code === 'KeyR')) e.preventDefault()
  if (!e.ctrlKey || !['KeyS', 'KeyO', 'KeyN'].includes(e.code)) return
  e.preventDefault()
  if (!modal.open && !e.repeat)
    byId(
      e.code === 'KeyN'
        ? 'newProject'
        : e.code === 'KeyO'
          ? 'open'
          : e.shiftKey
            ? 'saveAs'
            : 'save',
    ).click()
})

// Pointer capture keeps movement events flowing outside the window.
// Screen coordinates stay stable as the left or top edge moves.
function attachResizeHandle(side) {
  const edge = document.createElement('div')
  edge.className = side.length === 2 ? 'edge corner' : 'edge'
  edge.dataset.side = side
  edge.onpointerdown = (start) => {
    if (start.button !== 0) return
    start.preventDefault()
    edge.setPointerCapture(start.pointerId)
    post('resize-start\n' + side)
    const scale = window.devicePixelRatio
    function move(event) {
      const dx = Math.round((event.screenX - start.screenX) * scale)
      const dy = Math.round((event.screenY - start.screenY) * scale)
      post('resize\n' + dx + ',' + dy)
    }
    edge.onpointermove = move
    edge.onpointerup = move
    edge.onlostpointercapture = () => {
      edge.onpointermove = edge.onpointerup = null
      post('resize-end')
    }
  }
  document.body.append(edge)
}
for (const side of ['n', 's', 'e', 'w', 'ne', 'nw', 'se', 'sw']) attachResizeHandle(side)
