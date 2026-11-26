import { useRef, useState, type ChangeEvent, type ReactNode } from 'react'
import { MAX_SCRIPT_FILE_BYTES, parseScriptJson } from '../../scripts/importScript'
import {
  loadLibrary, parseCharacterLibrary, removeLibrary, saveLibrary, scriptHealth, type CharacterLibrary,
} from '../../scripts/characterLibrary'
import {
  cachedGuide, charactersToLookUp, fetchGuides, fetchOfficialData, hasClocktower, helperRunning, loadGuidesFile, lookUpWithHelper, lookUpWithSite,
  ClocktowerScriptHelp, OFFICIAL_SOURCE_NOTE, siteServiceAvailable, withOfficial,
} from '../../data/clocktower'
import type { Script } from '../../types'
import { applyTheme, savedTheme, THEMES, type Theme } from '../../utils/theme'
import { scripts as builtInScripts } from '../../data/scripts'
import { findScript, MAX_PLAYERS, MIN_PLAYERS, useGameStore } from '../../store/gameStore'
import { isClocktower, isWerewolfStyle } from '../../game/setup'
import type { Progress } from '../../types'
import { applyGuideSetup } from '../../game/guideSetup'

const COUNTS = Array.from({ length: MAX_PLAYERS - MIN_PLAYERS + 1 }, (_, i) => MIN_PLAYERS + i)

const TEXT_SIZES = [
  { label: 'Normal', value: 1 },
  { label: 'Large', value: 1.25 },
  { label: 'Extra large', value: 1.5 },
]


const controlClasses =
  'min-h-12 max-w-full rounded-lg border border-line bg-panel px-3 font-bold text-fg shadow-sm hover:bg-raised'

