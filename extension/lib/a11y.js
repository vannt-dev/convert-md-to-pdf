/*! SPDX-License-Identifier: MIT | Copyright (c) 2026 Van Nguyen | github.com/vannt-dev/convert-md-to-pdf */
/**
 * Accessibility check (`--a11y`): what in the Markdown source makes the PDF hard to use with a
 * screen reader. Pictures without alt text, headings that skip a level, a document without a
 * title or a language, links whose text is a bare address or "click here", tables without a header row, and
 * text whose colour is too close to its background in the custom CSS.
 *
 * Needs nothing from Node: the same file is shipped in the extension as extension/lib/a11y.js
 * (a test keeps the two identical). The caller passes marked in, as with markmap.js.
 * Each finding: `{ rule, line, message, hint }`, `line` counted from 1 in the text given.
 */
(function (scope) {
  const FRONT_MATTER = /^---\n([\s\S]*?)\n---\n/;
  const FOOTNOTE_DEFINITION = /^ {0,3}\[\^[^\]\s]+\]:.*$/gm;
  const URL_TEXT = /^(?:[a-z][a-z0-9+.-]*:\/\/|www\.)\S+$/i;
  // Link text that says nothing about where the link goes, once read out of its sentence.
  const VAGUE_TEXT = new Set([
    'here', 'click here', 'click', 'tap here', 'this', 'this link', 'link', 'more', 'read more',
    'learn more', 'more info', 'details', 'go', 'see here'
  ]);
  // The fewest contrast a pair may have before it is reported: below 3:1 even large text fails.
  const MIN_CONTRAST = 3;
  const NAMED_COLORS = {
    black: '#000000', white: '#ffffff', gray: '#808080', grey: '#808080', silver: '#c0c0c0',
    lightgray: '#d3d3d3', lightgrey: '#d3d3d3', darkgray: '#a9a9a9', darkgrey: '#a9a9a9',
    red: '#ff0000', green: '#008000', blue: '#0000ff', yellow: '#ffff00', orange: '#ffa500',
    navy: '#000080', maroon: '#800000', purple: '#800080', olive: '#808000', teal: '#008080',
    aqua: '#00ffff', cyan: '#00ffff', fuchsia: '#ff00ff', magenta: '#ff00ff', lime: '#00ff00'
  };

  /** Replaces every character but line breaks with a space, so offsets and lines stay put. */
  function blank(text) {
    return text.replace(/[^\n]/g, ' ');
  }

  /** A front matter value as the CLI reads it: the rest of the line, quotes taken off. */
  function frontMatterValue(block, key) {
    const match = new RegExp(`^\\s*${key}\\s*:(.*)$`, 'm').exec(block);
    if (!match) return '';
    return match[1].trim().replace(/^(["'])(.*)\1$/, '$2').trim();
  }

  function attribute(source, name) {
    const match = new RegExp(`(?:^|\\s)${name}\\s*=\\s*("([^"]*)"|'([^']*)'|([^\\s"'>]+))`, 'i').exec(source);
    return match ? (match[2] ?? match[3] ?? match[4] ?? '') : null;
  }

  /** What a reader hears for some inline tokens: their text, pictures by their alt text. */
  function spokenText(tokens) {
    let out = '';
    for (const token of tokens || []) {
      if (token.type === 'image') out += token.text || '';
      else if (token.type === 'br') out += ' ';
      else if (token.type === 'html') out += '';
      else if (token.tokens) out += spokenText(token.tokens);
      else out += token.text || '';
    }
    return out;
  }

  /** Why some link text tells a reader nothing, or null when it is fine. */
  function linkTextFault(shown, href) {
    const text = shown.replace(/\s+/g, ' ').trim();
    if (!text) return 'Link has no text';
    if (URL_TEXT.test(text) || (href && text === href)) return `Link text is a bare address: ${text}`;
    if (VAGUE_TEXT.has(text.toLowerCase().replace(/[.!:…]+$/, ''))) return `Link text "${text}" does not say where it goes`;
    return null;
  }

  const LINK_HINT = 'Write link text that names the target, e.g. [the setup guide](url)';

  /**
   * Checks the Markdown of a document.
   * @param {string} markdown
   * @param {{ marked: Object }} options `marked`: the marked library (its `Marked` class)
   * @returns {{ rule: string, line: number, message: string, hint: string }[]} in line order
   */
  function checkMarkdown(markdown, options = {}) {
    const markedLib = options.marked;
    const source = String(markdown || '').replace(/\r\n?/g, '\n');
    const frontMatter = FRONT_MATTER.exec(source);
    const title = frontMatter ? frontMatterValue(frontMatter[1], 'title') : '';
    const language = frontMatter
      ? frontMatterValue(frontMatter[1], 'lang') || frontMatterValue(frontMatter[1], 'language')
      : '';
    // The front matter and footnote definitions are blanked out, so that offsets stay those of
    // the source and `[^1]: note` is not read as a link definition.
    const text = (frontMatter ? blank(frontMatter[0]) : '') +
      source.slice(frontMatter ? frontMatter[0].length : 0).replace(FOOTNOTE_DEFINITION, blank);

    const lineStarts = [0];
    for (let i = 0; i < text.length; i++) if (text[i] === '\n') lineStarts.push(i + 1);
    const lineAt = (offset) => {
      let low = 0;
      let high = lineStarts.length - 1;
      while (low < high) {
        const mid = (low + high + 1) >> 1;
        if (lineStarts[mid] <= offset) low = mid;
        else high = mid - 1;
      }
      return low + 1;
    };

    const findings = [];
    const report = (rule, offset, message, hint) => findings.push({ rule, line: lineAt(offset), offset, message, hint });
    // Code, where nothing is searched for HTML.
    const codeRanges = [];
    const headings = [];

    let blockStart = 0;
    let blockEnd = 0;
    let cursor = 0;
    // Where `needle` stands in the block being read, searching on from the last place found.
    const locate = (needle) => {
      const at = needle ? text.indexOf(needle, cursor) : -1;
      return at === -1 || at >= blockEnd ? -1 : at;
    };
    const visit = (token) => {
      const at = locate(token.raw);
      const offset = at === -1 ? blockStart : at;
      if (at !== -1) cursor = at;
      if (token.type === 'code' || token.type === 'codespan') {
        if (at !== -1) codeRanges.push([at, at + token.raw.length]);
        else {
          // Code in a list item or a quote is read without its indent or `> `: found line by line.
          for (const line of token.raw.split('\n')) {
            const start = line.trim() ? text.indexOf(line, cursor) : -1;
            if (start === -1 || start >= blockEnd) continue;
            codeRanges.push([start, start + line.length]);
            cursor = start + line.length;
          }
        }
      } else if (token.type === 'heading') {
        headings.push({ depth: token.depth, text: token.text, offset });
      } else if (token.type === 'image') {
        if (!String(token.text || '').trim()) {
          report('image-alt', offset, `Image has no alt text: ${token.href}`, 'Describe the picture: ![What it shows](' + token.href + ')');
        }
      } else if (token.type === 'link') {
        const fault = linkTextFault(spokenText(token.tokens), token.href);
        if (fault) report('link-text', offset, fault, LINK_HINT);
      } else if (token.type === 'table') {
        if (token.header.every(cell => !String(cell.text || '').trim())) {
          report('table-header', offset, 'Table has no header row: every header cell is empty', 'Name each column in the first row of the table');
        }
      }
      walk(childrenOf(token));
      if (at !== -1) cursor = Math.max(cursor, at + token.raw.length);
    };
    const childrenOf = (token) => {
      if (token.type === 'table') return [...token.header.flatMap(cell => cell.tokens), ...token.rows.flat().flatMap(cell => cell.tokens)];
      if (token.type === 'list') return token.items;
      return token.tokens || [];
    };
    const walk = (tokens) => {
      for (const token of tokens || []) visit(token);
    };

    const lexer = new markedLib.Marked({ gfm: true, breaks: true });
    for (const token of lexer.lexer(text)) {
      const at = text.indexOf(token.raw, blockEnd);
      blockStart = at === -1 ? blockEnd : at;
      blockEnd = blockStart + token.raw.length;
      cursor = blockStart;
      visit(token);
    }

    // Headings: none may skip a level on the way down. A title counts as the level 1 above all.
    let previous = 1;
    for (const heading of headings) {
      if (heading.depth > previous + 1) {
        report(
          'heading-order',
          heading.offset,
          `Heading level skips from h${previous} to h${heading.depth}: "${heading.text}"`,
          `Use ${'#'.repeat(previous + 1)} for this heading, or add the missing level above it`
        );
      }
      previous = heading.depth;
    }
    if (!title && !headings.some(heading => heading.depth === 1)) {
      report(
        'document-title',
        0,
        'Document has no title: no "title" in the front matter and no level-1 heading',
        'Start with a "# Title" heading or add "title: ..." to the front matter'
      );
    }
    // The converter reads the language from `lang` or `language`; without one the PDF says "en".
    if (!language) {
      report(
        'document-lang',
        0,
        'Document declares no language: the PDF says "en", so a screen reader may read it with an English voice',
        'Add "lang: vi" (or your language) to the front matter'
      );
    }

    // Raw HTML, with code and comments blanked out.
    let html = text;
    for (const [start, end] of codeRanges) html = html.slice(0, start) + blank(html.slice(start, end)) + html.slice(end);
    html = html.replace(/<!--[\s\S]*?-->/g, blank);
    for (const match of html.matchAll(/<img\b((?:"[^"]*"|'[^']*'|[^>"'])*)>/gi)) {
      if (attribute(match[1], 'alt') === null) {
        const src = attribute(match[1], 'src') || '';
        report('image-alt', match.index, `Image has no alt text: ${src}`, 'Add alt="what it shows" (alt="" marks a picture as decoration)');
      }
    }
    for (const match of html.matchAll(/<a\b((?:"[^"]*"|'[^']*'|[^>"'])*)>([\s\S]*?)<\/a\s*>/gi)) {
      const href = attribute(match[1], 'href');
      if (href === null) continue;
      const label = attribute(match[1], 'aria-label');
      const pictures = [...match[2].matchAll(/<img\b((?:"[^"]*"|'[^']*'|[^>"'])*)>/gi)].map(img => attribute(img[1], 'alt') || '');
      const shown = label || `${match[2].replace(/<[^>]*>/g, ' ')} ${pictures.join(' ')}`;
      const fault = linkTextFault(shown, href);
      if (fault) report('link-text', match.index, fault, LINK_HINT);
    }
    for (const match of html.matchAll(/<table\b[\s\S]*?(?:<\/table\s*>|$)/gi)) {
      if (!/<th\b/i.test(match[0])) {
        report('table-header', match.index, 'Table has no header row: it has no <th> cell', 'Make the first row <th> cells');
      }
    }

    return findings
      .sort((a, b) => a.offset - b.offset)
      .map(({ offset, ...finding }) => finding);
  }

  /** A CSS colour as [r, g, b], or null for one that is not a plain opaque colour. */
  function parseColor(value) {
    const text = String(value || '').trim().toLowerCase();
    if (NAMED_COLORS[text]) return parseColor(NAMED_COLORS[text]);
    let match = /^#([0-9a-f]{3,8})$/.exec(text);
    if (match) {
      let hex = match[1];
      if (hex.length === 3 || hex.length === 4) hex = hex.split('').map(ch => ch + ch).join('');
      if (hex.length !== 6 && hex.length !== 8) return null;
      if (hex.length === 8 && hex.slice(6) !== 'ff') return null;
      return [0, 2, 4].map(i => parseInt(hex.slice(i, i + 2), 16));
    }
    match = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*(?:[,/]\s*([\d.]+%?)\s*)?\)$/.exec(text);
    if (match) {
      if (match[4] !== undefined && !['1', '100%', '1.0'].includes(match[4])) return null;
      return [match[1], match[2], match[3]].map(Number);
    }
    return null;
  }

  function luminance([r, g, b]) {
    const channel = (value) => {
      const c = value / 255;
      return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
    };
    return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
  }

  /**
   * WCAG contrast ratio of two colours, from 1 to 21; null when either is not a plain colour.
   * @param {string} foreground
   * @param {string} background
   * @returns {number | null}
   */
  function contrastRatio(foreground, background) {
    const a = parseColor(foreground);
    const b = parseColor(background);
    if (!a || !b) return null;
    const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
    return (light + 0.05) / (dark + 0.05);
  }

  /**
   * Checks custom CSS: a rule that sets both `color` and a plain background colour, with too
   * little contrast between them. Only the two values in the same rule are compared.
   * @param {string} css
   * @returns {{ rule: string, line: number, message: string, hint: string }[]}
   */
  function checkCss(css) {
    const text = String(css || '').replace(/\r\n?/g, '\n').replace(/\/\*[\s\S]*?\*\//g, blank);
    const findings = [];
    for (const match of text.matchAll(/([^{}]*)\{([^{}]*)\}/g)) {
      const selector = match[1].trim();
      const values = {};
      for (const declaration of match[2].split(';')) {
        const colon = declaration.indexOf(':');
        if (colon === -1) continue;
        const name = declaration.slice(0, colon).trim().toLowerCase();
        values[name] = declaration.slice(colon + 1).replace(/!important/i, '').trim();
      }
      const background = values['background-color'] || values.background;
      if (!values.color || !background) continue;
      const ratio = contrastRatio(values.color, background);
      if (ratio === null || ratio >= MIN_CONTRAST) continue;
      const start = match.index + match[1].length - match[1].trimStart().length;
      findings.push({
        rule: 'text-contrast',
        line: text.slice(0, start).split('\n').length,
        message: `Low text contrast in "${selector}": ${values.color} on ${background} is ${ratio.toFixed(2)}:1`,
        hint: 'Make the text and background differ more: at least 4.5:1 for body text (WCAG AA)'
      });
    }
    return findings;
  }

  const api = { checkMarkdown, checkCss, contrastRatio };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else scope.MdPdfA11y = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
