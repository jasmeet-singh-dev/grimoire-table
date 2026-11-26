import { useEffect, useRef } from 'react'

/**
 * A full-screen dialog's keyboard behaviour: focus its "Done" button when it opens, close
 * on Escape, and put focus back where it was when it closes. Returns the ref for "Done".
 */
export function useDialogFocus(onClose: () => void) {
  const done = useRef<HTMLButtonElement>(null)
  // The latest onClose, without re-running the effect below (it must run once).
  const close = useRef(onClose)
  useEffect(() => {
    close.current = onClose
  }, [onClose])
  useEffect(() => {
    const opener = document.activeElement as HTMLElement | null
    done.current?.focus()
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && close.current()
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('keydown', onKey)
      opener?.focus()
    }
  }, [])
  return done
}