export function GameSettings() {
  const scriptId = useGameStore((s) => s.scriptId)
  const werewolf = useGameStore((s) => isWerewolfStyle(findScript(s, s.scriptId)))
  const mayorRule = useGameStore((s) => s.mayorRule)
  const setMayorRule = useGameStore((s) => s.setMayorRule)
  const oneVotePerDay = useGameStore((s) => s.oneVotePerDay)
  const setOneVotePerDay = useGameStore((s) => s.setOneVotePerDay)
  const playerCount = useGameStore((s) => s.players.length)
  const hasRoles = useGameStore((s) => s.players.some((p) => p.roleId !== null))
  const setScript = useGameStore((s) => s.setScript)
  const setPlayerCount = useGameStore((s) => s.setPlayerCount)
  const importedScripts = useGameStore((s) => s.importedScripts)
  const importScript = useGameStore((s) => s.importScript)
  const [textScale, setTextScale] = useState(1)
  const [theme, setTheme] = useState<Theme>(() => savedTheme())
  const [importMessage, setImportMessage] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)
  const libraryInput = useRef<HTMLInputElement>(null)
  const guidesInput = useRef<HTMLInputElement>(null)
  // The waiting screen while the wikis are read (null: not waiting), and its Stop button.
  const [waiting, setWaiting] = useState<(Progress & { title: string }) | null>(null)
  const stopped = useRef(false)
  const [library, setLibrary] = useState<CharacterLibrary | null>(() => loadLibrary())
  const removeImportedScript = useGameStore((s) => s.removeImportedScript)

  function handleScriptChange(newId: string) {
    if (hasRoles && !window.confirm('Changing the script clears all assigned roles. Continue?')) {
      return
    }
    setScript(newId)
  }

  function handleCountChange(newCount: number) {
    const removed = useGameStore.getState().players.slice(newCount)
    const losesData = removed.some((p) => p.name.trim() !== '' || p.roleId !== null)
    if (
      losesData &&
      !window.confirm(`This removes the last ${removed.length} seat(s), including their names or roles. Continue?`)
    ) {
      return
    }
    setPlayerCount(newCount)
  }

  function handleTextSize(value: number) {
    setTextScale(value)
    document.documentElement.style.setProperty('--text-scale', String(value))
  }

  async function handleImport(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = '' // so choosing the same file again still triggers a change
    if (!file) return
    if (file.size > MAX_SCRIPT_FILE_BYTES) {
      setImportMessage('That file is too big to be a script.')
      return
    }
    const text = await file.text()
    const { library: lib, note } = await lookUpMissing(text)
    const result = parseScriptJson(text, lib)
    if (!result.ok) {
      setImportMessage(result.error)
      return
    }
    if (hasRoles && !window.confirm('Loading a script clears all assigned roles. Continue?')) {
      setImportMessage('')
      return
    }
    const updating = importedScripts.some((s) => s.name === result.script.name)
    importScript(result.script)
    const guides = hasClocktower && isClocktower(result.script) ? await readWikis(result.script) : ''
    const count = result.script.roles.length
    const warnings = scriptHealth(result.script, lib).filter((i) => i.level === 'warn')
    setImportMessage(
      [
        `${updating ? 'Updated' : 'Saved'} "${result.script.name}" (${count} characters). It stays in the script list, so you won't need to import it again.`,
        ...(note ? [note] : []),
        ...(guides ? [guides] : []),
        ...result.warnings,
        ...(warnings.length > 0 ? [`Things to check: ${warnings.length} (see "Script check" on the script sheet).`] : []),
      ].join(' '),
    )
  }

  /**
   * Characters the script lists without ability text that nothing here can describe are
   * looked up in the official character data (fetched once, then kept in this browser).
   */
  async function lookUpMissing(text: string): Promise<{ library: CharacterLibrary | null; note: string }> {
    const missing = hasClocktower ? charactersToLookUp(text, library) : []
    if (missing.length === 0) return { library, note: '' }
    setImportMessage(`Looking up ${missing.length} character${missing.length === 1 ? '' : 's'} in the official character data…`)
    const official = await fetchOfficialData()
    const parsed = official.ok ? parseCharacterLibrary(official.json) : null
    if (!official.ok || !parsed?.ok) {
      const why = official.ok ? 'The official character data could not be read.' : official.error
      return { library, note: `${why} ${missing.length} character(s) have no ability text yet; import the script again when you're online.` }
    }
    // Kept for next time, unless a character data file of your own is already loaded.
    if (!library && saveLibrary(official.json)) setLibrary(parsed.library)
    const found = missing.filter((id) => parsed.library.characters.has(id)).length
    return {
      library: withOfficial(library, parsed.library),
      note: `Looked up ${found} of ${missing.length} character(s) in the official character data. ${OFFICIAL_SOURCE_NOTE}`,
    }
  }

  /**
   * Each character's How to Run: official characters from the official wiki (fetched here),
   * homebrew ones through the local helper if it's running. A waiting screen shows meanwhile.
   */
  async function readWikis(script: Script): Promise<string> {
    stopped.current = false
    const names = [...script.roles.map((r) => r.name), ...(script.aids ?? []).map((a) => a.name)]
    setWaiting({ title: 'Reading the official wiki', done: 0, total: names.length, current: '' })
    try {
      const guides = await fetchGuides(names, fetch, (done) => setWaiting((w) => w && { ...w, done, current: names[Math.min(done, names.length - 1)] }))
      const found = [...guides.values()].filter(Boolean).length
      const unreached = names.filter((n) => !guides.has(n)).length
      const parts = [`How to Run from the official wiki: ${found} of ${names.length} characters${unreached ? ` (${unreached} couldn't be reached; try again when online)` : ''}.`]
      // Homebrew: characters the official wiki has no page for.
      const homebrew = [...script.roles, ...(script.aids ?? [])].filter((r) => guides.get(r.name) === null && !cachedGuide(r.name)?.firstNight.length && !cachedGuide(r.name)?.setup.length)
      // With the helper running, official characters are read by it too: only Python sorts their
      // How to Run by moment and reads their setup rules and tags (from its saved copy of the wiki).
      const official = (await helperRunning()) ? script.roles.filter((r) => guides.get(r.name) && !cachedGuide(r.name)?.moments) : []
      const toRead = [...homebrew, ...official]
      if (toRead.length > 0 && !stopped.current) parts.push(await readHomebrew(toRead))
      return parts.join(' ')
    } finally {
      setWaiting(null)
    }
  }

  async function readHomebrew(roles: { id: string; name: string; ability?: string; teamId?: string }[]): Promise<string> {
    if (!(await helperRunning())) {
      // No helper on this computer: the site's own lookup service, if this host has one.
      if (await siteServiceAvailable()) {
        setWaiting({ title: 'Reading the homebrew wiki', done: 0, total: roles.length, current: '' })
        const site = await lookUpWithSite(roles, (p) => setWaiting({ title: 'Reading the homebrew wiki', ...p }), () => stopped.current)
        if (!site.ok) return `Homebrew wiki: ${site.error}`
        const loaded = loadGuidesFile(site.json)
        return loaded.ok ? `Homebrew wiki: found ${loaded.count} of ${roles.length} character(s), ${loaded.withSteps} with How to Run steps.` : `Homebrew wiki: ${loaded.error}`
      }
      return `${roles.length} homebrew character(s) (${roles.map((r) => r.name).join(', ')}) have no How to Run here: this site can't read the homebrew wiki. Use the character reader (python3 ml/analysis/character_reader.py) and "Load character guides", or run the helper (npm run sim:server).`
    }
    setWaiting({ title: 'Reading the characters', done: 0, total: roles.length, current: '' })
    const result = await lookUpWithHelper(
      roles.map((r) => ({ id: r.id, name: r.name, ability: r.ability, team: r.teamId })),
      (p) => setWaiting({ title: 'Reading the characters', ...p }),
      () => stopped.current,
    )
    if (!result.ok) return `Character reader: ${result.error}`
    const loaded = loadGuidesFile(result.json)
    return loaded.ok
      ? `Character reader: found ${loaded.count} of ${roles.length} character(s), ${loaded.withSteps} with How to Run steps. ${setupFromGuides()}`.trim()
      : `Character reader: ${loaded.error}`
  }

  /** After guides load: their setup rules go on the current imported script's characters. */
  function setupFromGuides(): string {
    const state = useGameStore.getState()
    const script = findScript(state, state.scriptId)
    if (!state.importedScripts.some((x) => x.id === script.id)) return ''
    const result = applyGuideSetup(script, cachedGuide)
    if (result.script !== script) state.updateImportedScript(result.script)
    return [
      result.applied.length ? `Setup from the guides: ${result.applied.join('; ')}.` : '',
      result.check.length ? `Check by hand: ${result.check.join(' ')}` : '',
    ].filter(Boolean).join(' ')
  }

  async function handleGuidesFile(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (file.size > 5_000_000) {
      setImportMessage('That file is too big to be a guides file.')
      return
    }
    const result = loadGuidesFile(await file.text())
    setImportMessage(result.ok
      ? `Loaded guides for ${result.count} characters (${result.withSteps} with How to Run steps). They show in each night step. ${setupFromGuides()}`.trim()
      : result.error)
  }

  async function handleGuides() {
    const state = useGameStore.getState()
    const script = findScript(state, state.scriptId)
    if (!isClocktower(script)) {
      setImportMessage('Werewolf and Mafia have no How to Run on the wiki.')
      return
    }
    setImportMessage(await readWikis(script))
  }

  async function handleLibrary(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    if (file.size > MAX_SCRIPT_FILE_BYTES) {
      setImportMessage('That file is too big to be character data.')
      return
    }
    const json = await file.text()
    const result = parseCharacterLibrary(json)
    if (!result.ok) {
      setImportMessage(result.error)
      return
    }
    if (!saveLibrary(json)) {
      setImportMessage("The browser wouldn't save the character data (storage full or blocked).")
      return
    }
    setLibrary(result.library)
    setImportMessage(
      `Loaded character data for ${result.count} characters. Scripts you import from now on use it; import a saved script again to update it.`,
    )
  }

  function handleRemoveLibrary() {
    if (!window.confirm('Remove the character data? Saved scripts keep what they already have.')) return
    removeLibrary()
    setLibrary(null)
    setImportMessage('Removed the character data.')
  }

  function handleRemove(id: string, name: string) {
    const inUse = id === scriptId
    const message = inUse
      ? `Remove "${name}" from your saved scripts? It's the script in use, so the current game will be cleared.`
      : `Remove "${name}" from your saved scripts?`
    if (!window.confirm(message)) return
    removeImportedScript(id)
    setImportMessage(`Removed "${name}". Import its file again any time to get it back.`)
  }

  return (
    <div className="flex flex-wrap items-end gap-3">
      {waiting && (
        <div role="dialog" aria-modal="true" aria-labelledby="waiting-title" className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4">
          <div className="w-full max-w-sm space-y-3 rounded-xl border border-line bg-panel p-5 shadow-2xl">
            <p id="waiting-title" className="text-lg font-bold">{waiting.title}…</p>
            <progress value={waiting.done} max={Math.max(1, waiting.total)} className="h-3 w-full accent-accent" />
            <p className="text-sm text-fg-muted" aria-live="polite">
              {waiting.done} of {waiting.total} characters{waiting.current ? `: ${waiting.current}` : ''}
            </p>
            <p className="text-xs text-fg-muted">The wikis are read gently, a page at a time, and kept in this browser for next time.</p>
            <button type="button" onClick={() => { stopped.current = true; setWaiting(null) }} className={controlClasses}>
              Stop waiting
            </button>
          </div>
        </div>
      )}
      <div className="flex min-w-0 max-w-full flex-col gap-1">
        <label htmlFor="script-select" className="text-sm text-fg-muted">Game script</label>
        <select
          id="script-select"
          value={scriptId}
          onChange={(e) => handleScriptChange(e.target.value)}
          className={controlClasses}
        >
          <optgroup label="Built in">
            {builtInScripts.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </optgroup>
          {importedScripts.length > 0 && (
            <optgroup label="Your saved scripts">
              {importedScripts.map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </optgroup>
          )}
        </select>
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="count-select" className="text-sm text-fg-muted">Number of players</label>
        <select
          id="count-select"
          value={playerCount}
          onChange={(e) => handleCountChange(Number(e.target.value))}
          className={controlClasses}
        >
          {COUNTS.map((n) => (
            <option key={n} value={n}>{n}</option>
          ))}
        </select>
      </div>

      <div>
        <input
          ref={fileInput}
          type="file"
          accept=".json,application/json"
          onChange={handleImport}
          className="hidden"
          aria-hidden="true"
          tabIndex={-1}
        />
        <button type="button" onClick={() => fileInput.current?.click()} className={controlClasses}>
          Import script (.json)
        </button>
      </div>

      {importMessage && (
        <p role="status" className="w-full text-sm text-fg-muted">{importMessage}</p>
      )}

      {werewolf && (
        <Fold title="House rules" now={[mayorRule && 'a Mayor', oneVotePerDay && 'one vote a day'].filter(Boolean).join(', ') || 'none'}>
        <label className="flex min-h-10 items-center gap-2 text-sm" title="An optional rule: the village elects a Mayor whose vote counts twice; when they die, they choose who takes over">
          <input type="checkbox" checked={mayorRule} onChange={(e) => setMayorRule(e.target.checked)} className="h-4 w-4" />
          Elect a Mayor (their vote counts twice)
        </label>
        <label className="flex min-h-10 items-center gap-2 text-sm" title="Usual rule (off): each nomination is its own vote, and a player may vote on each. On: once a player has voted on one nomination, they can't vote on another that day.">
          <input type="checkbox" checked={oneVotePerDay} onChange={(e) => setOneVotePerDay(e.target.checked)} className="h-4 w-4" />
          One vote per player per day
        </label>
        </Fold>
      )}
      <Fold title="Your scripts & character data" now={`${importedScripts.length} saved`}>
      <div>
        <input
          ref={libraryInput}
          type="file"
          accept=".json,application/json"
          onChange={handleLibrary}
          className="hidden"
          aria-hidden="true"
          tabIndex={-1}
        />
        <button
          type="button"
          onClick={() => libraryInput.current?.click()}
          className={controlClasses}
          title="A full character list (.json) that fills in abilities, reminders and night order for scripts that only list ids"
        >
          {library ? `Character data: ${library.characters.size} ✓` : 'Load character data'}
        </button>
        {library && (
          <button
            type="button"
            onClick={handleRemoveLibrary}
            aria-label="Remove character data"
            className="ml-1 h-8 w-8 rounded-md text-fg-muted hover:bg-raised hover:text-team-evil"
          >
            ✕
          </button>
        )}
      </div>

      {hasClocktower && (
        <>
          <button
            type="button"
            onClick={handleGuides}
            className={controlClasses}
            title="Fetch each character's How to Run from the official wiki and show it in the night steps"
          >
            How to Run from the wiki
          </button>

          <div>
            <input ref={guidesInput} type="file" accept=".json,application/json" onChange={handleGuidesFile} className="hidden" aria-hidden="true" tabIndex={-1} />
            <button
              type="button"
              onClick={() => guidesInput.current?.click()}
              className={controlClasses}
              title="A guides file from ml/analysis/character_reader.py: How to Run and examples for official and homebrew characters"
            >
              Load character guides
            </button>
          </div>
        </>
      )}
      {importedScripts.length > 0 && (
        <details className="w-full text-sm">
          <summary className="cursor-pointer text-fg-muted">
            Saved scripts ({importedScripts.length}): kept in this browser
          </summary>
          <ul className="mt-2 flex flex-wrap gap-2">
            {importedScripts.map((s) => (
              <li key={s.id} className="flex items-center gap-2 rounded-lg border border-line bg-panel py-1 pl-3 pr-1">
                <span>
                  <strong>{s.name}</strong>{' '}
                  <span className="text-fg-muted">· {s.roles.length} characters</span>
                </span>
                <button
                  type="button"
                  onClick={() => handleRemove(s.id, s.name)}
                  aria-label={`Remove saved script ${s.name}`}
                  className="grid h-8 w-8 place-items-center rounded-md text-fg-muted hover:bg-raised hover:text-team-evil"
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        </details>
      )}
      <details className="w-full text-sm">
        <summary className="cursor-pointer text-fg-muted">Getting started: how to play your own script</summary>
        {hasClocktower ? <ClocktowerScriptHelp /> : <OwnScriptHelp />}
      </details>
      </Fold>
      <Fold title="Display" now="text size, colours">
      <div className="flex flex-col gap-1">
        <label htmlFor="size-select" className="text-sm text-fg-muted">Text size</label>
        <select
          id="size-select"
          value={textScale}
          onChange={(e) => handleTextSize(Number(e.target.value))}
          className={controlClasses}
        >
          {TEXT_SIZES.map((s) => (
            <option key={s.label} value={s.value}>{s.label}</option>
          ))}
        </select>
      </div>

      <div className="flex flex-col gap-1">
        <label htmlFor="theme-select" className="text-sm text-fg-muted">Colours</label>
        <select
          id="theme-select"
          value={theme}
          onChange={(e) => {
            const next = e.target.value as Theme
            setTheme(next)
            applyTheme(next)
          }}
          className={controlClasses}
        >
          {THEMES.map((t) => (
            <option key={t.value} value={t.value}>{t.label}</option>
          ))}
        </select>
      </div>
      </Fold>
    </div>
  )
}

/** Settings used now and then: one line until opened. */
function Fold({ title, now, children }: { title: string; now: string; children: ReactNode }) {
  return (
    <details className="w-full rounded-lg border border-line bg-panel">
      <summary className="cursor-pointer px-3 py-2"><strong>{title}</strong> <span className="text-sm text-fg-muted">· {now}</span></summary>
      <div className="flex flex-wrap items-end gap-4 px-3 pb-3 pt-1">{children}</div>
    </details>
  )
}

/** How to play a script of your own (in the public copy). */
function OwnScriptHelp() {
  return (
    <ol className="mt-2 flex max-w-prose list-decimal flex-col gap-2 pl-5">
      <li>
        <strong>Write a script.</strong> A .json file: a list of characters, each with an id, a name, a team (townsfolk,
        outsider, minion or demon) and its ability. A first entry <code>{'{ "id": "_meta", "name": "My Script" }'}</code> names it.
      </li>
      <li>
        <strong>Import it</strong> with "Import script (.json)". Each character's night steps are read from its ability
        text; a character list ("Load character data") can add reminders and night order.
      </li>
      <li>
        <strong>Check it.</strong> Open the script sheet and read "Script check": it names the characters whose night
        steps were guessed from their ability text.
      </li>
    </ol>
  )
}
