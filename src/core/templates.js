/*! SPDX-License-Identifier: MIT | Copyright (c) 2026 Van Nguyen | github.com/vannt-dev/convert-md-to-pdf */
const fs = require('fs');
const path = require('path');
const { getThemeStyles } = require('./themes');

// The browser libraries the page loads from the CDN: the versions the extension ships
// (devDependencies in package.json; a test keeps them the same).
const KATEX_VERSION = '0.19.1';
const MERMAID_VERSION = '13.0.0';
// Mermaid 13 draws $$TeX$$ in labels and fa: icons only through these plugins, and the icons
// come from an icon pack (the extension bundles the same three, scripts/mermaid-entry.js).
const MERMAID_MATH_VERSION = '13.0.0';
const MERMAID_ICONS_VERSION = '13.0.0';
const FA_ICONS_VERSION = '1.2.4';
// Mind maps (```markmap blocks): markmap-view draws them with d3.
const MARKMAP_VERSION = '0.18.13';
const D3_VERSION = '7.9.2';

// Themes whose diagram box is dark: Mermaid draws with its dark colours there.
const DARK_DIAGRAM_THEMES = new Set(['dark', 'cyberpunk']);

const CDN = 'https://cdn.jsdelivr.net/npm';

/**
 * A module script that loads Mermaid with its math and icons plugins from the CDN, registers
 * them, then runs `setup`. There `mermaid` is ready, or null if it could not be loaded. Module
 * scripts run after the page is parsed, but one does not wait for another's `await`, so what
 * needs Mermaid goes in `setup`.
 * @param {string} setup JavaScript to run once Mermaid is ready (`await` allowed)
 * @returns {string}
 */
function mermaidModule(setup) {
  return `<script type="module">
    let mermaid = null;
    try {
      const [core, mathPlugin, iconsPlugin] = await Promise.all([
        import('${CDN}/mermaid@${MERMAID_VERSION}/+esm'),
        import('${CDN}/@mermaid-js/plugin-math@${MERMAID_MATH_VERSION}/+esm'),
        import('${CDN}/@mermaid-js/plugin-icons@${MERMAID_ICONS_VERSION}/+esm')
      ]);
      // fa: labels are Font Awesome's solid icons, fetched only for a diagram that has one.
      const solid = () => fetch('${CDN}/@iconify-json/fa6-solid@${FA_ICONS_VERSION}/icons.json').then((r) => r.json());
      core.default.registerIconPacks([{ name: 'fa', loader: solid }, { name: 'fas', loader: solid }]);
      await core.default.registerPlugins([mathPlugin.math, iconsPlugin.icons]);
      mermaid = core.default;
    } catch (err) {
      console.error('Mermaid could not be loaded:', err);
    }
    ${setup}
  </script>`;
}

// Draws the math once KaTeX is loaded; the extension ships the same file as lib/math.js.
const MATH_SCRIPT = fs.readFileSync(path.join(__dirname, 'math.js'), 'utf8');
// Draws the mind maps once markmap-view is loaded; the extension ships it as lib/markmap.js.
const MARKMAP_SCRIPT = fs.readFileSync(path.join(__dirname, 'markmap.js'), 'utf8');

/**
 * Escapes special XML characters in title/metadata
 * @param {string} str 
 * @returns {string}
 */
