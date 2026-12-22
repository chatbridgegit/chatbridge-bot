import { stileTesto, stileEtichetta, citazione, titolo, sezione, aperturaBox, chiusuraBox, separatore, rigaMenu } from './stile-chatbridge.js'

export function pluginFont(value = '') {
  return stileTesto(value)
}

export const pluginUi = {
  header(title) {
    return titolo(title)
  },

  section(title) {
    return sezione(title)
  },

  separator() {
    return separatore()
  },

  footer() {
    return citazione('ChatBridge')
  },

  row(icon, label, value = '') {
    const suffix = value === '' || value == null ? '' : ` ${value}`
    if (String(label || '').trim().startsWith('.')) return rigaMenu(icon, label, suffix.trim())
    return `┊ ${icon && icon !== '✦' ? `${icon} ` : ''}${stileEtichetta(label)}${suffix ? ` ${stileTesto(suffix.trim())}` : ''}`
  },

  commandRow(icon, command, description = '') {
    return rigaMenu(icon, command, description)
  },

  rawRow(icon, value) {
    const valore = String(value ?? '').trim()
    if (/^[┊│]/u.test(valore)) return valore
    return `┊ ${icon && icon !== '✦' ? `${icon} ` : ''}${stileTesto(valore)}`
  },

  panel(title, rows = []) {
    return [this.header(title), aperturaBox(), ...rows.filter(Boolean), chiusuraBox()].join('\n')
  },

  sectionBox(title, rows = []) {
    return [this.section(title), aperturaBox(), ...rows.filter(Boolean), chiusuraBox()].join('\n')
  },

  box(title, rows = []) {
    return [this.sectionBox(title, rows), this.footer()].join('\n')
  }
}
