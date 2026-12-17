// Shared class lists, so buttons and panels look the same everywhere.

/** How every button answers the hand: eases its colour, and dips a little when pressed. */
const press = 'transition-[background-color,border-color,box-shadow,filter,transform] duration-150 ease-out active:scale-[0.97]'

export const buttonClasses =
  `min-h-11 rounded-lg border border-line bg-panel px-3 font-bold text-fg shadow-sm hover:border-accent/50 hover:bg-raised disabled:opacity-50 ${press}`

export const fieldClasses =
  'rounded-md border border-line bg-panel px-2 py-1 text-fg placeholder:text-fg-muted transition-[border-color] duration-150 focus:border-accent/70'

/** Small uppercase label above a section, like "STATUS". */
export const sectionLabelClasses = 'font-mono text-[0.7rem] uppercase tracking-wider text-fg-muted'

/** A side-panel card: lifted off the page by a soft shadow, and rising in when it appears. */
export const cardClasses =
  'rise-in space-y-3 rounded-xl border border-line bg-panel p-4 shadow-[0_12px_32px_rgb(0_0_0/0.45),inset_0_1px_0_rgb(212_165_95/0.07)]'

/** The main action button (gold). */
export const primaryButtonClasses =
  `min-h-11 rounded-lg border border-accent bg-accent px-4 font-bold text-sunken shadow-sm hover:brightness-110 hover:shadow-[0_0_18px_rgb(212_165_95/0.3)] disabled:opacity-50 ${press}`

/** A line icon inside text or a button, the size of the letters. */
export const iconClasses = 'inline-block size-[1.15em] align-[-0.2em]'
