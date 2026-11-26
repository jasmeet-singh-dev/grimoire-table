// @vitest-environment happy-dom
import { readFileSync } from 'node:fs'
import { beforeEach, describe, expect, it } from 'vitest'
import { applyTheme, savedTheme, THEME_KEY } from '../../src/utils/theme'

const css = readFileSync('src/styles/index.css', 'utf8')
const names = (block: string) => [...block.matchAll(/(--color-[\w-]+):/g)].map((m) => m[1])
const block = (selector: string) => {
  const start = css.indexOf(selector)
  return css.slice(start, css.indexOf('}', start))
}

describe('colour themes', () => {
  beforeEach(() => localStorage.clear())

  it('is dark unless chosen otherwise, and remembers the choice', () => {
    expect(savedTheme()).toBe('dark')
    applyTheme('light')
    expect(document.documentElement.dataset.theme).toBe('light')
    expect(localStorage.getItem(THEME_KEY)).toBe('light')
    expect(savedTheme()).toBe('light')
    localStorage.setItem(THEME_KEY, 'something else')
    expect(savedTheme()).toBe('dark')
  })

  it('the light theme sets every colour the dark one does', () => {
    const dark = names(block('@theme')).filter((n) => !n.startsWith('--color-white'))
    expect(dark.length).toBeGreaterThan(10)
    for (const selector of [':root[data-theme="light"] {', ':root[data-theme="system"] {']) {
      expect(names(block(selector)).sort()).toEqual(dark.sort())
    }
  })

  it('what players see at night stays dark in every theme', () => {
    const night = names(block('.night-dark {'))
    const dark = names(block('@theme')).filter((n) => n !== '--color-page')
    expect(night.sort()).toEqual(dark.sort())
    for (const file of ['src/components/tokens/TokenReveal.tsx', 'src/components/layout/GrimoireView.tsx', 'src/components/panels/OpeningPanel.tsx']) {
      expect(readFileSync(file, 'utf8')).toContain('night-dark')
    }
  })
})
