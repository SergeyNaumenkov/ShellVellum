const themes = JSON.parse(byId('themeCatalog').textContent)

// Compare relative luminance to pick the more legible button label.
function foreground(hex) {
  const [r, g, b] = hex.slice(1).match(/../g).map((pair) => {
    const c = parseInt(pair, 16) / 255
    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179 ? '#000' : '#fff'
}

function applyTheme(id, override) {
  const { colors, scheme } = themes[id] || themes[defaults.theme]
  const style = document.documentElement.style
  style.colorScheme = scheme
  for (const [role, color] of Object.entries(colors)) style.setProperty('--' + role, color)
  // The accent presets are pastels. Darken them on light surfaces for readable text.
  const accent = override === 'auto' ? colors.accent : override
  const adjusted = scheme === 'light' && foreground(accent) === '#000'
    ? 'color-mix(in srgb, ' + accent + ' 48%, black)'
    : accent
  style.setProperty('--accent', adjusted)
  style.setProperty('--on-accent', adjusted === accent ? foreground(accent) : '#fff')
  style.setProperty('--theme-accent', colors.accent)
  style.setProperty('--on-theme-accent', foreground(colors.accent))
  style.setProperty('--on-error', foreground(colors.error))
}

function themePicker() {
  const grid = document.createElement('div')
  grid.className = 'theme-grid'
  grid.setAttribute('role', 'group')
  grid.setAttribute('aria-label', t('theme'))
  const entries = Object.entries(themes)
  entries.sort(([a], [b]) => Number(b === defaults.theme) - Number(a === defaults.theme)
    || Number(a.startsWith('user-')) - Number(b.startsWith('user-')))
  for (const [id, { name, colors }] of entries) {
    const card = document.createElement('button')
    card.className = 'theme-card'
    card.dataset.theme = id
    card.title = name
    card.setAttribute('aria-pressed', String(preferences.theme === id))
    const sample = document.createElement('span')
    for (const role of ['canvas', 'raised', 'accent', 'blue', 'green', 'muted'])
      sample.style.setProperty('--' + role, colors[role])
    card.append(sample, name)
    card.onclick = () => {
      preview('theme', id)
      for (const item of grid.children)
        item.setAttribute('aria-pressed', String(item === card))
    }
    grid.append(card)
  }
  return grid
}
