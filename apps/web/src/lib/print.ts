/**
 * Prints the page in the light theme; the browser's print dialog saves it as PDF.
 * The document title becomes the suggested file name, so a caller can pass one.
 */
export function exportPdf(fileName?: string): void {
  const root = document.documentElement
  const previousTheme = root.dataset.theme
  const previousTitle = document.title
  root.dataset.theme = 'light'
  if (fileName) document.title = fileName
  window.addEventListener(
    'afterprint',
    () => {
      if (previousTheme) root.dataset.theme = previousTheme
      document.title = previousTitle
    },
    { once: true },
  )
  window.print()
}