function escapeXml(str) {
  if (!str) return 'Document';
  return str.replace(/[<>&'"]/g, '');
}

/**
 * Returns complete HTML document template with injected body, CSS, fonts, and scripts
 * @param {Object} params
 * @param {string} params.title Document title
 * @param {string} [params.author] Document author
 * @param {string} [params.language] Document language tag (default en)
 * @param {string} params.bodyHtml Document body HTML
 * @param {Object} [params.options] Template options
 * @returns {string} Full HTML string
 */
function getHtmlTemplate({ title, author = '', language = 'en', bodyHtml, options = {} }) {
  const theme = options.theme || 'modern';
  const enableMermaid = options.mermaid !== false;
  const enableKatex = options.katex !== false;
  // markmap-view and d3 are loaded only for a document that has a mind map.
  const enableMarkmap = options.markmap !== false && bodyHtml.includes('class="markmap-source"');
  const pageSize = options.pageSize || 'A4';
  const orientation = options.orientation || 'portrait';
  const margin = options.margin || '14mm 12mm 16mm 12mm';
  const customCss = options.customCss || '';

  const themeStyles = getThemeStyles(theme, options.font);

  return `<!DOCTYPE html>
<html lang="${escapeXml(language)}">
<head>
  <meta charset="UTF-8">
  <title>${escapeXml(title)}</title>
  
  <!-- 
    Google Fonts Integration - Verified Open Source Licensing:
    - Inter: SIL Open Font License 1.1 (100% Free / Open Source)
    - Roboto: Apache License 2.0 (100% Free / Open Source)
    - JetBrains Mono: SIL Open Font License 1.1 (100% Free / Open Source)
    - Fira Code: SIL Open Font License 1.1 (100% Free / Open Source)
    - Merriweather: SIL Open Font License 1.1 (100% Free / Open Source)
    - Lora: SIL Open Font License 1.1 (100% Free / Open Source)
    - Noto Sans JP: SIL Open Font License 1.1 (100% Free / Open Source)
  -->
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Fira+Code:wght@400;500&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;500&family=Lora:ital,wght@0,400;0,600;1,400&family=Merriweather:wght@400;700&family=Noto+Sans+JP:wght@400;500;700&family=Roboto:wght@400;500;700&display=swap" rel="stylesheet">
  
  ${enableKatex ? `
  <!-- KaTeX for math rendering -->
  <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@${KATEX_VERSION}/dist/katex.min.css">
  <script src="https://cdn.jsdelivr.net/npm/katex@${KATEX_VERSION}/dist/katex.min.js"></script>
  <script>${MATH_SCRIPT}</script>
  <script>
    document.addEventListener('DOMContentLoaded', function () {
      if (typeof katex !== 'undefined') MdPdfMath.renderMath(document.body, katex);
    });
  </script>
  ` : ''}

  ${enableMermaid ? `
  <!-- Mermaid.js for diagrams -->
  ${mermaidModule(`
      if (mermaid) {
        mermaid.initialize({
          startOnLoad: false,
          // Numbered ids: the default is the clock, which stands still in the headless browser, so
          // diagrams shared an id and were drawn into one another. The length of the seed is the
          // first number: too high to be the id of a heading such as "Mermaid 1".
          deterministicIds: true,
          deterministicIDSeed: '0'.repeat(100000),
          look: 'classic',
          theme: '${DARK_DIAGRAM_THEMES.has(theme) ? 'dark' : 'base'}',
          securityLevel: 'loose',
          wrap: true,
          useMaxWidth: true,
          fontFamily: 'Inter, sans-serif',
          sequence: {
            useMaxWidth: true,
            wrap: true,
            boxMargin: 10,
            noteMargin: 10,
            messageMargin: 35
          }
        });
        try {
          await mermaid.run({ querySelector: '.mermaid' });
        } catch (err) {
          console.error('Mermaid render error:', err);
        }
      }
  `)}
  ` : ''}

  ${enableMarkmap ? `
  <!-- markmap-view (and d3) for mind maps -->
  <script src="https://cdn.jsdelivr.net/npm/d3@${D3_VERSION}/dist/d3.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/markmap-view@${MARKMAP_VERSION}/dist/browser/index.js"></script>
  <script>${MARKMAP_SCRIPT}</script>
  <script>
    document.addEventListener('DOMContentLoaded', function () {
      if (typeof markmap !== 'undefined') {
        MdPdfMarkmap.renderMarkmaps(document.body, { markmap: markmap, dark: ${DARK_DIAGRAM_THEMES.has(theme)} });
      }
    });
  </script>
  ` : ''}

  <style>
    @page {
      size: ${pageSize} ${orientation};
      margin: ${margin};
    }

    body {
      -webkit-print-color-adjust: exact !important;
      print-color-adjust: exact !important;
    }

    .page-break {
      break-after: page;
      page-break-after: always;
    }

    .footnote-ref { font-size: 0.75em; line-height: 0; }
    .footnote-ref a, .footnote-backref { text-decoration: none; }
    .footnotes { margin-top: 28px; padding-top: 10px; border-top: 1px solid currentColor; font-size: 0.85em; break-inside: avoid-page; }
    .footnotes ol { margin: 0; padding-left: 1.6em; }
    .footnotes li { margin: 3px 0; }

    /* Citations and their References list (citations.js) */
    .citation a { text-decoration: none; }
    .references .csl-entry { margin: 0 0 0.6em; padding-left: 2em; text-indent: -2em; break-inside: avoid; }

    /* Obsidian syntax (obsidian.js); the text colour is set so it reads on the dark themes too */
    mark { background: #fff3a3; color: #1f2328; padding: 0 0.15em; border-radius: 2px; }
    .wikilink-unresolved { opacity: 0.65; border-bottom: 1px dashed currentColor; }

    img {
      max-width: 100% !important;
      height: auto !important;
      object-fit: contain;
    }

    input[type="checkbox"] {
      -webkit-appearance: checkbox !important;
      appearance: checkbox !important;
      display: inline-block !important;
      width: 14px !important;
      height: 14px !important;
      margin: 0 4px 0 0 !important;
      vertical-align: middle !important;
    }

    ${themeStyles}

    /* Table of Contents Container & Dotted Leader Lines */
    .toc-container {
      background: #f8fafc;
      border: 1px solid #e2e8f0;
      border-left: 4px solid #2563eb;
      border-radius: 6px;
      padding: 14px 18px;
      margin: 16px 0 24px 0;
      break-inside: avoid-page;
      page-break-inside: avoid;
    }

    .toc-title {
      font-size: 15px;
      font-weight: 700;
      color: #1e3a8a;
      margin-bottom: 10px;
      border-bottom: 1px solid #cbd5e1;
      padding-bottom: 6px;
    }

    .toc-list {
      list-style: none;
      padding-left: 0;
      margin: 0;
    }

    .toc-list li {
      margin-bottom: 6px;
      font-size: 13px;
    }

    .toc-list a {
      display: flex;
      align-items: baseline;
      color: #2563eb;
      text-decoration: none;
    }

    .toc-item-title {
      flex-shrink: 0;
      max-width: 80%;
    }

    .toc-item-dots {
      flex-grow: 1;
      border-bottom: 1px dotted #94a3b8;
      margin: 0 8px;
      align-self: center;
    }

    .toc-list a:hover {
      text-decoration: underline;
    }

    .toc-item-h1 { font-weight: 600; padding-left: 0; }
    .toc-item-h2 { padding-left: 16px; }
    .toc-item-h3 { padding-left: 32px; font-size: 12px; color: #64748b; }

    /* Custom Injected CSS */
    ${customCss}
  </style>
</head>
<body>
  ${bodyHtml}
</body>
</html>`;
}

module.exports = {
  getHtmlTemplate,
  getThemeStyles,
  mermaidModule,
  KATEX_VERSION,
  MERMAID_VERSION,
  MERMAID_MATH_VERSION,
  MERMAID_ICONS_VERSION,
  FA_ICONS_VERSION,
  MARKMAP_VERSION,
  D3_VERSION
};
