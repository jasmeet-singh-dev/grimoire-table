import { createElement, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { usedBefore } from '../../game/nightOutcome'
import { scriptTokens } from '../../game/tokens'
import {
  MAX_NAME_LENGTH,
  MAX_NOTE_LENGTH,
  MAX_TOKEN_LABEL,
  MAX_TOKENS_PER_PLAYER,
  useGameStore,
} from '../../store/gameStore'
import type { Player, Role, Script, Token } from '../../types'
import { ALIGNMENT_STYLE } from '../tokens/alignmentStyle'
import { roleIcon } from '../tokens/roleIcons'
import { TokenArt } from '../tokens/TokenArt'
import { TokenReveal } from '../tokens/TokenReveal'
import { buttonClasses, fieldClasses, sectionLabelClasses } from '../ui'

interface SeatPopoverProps {
  player: Player
  seatNumber: number
  script: Script
  anchor: HTMLElement // the seat's token; the panel opens beside it
  onClose: () => void
}

type Placement =
  | { mode: 'side'; side: 'left' | 'right'; left: number; top: number; arrowTop: number }
  | { mode: 'sheet' } // narrow screens: a panel along the bottom edge

const GAP = 14
const MARGIN = 8
const SHEET_BELOW_PX = 640

/** Keeps the panel next to its seat, flipping sides or clamping so it stays on screen. */
function usePlacement(anchor: HTMLElement, panel: React.RefObject<HTMLDivElement | null>) {
  const [placement, setPlacement] = useState<Placement | null>(null)

  useLayoutEffect(() => {
    function update() {
      const el = panel.current
      if (!el) return
      const vw = window.innerWidth
      const vh = window.innerHeight
      if (vw < SHEET_BELOW_PX) {
        setPlacement({ mode: 'sheet' })
        return
      }
      const a = anchor.getBoundingClientRect()
      const w = el.offsetWidth
      const h = el.offsetHeight
      let side: 'left' | 'right' = 'right'
      let left = a.right + GAP
      if (left + w > vw - MARGIN && a.left - GAP - w >= MARGIN) {
        side = 'left'
        left = a.left - GAP - w
      }
      left = Math.max(MARGIN, Math.min(left, vw - w - MARGIN))
      const centre = a.top + a.height / 2
      const top = Math.max(MARGIN, Math.min(centre - 40, vh - h - MARGIN))
      const arrowTop = Math.max(20, Math.min(centre - top, h - 20))
      setPlacement({ mode: 'side', side, left, top, arrowTop })
    }

    update()
    const observer = new ResizeObserver(update)
    if (panel.current) observer.observe(panel.current)
    window.addEventListener('resize', update)
    window.addEventListener('scroll', update, true)
    return () => {
      observer.disconnect()
      window.removeEventListener('resize', update)
      window.removeEventListener('scroll', update, true)
    }
  }, [anchor, panel])

  return placement
}

/** A character's icon, decorative. */
function RoleIcon({ role, className }: { role: Parameters<typeof roleIcon>[0]; className?: string }) {
  return createElement(roleIcon(role), { className, 'aria-hidden': true, strokeWidth: 1.75 })
}

function Section({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <div className={`border-t border-line px-4 py-3 ${className}`}>{children}</div>
}

/** Two buttons where one is pressed, like Alive | Dead. */
function Segmented<T extends string>({
  label,
  options,
  value,
  onChange,
}: {
  label: string
  options: { value: T; label: string }[]
  value: T | null
  onChange: (value: T) => void
}) {
  return (
    <div role="group" aria-label={label} className="grid grid-cols-2 gap-1 rounded-lg bg-sunken p-1">
      {options.map((o) => {
        const pressed = o.value === value
        return (
          <button
            key={o.value}
            type="button"
            aria-pressed={pressed}
            onClick={() => onChange(o.value)}
            className={`min-h-10 rounded-md text-sm ${
              pressed ? 'bg-raised font-bold text-fg shadow-sm ring-1 ring-line' : 'text-fg-muted hover:bg-panel'
            }`}
          >
            {o.label}
          </button>
        )
      })}
    </div>
  )
}

/** The panel that opens beside a seat: character, reminders, note, status and alignment. */
export function SeatPopover({ player, seatNumber, script, anchor, onClose }: SeatPopoverProps) {
  const panel = useRef<HTMLDivElement>(null)
  const placement = usePlacement(anchor, panel)
  const [picking, setPicking] = useState(false)
  const [showAll, setShowAll] = useState(false)
  const [custom, setCustom] = useState('')

  const players = useGameStore((s) => s.players)
  const setPlayerName = useGameStore((s) => s.setPlayerName)
  const setPlayerRole = useGameStore((s) => s.setPlayerRole)
  const setPlayerAlignment = useGameStore((s) => s.setPlayerAlignment)
  const setDead = useGameStore((s) => s.setDead)
  const toggleGhostVote = useGameStore((s) => s.toggleGhostVote)
  const addToken = useGameStore((s) => s.addToken)
  const removeToken = useGameStore((s) => s.removeToken)
  const setPlayerNote = useGameStore((s) => s.setPlayerNote)
  const setShownRole = useGameStore((s) => s.setShownRole)
  const markAbilityUsed = useGameStore((s) => s.markAbilityUsed)
  const setRegistersAs = useGameStore((s) => s.setRegistersAs)
  const [revealing, setRevealing] = useState(false)
  const closeReveal = useCallback(() => setRevealing(false), [])

  // Focus moves into the panel on open and back to the seat on close.
  useEffect(() => {
    panel.current?.focus()
    return () => anchor.focus()
  }, [anchor])

  // Escape or a click outside (but not on the seat itself, which toggles) closes it.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      // While the full-screen reveal is open, Escape closes only that.
      if (e.key === 'Escape' && !document.querySelector('[aria-labelledby="reveal-title"]')) onClose()
    }
    function onPointer(e: PointerEvent) {
      const target = e.target as Node
      // Clicks in the full-screen reveal (rendered elsewhere in the page) don't count as outside.
      const inReveal = target instanceof Element && target.closest('[aria-labelledby="reveal-title"]')
      if (!panel.current?.contains(target) && !anchor.contains(target) && !inReveal) onClose()
    }
    document.addEventListener('keydown', onKey)
    document.addEventListener('pointerdown', onPointer)
    return () => {
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('pointerdown', onPointer)
    }
  }, [anchor, onClose])

  const role = script.roles.find((r) => r.id === player.roleId)
  const team = script.teams.find((t) => t.id === role?.teamId)
  const characterAlignment = team?.alignment ?? null
  const alignment = player.alignment ?? characterAlignment
  const base = `seat-${player.id}`

  // Reminders: those of characters in play, or every one in the script.
  const inPlay = new Set(players.map((p) => p.roleId).filter((id) => id !== null))
  const allGroups = scriptTokens(script)
  const groups = showAll ? allGroups : allGroups.filter((g) => inPlay.has(g.roleId))
  const allCount = allGroups.reduce((n, g) => n + g.labels.length, 0)
  const findToken = (roleId: string | null, label: string): Token | undefined =>
    player.tokens.find((t) => t.roleId === roleId && t.label === label)
  const shown = new Set(groups.flatMap((g) => g.labels.map((l) => `${g.roleId}|${l}`)))
  const otherTokens = player.tokens.filter((t) => !shown.has(`${t.roleId}|${t.label}`))
  const full = player.tokens.length >= MAX_TOKENS_PER_PLAYER

  function toggleReminder(roleId: string, label: string) {
    const existing = findToken(roleId, label)
    if (existing) removeToken(player.id, existing.id)
    else addToken(player.id, label, roleId)
  }

  function chooseAlignment(value: 'good' | 'evil') {
    // Picking the character's own side removes the override.
    setPlayerAlignment(player.id, value === characterAlignment ? null : value)
  }

  const subtitle = role
    ? `${role.name} · ${team?.label ?? ''} · Seat ${seatNumber}`
    : `Character not assigned · Seat ${seatNumber}`

  const positionStyle =
    placement?.mode === 'side'
      ? { left: placement.left, top: placement.top }
      : placement?.mode === 'sheet'
        ? { left: 0, right: 0, bottom: 0 }
        : { left: 0, top: 0, visibility: 'hidden' as const }

  return createPortal(
    <div
      ref={panel}
      role="dialog"
      aria-labelledby={`${base}-title`}
      tabIndex={-1}
      style={positionStyle}
      className={`fixed z-50 flex flex-col border border-line bg-panel text-fg shadow-xl outline-none ${
        placement?.mode === 'sheet'
          ? 'max-h-[85vh] rounded-t-2xl'
          : 'max-h-[calc(100vh-1rem)] w-[24rem] rounded-xl'
      }`}
    >
      {placement?.mode === 'side' && (
        <span
          aria-hidden="true"
          style={{ top: placement.arrowTop }}
          className={`absolute h-3.5 w-3.5 -translate-y-1/2 rotate-45 border-line bg-panel ${
            placement.side === 'right' ? '-left-[8px] border-b border-l' : '-right-[8px] border-r border-t'
          }`}
        />
      )}

      {/* Header */}
      <div className="flex items-center gap-3 px-4 py-3">
        <TokenArt role={role} alignment={alignment} dead={player.dead} showName={false} className="h-12 w-12 shrink-0" />
        <div className="min-w-0 flex-1">
          <label htmlFor={`${base}-name`} className="sr-only">Player name</label>
          <input
            id={`${base}-name`}
            value={player.name}
            maxLength={MAX_NAME_LENGTH}
            onChange={(e) => setPlayerName(player.id, e.target.value)}
            placeholder={`Player ${seatNumber}`}
            className="-mx-1 w-full rounded bg-transparent px-1 text-lg font-bold placeholder:text-fg hover:bg-raised focus:bg-raised"
          />
          <p id={`${base}-title`} className="truncate text-sm text-fg-muted">
            <span className="sr-only">Seat details: </span>
            {subtitle}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="grid h-10 w-10 shrink-0 place-items-center rounded-full text-xl text-fg-muted hover:bg-raised"
        >
          ✕
        </button>
      </div>

      <div className="overflow-y-auto">
        {/* Character and ability */}
        <Section className="space-y-3 bg-sunken/40 text-center">
          {!picking && (
            <p className={`text-sm ${role?.ability ? 'text-fg' : 'text-fg-muted'}`}>
              {role
                ? (role.ability ?? `This script has no ability text for the ${role.name}.`)
                : 'Assign a character to show their ability here.'}
            </p>
          )}

          {picking ? (
            <div className="space-y-3 text-left">
              {script.teams.map((t) => {
                const style = ALIGNMENT_STYLE[t.alignment]
                return (
                  <div key={t.id}>
                    <p className={`${sectionLabelClasses} ${style.text}`}>
                      <span aria-hidden="true">{style.symbol} </span>
                      {t.label}
                    </p>
                    <div className="mt-1 grid grid-cols-2 gap-1">
                      {script.roles
                        .filter((r) => r.teamId === t.id)
                        .map((r) => {
                          const takenBy = players.findIndex((p) => p.id !== player.id && p.roleId === r.id)
                          const current = r.id === player.roleId
                          return (
                            <button
                              key={r.id}
                              type="button"
                              aria-pressed={current}
                              onClick={() => {
                                setPlayerRole(player.id, r.id)
                                setPicking(false)
                              }}
                              className={`flex min-h-10 items-center gap-2 rounded-md border px-2 py-1 text-left text-sm ${
                                current
                                  ? 'border-accent bg-panel font-bold'
                                  : 'border-line bg-panel/60 hover:bg-panel'
                              }`}
                            >
                              <RoleIcon role={r} className={`h-5 w-5 shrink-0 ${style.text}`} />
                              <span className="min-w-0">
                                {r.name}
                                {takenBy >= 0 && (
                                  <span className="block text-xs text-fg-muted">Seat {takenBy + 1}</span>
                                )}
                              </span>
                            </button>
                          )
                        })}
                    </div>
                  </div>
                )
              })}
              <div className="flex gap-2">
                {role && (
                  <button
                    type="button"
                    onClick={() => {
                      setPlayerRole(player.id, null)
                      setPicking(false)
                    }}
                    className={`${buttonClasses} flex-1`}
                  >
                    Remove character
                  </button>
                )}
                <button type="button" onClick={() => setPicking(false)} className={`${buttonClasses} flex-1`}>
                  Cancel
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2">
              <div className="flex gap-2">
                <button type="button" onClick={() => setPicking(true)} className={`${buttonClasses} flex-1`}>
                  {role ? 'Change Character' : '+ Choose Character'}
                </button>
                {role && (
                  <button type="button" onClick={() => setRevealing(true)} className={buttonClasses}>
                    Show to player
                  </button>
                )}
              </div>
              {role?.oncePerGame && (
                <button
                  type="button"
                  aria-pressed={player.tokens.some((t) => t.label === 'Ability used')}
                  onClick={() => markAbilityUsed(player.id, !player.tokens.some((t) => t.label === 'Ability used'))}
                  className={`${buttonClasses} w-full text-sm`}
                >
                  {player.tokens.some((t) => t.label === 'Ability used')
                    ? '✓ Ability used (tap to undo)'
                    : 'Mark ability used (once per game)'}
                </button>
              )}
              {role && <AbilityStatus role={role} playerId={player.id} />}
              {role?.registers && (
                <label className="block space-y-1 text-left text-sm">
                  <span className="font-bold">⚖ Registers as</span>
                  <select
                    value={player.registersAs ?? ''}
                    onChange={(e) => setRegistersAs(player.id, (e.target.value || null) as 'good' | 'minion' | 'demon' | null)}
                    className={`${fieldClasses} min-h-10 w-full`}
                  >
                    <option value="">Their real side ({role.registers === 'evil' ? 'good' : 'evil'})</option>
                    {role.registers === 'evil' ? (
                      <>
                        <option value="minion">Evil, as a Minion</option>
                        <option value="demon">Evil, as the Demon</option>
                      </>
                    ) : (
                      <option value="good">Good, as a Townsfolk or Outsider</option>
                    )}
                  </select>
                  <span className="text-xs text-fg-muted">The true answers in the night script follow this.</span>
                </label>
              )}
              {role?.seesAs && (
                <div className="space-y-1 rounded-lg border border-accent/60 p-2 text-left">
                  <label htmlFor={`${base}-shown`} className="text-sm font-bold text-accent">
                    🍺 Thinks they are…
                  </label>
                  <select
                    id={`${base}-shown`}
                    value={player.shownRoleId ?? ''}
                    onChange={(e) => setShownRole(player.id, e.target.value || null)}
                    className={`${fieldClasses} min-h-10 w-full text-sm`}
                  >
                    <option value="">Choose the token they drew…</option>
                    {script.roles
                      .filter((r) => r.teamId === role.seesAs)
                      .map((r) => {
                        const inPlay = players.some((p) => p.roleId === r.id)
                        return (
                          <option key={r.id} value={r.id} disabled={inPlay}>
                            {r.name}{inPlay ? ' (in play)' : ''}
                          </option>
                        )
                      })}
                  </select>
                  <p className="text-xs text-fg-muted">
                    They wake as this character at night and get it when you press "Show to player". Their
                    information can be wrong.
                  </p>
                </div>
              )}
            </div>
          )}
        </Section>

        {/* Reminders */}
        <Section className="space-y-3">
          <div className="flex items-center justify-between">
            <h3 className={sectionLabelClasses}>{showAll ? 'All script reminders' : 'In-play reminders'}</h3>
            <span className={sectionLabelClasses} aria-label={`${player.tokens.length} on this player`}>
              {player.tokens.length}
            </span>
          </div>

          {groups.length === 0 && otherTokens.length === 0 ? (
            <p className="py-2 text-center text-sm text-fg-muted">
              {showAll ? 'This script has no reminders.' : 'Assign characters to put their reminders here.'}
            </p>
          ) : (
            <ul className="flex flex-wrap gap-1.5">
              {otherTokens.map((t) => {
                const from = script.roles.find((r) => r.id === t.roleId)?.name
                return (
                  <li key={t.id}>
                    <button
                      type="button"
                      aria-pressed="true"
                      onClick={() => removeToken(player.id, t.id)}
                      className="rounded-full border border-accent bg-accent px-2.5 py-1 text-xs font-bold text-panel"
                    >
                      {t.label}
                      {from && <span className="font-normal opacity-80"> · {from}</span>}
                      <span aria-hidden="true"> ✕</span>
                    </button>
                  </li>
                )
              })}
              {groups.flatMap((g) =>
                g.labels.map((label) => {
                  const on = findToken(g.roleId, label) !== undefined
                  return (
                    <li key={`${g.roleId}|${label}`}>
                      <button
                        type="button"
                        aria-pressed={on}
                        disabled={!on && full}
                        onClick={() => toggleReminder(g.roleId, label)}
                        className={`rounded-full border px-2.5 py-1 text-xs font-bold disabled:opacity-50 ${
                          on
                            ? 'border-accent bg-accent text-panel'
                            : 'border-line bg-raised text-fg hover:bg-token'
                        }`}
                      >
                        {label}
                        <span className={`font-normal ${on ? 'opacity-80' : 'text-fg-muted'}`}> · {g.roleName}</span>
                        {on && <span aria-hidden="true"> ✕</span>}
                      </button>
                    </li>
                  )
                }),
              )}
            </ul>
          )}

          {showAll && (
            <form
              className="flex gap-2"
              onSubmit={(e) => {
                e.preventDefault()
                addToken(player.id, custom, null)
                setCustom('')
              }}
            >
              <label htmlFor={`${base}-custom`} className="sr-only">Custom reminder</label>
              <input
                id={`${base}-custom`}
                value={custom}
                maxLength={MAX_TOKEN_LABEL}
                onChange={(e) => setCustom(e.target.value)}
                placeholder="Custom reminder, e.g. Nominated"
                className={`${fieldClasses} min-h-10 min-w-0 flex-1 text-sm`}
              />
              <button type="submit" disabled={!custom.trim() || full} className={buttonClasses}>
                Add
              </button>
            </form>
          )}

          <button
            type="button"
            aria-expanded={showAll}
            onClick={() => setShowAll((v) => !v)}
            className="flex min-h-10 items-center gap-2 rounded-lg px-2 text-sm font-bold hover:bg-raised"
          >
            {showAll ? 'Only in-play reminders' : 'All Script Reminders'}
            {!showAll && (
              <span className="grid h-6 min-w-6 place-items-center rounded-full border border-accent/60 px-1 text-xs text-accent">
                {allCount}
              </span>
            )}
          </button>
        </Section>

        {/* Note */}
        <Section className="space-y-1">
          <label htmlFor={`${base}-note`} className={sectionLabelClasses}>Note (only you see this)</label>
          <textarea
            id={`${base}-note`}
            value={player.note}
            maxLength={MAX_NOTE_LENGTH}
            onChange={(e) => setPlayerNote(player.id, e.target.value)}
            rows={2}
            placeholder="Claims, bluffs, who they nominated…"
            className={`${fieldClasses} w-full text-sm`}
          />
        </Section>

        {/* Status and alignment */}
        <Section className="grid grid-cols-2 gap-4">
          <div className="space-y-1">
            <p className={sectionLabelClasses} id={`${base}-status`}>Status</p>
            <Segmented
              label="Status"
              value={player.dead ? 'dead' : 'alive'}
              options={[
                { value: 'alive', label: 'Alive' },
                { value: 'dead', label: 'Dead' },
              ]}
              onChange={(v) => setDead(player.id, v === 'dead')}
            />
            {script.ghostVotes && player.dead && (
              <label className="flex min-h-8 items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={player.ghostVoteUsed}
                  onChange={() => toggleGhostVote(player.id)}
                  className="h-4 w-4 accent-accent"
                />
                Ghost vote used
              </label>
            )}
          </div>
          <div className="space-y-1">
            <p className={sectionLabelClasses}>Alignment</p>
            <Segmented
              label="Alignment"
              value={alignment === 'good' || alignment === 'evil' ? alignment : null}
              options={[
                { value: 'good', label: 'Good' },
                { value: 'evil', label: 'Evil' },
              ]}
              onChange={chooseAlignment}
            />
            {player.alignment && characterAlignment && player.alignment !== characterAlignment && (
              <p className="text-xs text-fg-muted">Changed from the character's team.</p>
            )}
          </div>
        </Section>
      </div>
      {revealing && role && (
        <TokenReveal
          title="You are"
          roles={[(() => {
            // The player sees what they believe: the Drunk sees their Townsfolk, not "Drunk".
            const seen = script.roles.find((r) => r.id === player.shownRoleId) ?? role
            const seenTeam = script.teams.find((t) => t.id === seen.teamId)
            return { role: seen, alignment: seenTeam?.alignment ?? null }
          })()]}
          detail={(script.roles.find((r) => r.id === player.shownRoleId) ?? role).ability}
          onClose={closeReveal}
        />
      )}
    </div>,
    document.body,
  )
}

