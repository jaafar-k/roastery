export type PdfTable = {
  title: string
  subtitle?: string
  meta?: string
  dir: 'ltr' | 'rtl'
  lang: string
  headers: string[]
  rows: string[][]
  emptyLabel: string
}

/**
 * Opens a print-ready HTML document with Arabic-capable fonts and correct bidi.
 * Users can Save as PDF from the browser print dialog — most reliable for Arabic shaping.
 */
export function exportPdfTable(table: PdfTable) {
  const win = window.open('', '_blank', 'noopener,noreferrer,width=960,height=720')
  if (!win) return

  const escapeHtml = (value: string) =>
    value
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')

  const bodyRows =
    table.rows.length === 0
      ? `<tr><td colspan="${table.headers.length}">${escapeHtml(table.emptyLabel)}</td></tr>`
      : table.rows
          .map(
            (row) =>
              `<tr>${row.map((cell) => `<td>${escapeHtml(cell)}</td>`).join('')}</tr>`,
          )
          .join('')

  const html = `<!doctype html>
<html lang="${escapeHtml(table.lang)}" dir="${table.dir}">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(table.title)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Noto+Sans+Arabic:wght@400;600;700&family=Outfit:wght@400;600;700&display=swap" rel="stylesheet" />
  <style>
    :root { color-scheme: light; }
    body {
      font-family: ${table.lang.startsWith('ar') ? '"Noto Sans Arabic"' : 'Outfit'}, "Noto Sans Arabic", sans-serif;
      color: #2a1a14;
      margin: 32px;
      background: #fffaf4;
    }
    h1 { font-size: 22px; margin: 0 0 6px; }
    .sub, .meta { color: #7a5f50; font-size: 13px; margin: 0 0 8px; }
    table { width: 100%; border-collapse: collapse; margin-top: 18px; font-size: 13px; }
    th, td { border: 1px solid #e6d5c3; padding: 8px 10px; text-align: start; vertical-align: top; }
    th { background: #e8d8c6; font-weight: 600; }
    @media print {
      body { margin: 12mm; background: white; }
      button { display: none; }
    }
    .actions { margin-top: 16px; }
    button {
      font: inherit;
      border: 0;
      border-radius: 10px;
      background: #4a2e22;
      color: #fffaf4;
      padding: 10px 14px;
      cursor: pointer;
    }
  </style>
</head>
<body>
  <h1>${escapeHtml(table.title)}</h1>
  ${table.subtitle ? `<p class="sub">${escapeHtml(table.subtitle)}</p>` : ''}
  ${table.meta ? `<p class="meta">${escapeHtml(table.meta)}</p>` : ''}
  <table>
    <thead><tr>${table.headers.map((h) => `<th>${escapeHtml(h)}</th>`).join('')}</tr></thead>
    <tbody>${bodyRows}</tbody>
  </table>
  <div class="actions"><button type="button" onclick="window.print()">PDF / Print</button></div>
  <script>window.addEventListener('load', () => setTimeout(() => window.print(), 250));</script>
</body>
</html>`

  win.document.open()
  win.document.write(html)
  win.document.close()
}
