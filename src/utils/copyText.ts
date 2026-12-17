/** Copies text; false if the browser won't. (Its clipboard works only on https and localhost, not at a Wi-Fi address.) */
export async function copyText(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text)
      return true
    }
  } catch {
    // not allowed here: copy through a hidden text box instead
  }
  const box = document.createElement('textarea')
  box.value = text
  box.style.position = 'fixed'
  box.style.opacity = '0'
  ;(document.querySelector('[role="dialog"]') ?? document.body).appendChild(box)
  box.select()
  try {
    return document.execCommand('copy')
  } catch {
    return false
  } finally {
    box.remove()
  }
}
