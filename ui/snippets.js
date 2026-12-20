// A source block only stores text. The user can insert an ordinary, editable
// command below it. Passing text via stdin avoids Windows argument quoting.
const snippetLanguages = {
  Python: { mode: 'python', command: (ref) => ref + ' | python -X utf8 -' },
  JavaScript: { mode: 'javascript', command: (ref) => ref + ' | node -' },
  PowerShell: { mode: 'powershell', command: (ref) => '. ([scriptblock]::Create(' + ref + '))' },
  Bash: { mode: 'shell', command: (ref) => ref + ' | bash -s' },
  SQL: { mode: 'text/x-sql', command: (ref) => ref + ' | sqlite3 :memory:' },
}

function validSnippetName(name) {
  return typeof name === 'string' && /^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(name)
}

function snippetNameTaken(name, except) {
  return Array.from(list.querySelectorAll('.snippet')).some(
    (cell) => cell !== except && cell.snippet.name.toLowerCase() === name.toLowerCase(),
  )
}

function nextSnippetName() {
  let index = 1
  let name = 'myScript'
  while (snippetNameTaken(name)) name = 'myScript' + ++index
  return name
}

function addSnippet(before = null) {
  return add(false, '', true, false, before, { name: nextSnippetName(), language: 'Python' })
}

byId('snippet').onclick = () => addSnippet()

function setupSnippet(cell) {
  const { snippet, editor } = cell
  const bar = cell.querySelector('.bar')
  const language = document.createElement('select')
  language.dataset.label = 'snippetLanguage'
  for (const key of Object.keys(snippetLanguages)) language.add(new Option(key, key))
  language.value = snippet.language
  editor.setOption('mode', snippetLanguages[snippet.language].mode)
  language.onchange = () => {
    snippet.language = language.value
    editor.setOption('mode', snippetLanguages[snippet.language].mode)
    updateDirty()
  }

  const prefix = document.createElement('label')
  prefix.className = 'snippet-reference'
  const name = document.createElement('input')
  name.dataset.label = 'snippetName'
  name.spellcheck = false
  name.maxLength = 64
  name.value = snippet.name
  prefix.append('$blocks.', name)
  let previousName = snippet.name
  name.onfocus = () => { previousName = snippet.name }
  function rename() {
    snippet.name = name.value
    editor.setOption('screenReaderLabel', '$blocks.' + snippet.name)
    scheduleOutline()
    updateDirty()
  }
  editor.setOption('screenReaderLabel', '$blocks.' + snippet.name)
  name.oninput = () => {
    const valid = validSnippetName(name.value) && !snippetNameTaken(name.value, cell)
    name.setAttribute('aria-invalid', String(!valid))
    name.title = valid ? '' : t('snippetInvalid')
    if (valid) rename()
  }
  name.onblur = () => {
    if (name.getAttribute('aria-invalid') === 'true') {
      name.value = previousName
      rename()
    }
    name.removeAttribute('aria-invalid')
    name.title = ''
  }
  name.onkeydown = (event) => {
    if (event.key === 'Enter' && name.value === snippet.name) editor.focus()
  }

  const insert = bar.querySelector('.run')
  insert.className = 'snippet-command'
  insert.innerHTML = icon('terminal')
  insert.dataset.title = insert.dataset.label = 'snippetCommand'
  insert.onclick = () => {
    const ref = '$blocks.' + snippet.name
    add(false, snippetLanguages[snippet.language].command(ref), true, false, cell.nextElementSibling)
  }
  bar.querySelector('.language').replaceWith(language, prefix)
}