/** What's left of a character's limited abilities: the Witch's potions, the Hunter's shot… */
function AbilityStatus({ role, playerId }: { role: Role; playerId: string }) {
  const nightLog = useGameStore((s) => s.nightLog)
  const hunterShots = useGameStore((s) => s.hunterShots)
  const used = (kind: 'saves' | 'kills') => usedBefore(nightLog, role.id, Infinity, kind)
  const parts: { name: string; spent: boolean }[] = []
  if (role.saveLimit !== undefined) parts.push({ name: role.usedLabels?.save?.replace(/ used$/, '') ?? 'Save', spent: used('saves') >= role.saveLimit })
  if (role.killLimit !== undefined) parts.push({ name: role.usedLabels?.kill?.replace(/ used$/, '') ?? 'Kill', spent: used('kills') >= role.killLimit })
  if (role.onDeath === 'shoot') parts.push({ name: 'Shot', spent: playerId in hunterShots })
  if (parts.length === 0) return null
  return (
    <p className="text-left text-sm">
      <span className="font-bold">Abilities: </span>
      {parts.map((p, i) => (
        <span key={p.name}>
          {i > 0 && ' · '}
          {p.name}: <strong className={p.spent ? 'text-team-evil' : 'text-team-good'}>{p.spent ? 'used' : 'available'}</strong>
        </span>
      ))}
    </p>
  )
}
