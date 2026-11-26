import { useState } from 'react'
import { buttonClasses, fieldClasses, primaryButtonClasses } from '../components/ui'
import type { PublicState } from '../game/publicState'
import { MAX_NOTE, type Guess, type Lean } from './guesses'

const LEANS: { value: Lean; label: string }[] = [
  { value: 'good', label: 'Good' },
  { value: 'evil', label: 'Evil' },
  { value: 'unsure', label: 'Not sure' },
]

/** Who a player thinks someone is: a character from the script, good or evil, and a note. */
export function GuessSheet({ seat, characters, guess, onSave, onClose }: {
  seat: PublicState['seats'][number]
  characters: PublicState['characters']
  guess: Guess
  onSave: (g: Guess) => void
  onClose: () => void
}) {
  const [draft, setDraft] = useState<Guess>(guess)
  const teams = [...new Set(characters.map((c) => c.team))]
  return (
    <div role="dialog" aria-modal="true" aria-label={`Your guess for ${seat.name}`} className="fixed inset-0 z-40 flex items-end justify-center bg-black/60 sm:items-center" onClick={onClose}>
      <form
        className="w-full max-w-md space-y-3 rounded-t-2xl border border-line bg-panel p-4 shadow-2xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault()
          onSave(draft)
          onClose()
        }}
      >
        <h2 className="text-xl font-bold">Who is {seat.name}?</h2>
        <p className="text-xs text-fg-muted">Only on this device. Nobody else sees your guesses.</p>
        <label className="block">
          <span className="text-sm text-fg-muted">I think they are</span>
          <select value={draft.character ?? ''} onChange={(e) => setDraft({ ...draft, character: e.target.value || undefined })} className={`${fieldClasses} w-full`}>
            <option value="">No idea yet</option>
            {teams.map((team) => (
              <optgroup key={team} label={team}>
                {characters.filter((c) => c.team === team).map((c) => <option key={c.name} value={c.name}>{c.name}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
        <fieldset className="flex gap-2">
          <legend className="mb-1 text-sm text-fg-muted">Good or evil?</legend>
          {LEANS.map((l) => (
            <button key={l.value} type="button" aria-pressed={draft.lean === l.value} onClick={() => setDraft({ ...draft, lean: draft.lean === l.value ? undefined : l.value })}
              className={`${buttonClasses} flex-1 text-sm ${draft.lean === l.value ? (l.value === 'evil' ? 'border-team-evil text-team-evil' : l.value === 'good' ? 'border-team-good text-team-good' : 'border-accent text-accent') : ''}`}>
              {l.label}
            </button>
          ))}
        </fieldset>
        <label className="block">
          <span className="text-sm text-fg-muted">Note</span>
          <input value={draft.note ?? ''} maxLength={MAX_NOTE} onChange={(e) => setDraft({ ...draft, note: e.target.value })} placeholder="e.g. claimed Chef, nervous" className={`${fieldClasses} w-full`} />
        </label>
        <div className="flex gap-2">
          <button type="submit" className={`${primaryButtonClasses} flex-1`}>Save</button>
          <button type="button" onClick={() => { onSave({}); onClose() }} className={`${buttonClasses} text-sm`}>Clear</button>
          <button type="button" onClick={onClose} className={`${buttonClasses} text-sm`}>Cancel</button>
        </div>
      </form>
    </div>
  )
}
