/*! SPDX-License-Identifier: MIT | Copyright (c) 2026 Van Nguyen | github.com/vannt-dev/convert-md-to-pdf */
/**
 * Citations from a BibTeX bibliography: `[@key]`, `[@key, p. 12]`, `[@a; @b]` and in-text `@key`
 * in the Markdown become numbered ([1]) or author-date ((Smith, 2020)) citations, and the works
 * cited are listed under a "References" heading.
 *
 * Works on the Markdown text, before it is parsed, and needs nothing from Node: the same file is
 * shipped in the extension as extension/lib/citations.js (a test keeps the two identical). Reading
 * the .bib file is left to the caller (src/core/bibliography.js in the CLI, a file picker in the
 * extension).
 */
(function (scope) {
  // ---------------------------------------------------------------------------------------------
  // BibTeX

  const MONTHS = {
    jan: 'January', feb: 'February', mar: 'March', apr: 'April', may: 'May', jun: 'June',
    jul: 'July', aug: 'August', sep: 'September', oct: 'October', nov: 'November', dec: 'December'
  };
  // A name as BibTeX reads it: an entry type, a key, a field or an @string macro.
  const NAME = /[^\s"#%'(),={}@]+/y;

  class BibtexError extends Error {}

  /**
   * Reads a BibTeX file. Text outside entries is a comment; @comment and @preamble are skipped.
   * An entry that cannot be read is left out with a warning naming its line, and reading goes on
   * at the next line that starts with "@": a broken entry never stops the conversion.
   * @param {string} text
   * @param {{ file?: string }} [options] `file` names the file in the warnings
   * @returns {{ entries: Map<string, { type: string, key: string, fields: Object<string, string> }>,
   *   warnings: string[] }} Field names are lowercase; values keep their braces and LaTeX
   */
  function parseBibtex(text, options) {
    const file = (options && options.file) || 'bibliography';
    const source = String(text || '').replace(/^﻿/, '');
    const entries = new Map();
    const warnings = [];
    const macros = Object.assign(Object.create(null), MONTHS);
    let pos = 0;

    const lineOf = (at) => {
      let line = 1;
      for (let index = source.indexOf('\n'); index !== -1 && index < at; index = source.indexOf('\n', index + 1)) line++;
      return line;
    };
    const fail = (message) => {
      throw new BibtexError(message);
    };
    const skipSpace = () => {
      while (pos < source.length && /\s/.test(source[pos])) pos++;
    };
    const readName = () => {
      NAME.lastIndex = pos;
      const match = NAME.exec(source);
      if (!match) return null;
      pos = NAME.lastIndex;
      return match[0];
    };
    // At "{": the text up to the matching "}", inner braces kept.
    const readBraced = () => {
      const start = ++pos;
      let depth = 1;
      while (pos < source.length) {
        const char = source[pos];
        if (char === '\\') {
          pos += 2;
          continue;
        }
        if (char === '{') depth++;
        else if (char === '}' && --depth === 0) return source.slice(start, pos++);
        pos++;
      }
      return fail('a "{" is never closed');
    };
    // At '"': the text up to the next '"' outside braces.
    const readQuoted = () => {
      const start = ++pos;
      let depth = 0;
      while (pos < source.length) {
        const char = source[pos];
        if (char === '\\') {
          pos += 2;
          continue;
        }
        if (char === '{') depth++;
        else if (char === '}') depth = Math.max(0, depth - 1);
        else if (char === '"' && depth === 0) return source.slice(start, pos++);
        pos++;
      }
      return fail('a quoted value is never closed');
    };
    // A value: braced or quoted text, a number or an @string name, joined with "#".
    const readValue = (where, entryLine) => {
      let value = '';
      for (;;) {
        skipSpace();
        const char = source[pos];
        if (char === '{') value += readBraced();
        else if (char === '"') value += readQuoted();
        else {
          const name = readName();
          if (!name) fail(`a value is missing ${where}`);
          if (/^\d+$/.test(name)) value += name;
          else if (macros[name.toLowerCase()] !== undefined) value += macros[name.toLowerCase()];
          else warnings.push(`${file} line ${entryLine}: unknown @string name "${name}" ${where}, read as empty text`);
        }
        skipSpace();
        if (source[pos] !== '#') return value;
        pos++;
      }
    };
    const expect = (char, message) => {
      skipSpace();
      if (source[pos] !== char) fail(message);
      pos++;
    };

    while (pos < source.length) {
      const at = source.indexOf('@', pos);
      if (at === -1) break;
      pos = at + 1;
      const type = readName();
      if (!type || !/^[A-Za-z]+$/.test(type)) continue;
      skipSpace();
      const open = source[pos];
      // An address such as a@b.com in the comments between entries.
      if (open !== '{' && open !== '(') continue;
      const close = open === '{' ? '}' : ')';
      const kind = type.toLowerCase();
      const entryLine = lineOf(at);
      let key = null;
      try {
        if (kind === 'comment') {
          if (open === '{') readBraced();
          else pos = source.indexOf(')', pos) === -1 ? source.length : source.indexOf(')', pos) + 1;
          continue;
        }
        pos++;
        if (kind === 'preamble') {
          readValue('in @preamble', entryLine);
          expect(close, `"${close}" is missing at the end of @preamble`);
          continue;
        }
        if (kind === 'string') {
          skipSpace();
          const name = readName();
          if (!name) fail('the @string has no name');
          expect('=', `"=" is missing after @string ${name}`);
          const value = readValue(`for @string ${name}`, entryLine);
          expect(close, `"${close}" is missing at the end of @string ${name}`);
          macros[name.toLowerCase()] = value;
          continue;
        }
        skipSpace();
        key = readName();
        if (!key) fail('the entry has no key');
        const fields = Object.create(null);
        skipSpace();
        if (source[pos] === close) {
          pos++;
        } else {
          if (source[pos] !== ',') fail('a "," is missing after the key');
          for (;;) {
            skipSpace();
            while (source[pos] === ',') {
              pos++;
              skipSpace();
            }
            if (source[pos] === close) {
              pos++;
              break;
            }
            if (pos >= source.length) fail(`the entry is never closed with "${close}"`);
            const field = readName();
            if (!field) fail(`a field name is missing where "${source[pos]}" stands`);
            expect('=', `"=" is missing after the field "${field}"`);
            const value = readValue(`in the field "${field}"`, entryLine);
            const name = field.toLowerCase();
            if (!(name in fields)) fields[name] = value;
            skipSpace();
            if (source[pos] === ',') continue;
            if (source[pos] === close) {
              pos++;
              break;
            }
            fail(`a "," is missing after the field "${field}"`);
          }
        }
        if (entries.has(key)) warnings.push(`${file} line ${entryLine}: duplicate key "${key}": the first entry is kept`);
        else entries.set(key, { type: kind, key, fields });
      } catch (error) {
        if (!(error instanceof BibtexError)) throw error;
        const what = key ? `entry "${key}"` : `@${type} entry`;
        warnings.push(`${file} line ${entryLine}: ${what} skipped: ${error.message}`);
        // Go on at the next line that starts an entry.
        const next = /\n[ \t]*@/g;
        next.lastIndex = at + 1;
        const match = next.exec(source);
        pos = match ? match.index + 1 : source.length;
      }
    }
    return { entries, warnings };
  }

  // ---------------------------------------------------------------------------------------------
  // LaTeX in field values

  const ACCENTS = {
    '`': '̀', "'": '́', '^': '̂', '~': '̃', '=': '̄', '.': '̇', '"': '̈',
    u: '̆', v: '̌', H: '̋', c: '̧', k: '̨', r: '̊', d: '̣', b: '̱'
  };
  const SYMBOLS = {
    ss: 'ß', o: 'ø', O: 'Ø', ae: 'æ', AE: 'Æ', oe: 'œ', OE: 'Œ', aa: 'å', AA: 'Å', l: 'ł', L: 'Ł',
    i: 'ı', j: 'ȷ', dh: 'ð', DH: 'Ð', th: 'þ', TH: 'Þ', ng: 'ŋ', NG: 'Ŋ', S: '§', P: '¶',
    copyright: '©', textregistered: '®', texttrademark: '™', dag: '†', ddag: '‡', ldots: '…', dots: '…',
    textendash: '–', textemdash: '—', textquoteleft: '‘', textquoteright: '’', textquotedblleft: '“',
    textquotedblright: '”', LaTeX: 'LaTeX', TeX: 'TeX', BibTeX: 'BibTeX', textbackslash: '\\'
  };
  const PUNCTUATION_ACCENT = /\\([`'^"~=.])\s*(?:\{([^{}\\]*)\}|([^\s{}\\]))/g;
  const LETTER_ACCENT = /\\([uvHckrdb])(?![A-Za-z])\s*(?:\{([^{}\\]*)\}|([^\s{}\\]))/g;

  function accented(mark, braced, single) {
    const letters = Array.from(braced !== undefined ? braced : single);
    if (!letters.length) return '';
    letters[0] = (letters[0] === 'ı' ? 'i' : letters[0] === 'ȷ' ? 'j' : letters[0]) + ACCENTS[mark];
    return letters.join('').normalize('NFC');
  }

  /**
   * Turns the LaTeX found in BibTeX fields into plain Unicode text: accents ({\"o}, \'{e}, \~{\^a}),
   * letters (\ss, \o, \aa), escapes (\&, \%, \$, \_, \#), dashes (--, ---), ~ and the braces that
   * protect capitals. Formatting commands (\emph{x}, \textbf{x}) keep their text.
   * @param {string} text
   * @returns {string}
   */
  function latexToUnicode(text) {
    let value = String(text || '')
      .replace(/\\\\/g, ' ')
      .replace(/\\\{/g, '')
      .replace(/\\\}/g, '')
      .replace(/\\([&%$#_])/g, '$1')
      .replace(/\\([A-Za-z]+)(\{\}|\s+(?=\S))?/g, (whole, name) =>
        Object.prototype.hasOwnProperty.call(SYMBOLS, name) ? SYMBOLS[name] : whole
      );
    for (let previous = null; previous !== value;) {
      previous = value;
      value = value
        .replace(PUNCTUATION_ACCENT, (whole, mark, braced, single) => accented(mark, braced, single))
        .replace(LETTER_ACCENT, (whole, mark, braced, single) => accented(mark, braced, single));
    }
    return value
      .replace(/\\[A-Za-z]+\*?\s*(?=\{)/g, '')
      .replace(/\\([A-Za-z]+)\s*/g, '$1')
      .replace(/\\(.)/g, '$1')
      .replace(/---/g, '—')
      .replace(/--/g, '–')
      .replace(/``/g, '“')
      .replace(/''/g, '”')
      .replace(/~/g, ' ')
      .replace(/[{}]/g, '')
      .replace(//g, '{')
      .replace(//g, '}')
      .replace(/[ \t\r\n]+/g, ' ')
      .trim()
      .normalize('NFC');
  }

  // ---------------------------------------------------------------------------------------------
  // Names

  /** Splits at whitespace outside braces. */
  function words(text) {
    const out = [];
    let depth = 0;
    let current = '';
    for (const char of text) {
      if (char === '{') depth++;
      else if (char === '}') depth = Math.max(0, depth - 1);
      if (depth === 0 && /\s/.test(char)) {
        if (current) out.push(current);
        current = '';
      } else {
        current += char;
      }
    }
    if (current) out.push(current);
    return out;
  }

  /** Splits at commas outside braces. */
  function commaParts(text) {
    const parts = [''];
    let depth = 0;
    for (const char of text) {
      if (char === '{') depth++;
      else if (char === '}') depth = Math.max(0, depth - 1);
      if (char === ',' && depth === 0) parts.push('');
      else parts[parts.length - 1] += char;
    }
    return parts.map((part) => part.trim());
  }

  /** Whether the whole text is one brace group, as in {World Health Organization}. */
  function oneGroup(text) {
    if (text[0] !== '{' || text[text.length - 1] !== '}') return false;
    let depth = 0;
    for (let index = 0; index < text.length; index++) {
      if (text[index] === '{') depth++;
      else if (text[index] === '}' && --depth === 0) return index === text.length - 1;
    }
    return false;
  }

  function startsLowercase(word) {
    const first = latexToUnicode(word).charAt(0);
    return first !== '' && first === first.toLowerCase() && first !== first.toUpperCase();
  }

  function parseName(text) {
    if (text === 'others') return { literal: 'others', others: true };
    if (oneGroup(text)) return { literal: latexToUnicode(text) };
    const parts = commaParts(text);
    const name = { family: '', given: '', von: '', suffix: '' };
    if (parts.length === 1) {
      const all = words(parts[0]);
      let index = 0;
      const given = [];
      const von = [];
      while (index < all.length - 1 && !startsLowercase(all[index])) given.push(all[index++]);
      while (index < all.length - 1 && startsLowercase(all[index])) von.push(all[index++]);
      name.given = given.join(' ');
      name.von = von.join(' ');
      name.family = all.slice(index).join(' ');
    } else {
      const all = words(parts[0]);
      let index = 0;
      while (index < all.length - 1 && startsLowercase(all[index])) index++;
      name.von = all.slice(0, index).join(' ');
      name.family = all.slice(index).join(' ');
      name.given = parts[parts.length - 1];
      if (parts.length > 2) name.suffix = parts[1];
    }
    for (const part of Object.keys(name)) name[part] = latexToUnicode(name[part]);
    return name;
  }

  /**
   * Reads a BibTeX name list ("Smith, John and Jane Doe and {World Health Organization} and others").
   * @param {string} raw The field as written, braces kept
   * @returns {{ family?: string, given?: string, von?: string, suffix?: string, literal?: string,
   *   others?: boolean }[]} A name in braces is `literal`; "and others" is `{ others: true }`
   */
  function parseNames(raw) {
    const names = [];
    let current = [];
    for (const word of words(String(raw || ''))) {
      if (word.toLowerCase() === 'and') {
        if (current.length) names.push(current.join(' '));
        current = [];
      } else {
        current.push(word);
      }
    }
    if (current.length) names.push(current.join(' '));
    return names.map(parseName);
  }

  // ---------------------------------------------------------------------------------------------
  // Front matter

  const LABELS = {
    en: { references: 'References', and: 'and', amp: '&', etAl: 'et al.', noDate: 'n.d.', in: 'In', ed: 'Ed.', eds: 'Eds.' },
    vi: { references: 'Tài liệu tham khảo', and: 'và', amp: 'và', etAl: 'và cộng sự', noDate: 'không rõ năm', in: 'Trong', ed: 'Chủ biên', eds: 'Chủ biên' }
  };
  const STYLES = { numeric: 'numeric', 'author-date': 'author-date', authordate: 'author-date', author_date: 'author-date' };

  function labelsFor(language) {
    const primary = String(language || 'en').toLowerCase().split(/[-_]/)[0];
    return LABELS[primary] || LABELS.en;
  }

  function unquote(value) {
    const trimmed = value.trim();
    return /^(["']).*\1$/.test(trimmed) ? trimmed.slice(1, -1) : trimmed;
  }

  /** The front matter block's lines, or null. */
  function frontMatterLines(markdown) {
    const match = /^---\r?\n([\s\S]*?)\r?\n(?:---|\.\.\.)[ \t]*(?:\r?\n|$)/.exec(markdown);
    return match ? { lines: match[1].split(/\r?\n/), length: match[0].split('\n').length - (match[0].endsWith('\n') ? 1 : 0) } : null;
  }

  /**
   * What the front matter says about citations.
   * @param {string} markdown
   * @returns {{ bibliography: string[], style: string | null, title: string | null, lang: string | null }}
   *   `bibliography` takes one file, `[a.bib, b.bib]` or a list of `- a.bib` lines
   */
  function citationSettings(markdown) {
    const settings = { bibliography: [], style: null, title: null, lang: null };
    const front = frontMatterLines(String(markdown || ''));
    if (!front) return settings;
    const { lines } = front;
    for (let index = 0; index < lines.length; index++) {
      const match = /^([\w-]+)[ \t]*:(.*)$/.exec(lines[index]);
      if (!match) continue;
      const key = match[1];
      const value = match[2].trim();
      if (key === 'bibliography') {
        if (/^\[.*\]$/.test(value)) {
          settings.bibliography = value.slice(1, -1).split(',').map(unquote).filter(Boolean);
        } else if (value) {
          settings.bibliography = [unquote(value)];
        } else {
          while (index + 1 < lines.length && /^\s*-\s+/.test(lines[index + 1])) {
            settings.bibliography.push(unquote(lines[++index].replace(/^\s*-\s+/, '')));
          }
        }
      } else if (key === 'citation-style' || key === 'citationStyle') {
        settings.style = unquote(value) || null;
      } else if (key === 'reference-section-title') {
        settings.title = unquote(value) || null;
      } else if ((key === 'lang' || (key === 'language' && !settings.lang)) && unquote(value)) {
        settings.lang = unquote(value);
      }
    }
    return settings;
  }

  // ---------------------------------------------------------------------------------------------
  // Citations in the text

  // A citation key: a letter, digit or _, then word characters, with : . # $ % & + ? ~ / - inside.
  const KEY = '[A-Za-z0-9_](?:\\w|[:.#$%&+?~/-](?=\\w))*';
  // An in-text @key: not part of an address (a@b.com), a path (x.com/@me), a link text ([@key](url))
  // or an escaped \@.
  const BARE = new RegExp(`(^|[^\\w@\\\\/:.\\[=&-])(-?)@(${KEY})`, 'g');
  // A bracketed group with an @ in it, not a link ([..](url), [..][ref]) or a link definition.
  const GROUP = /\[([^[\]^][^[\]]*)\](?![([:])/g;
  // A locator written after an in-text citation: @key [p. 12].
  const LOCATOR = / ?\[([^[\]@]*)\](?![([:])/y;
  const FENCE = /^\s*(`{3,}|~{3,})/;
  const LIST_ITEM = /^ {0,3}(?:[-*+]|\d+[.)])(?:\s|$)/;
  const PLACEHOLDER_DIV = /^\s*<div\s+id\s*=\s*["']refs["']\s*>\s*<\/div>\s*$/i;
  const PLACEHOLDER_FENCE = /^\s*:{3,}\s*(?:refs|#refs|\{\s*#refs\s*\})\s*$/;
  const FENCE_CLOSE = /^\s*:{3,}\s*$/;

  // Escapes text for HTML that also passes through Markdown, the math and Obsidian readers.
  function escapeText(text) {
    return String(text).replace(/[&<>"'*_`\\[\]$=~^|#@!(){}]/g, (char) => `&#${char.codePointAt(0)};`);
  }

  /** The id of a work's entry in the list: unique for any key. */
  function anchorId(key) {
    return `ref-${key.replace(/[^A-Za-z0-9-]/g, (char) => `_${char.codePointAt(0).toString(16)}`)}`;
  }

  /**
   * Splits the Markdown into lines tagged as front matter, code (fenced or indented) or prose, and
   * finds the first place the References list is asked for.
   */
  function tagLines(markdown) {
    const lines = markdown.split('\n').map((text) => ({ text, kind: 'prose' }));
    const front = frontMatterLines(markdown);
    let index = 0;
    if (front) {
      for (; index < front.length && index < lines.length; index++) lines[index].kind = 'front';
    }
    let fence = null;
    let indented = false;
    let inList = false;
    let previousBlank = true;
    let placeholder = -1;
    for (; index < lines.length; index++) {
      const line = lines[index];
      const text = line.text.replace(/\r$/, '');
      const blank = text.trim() === '';
      if (fence) {
        line.kind = 'code';
        const match = FENCE.exec(text);
        if (match && match[1][0] === fence[0] && match[1].length >= fence.length && !text.trim().slice(match[1].length).trim()) fence = null;
        continue;
      }
      const match = FENCE.exec(text);
      if (match) {
        fence = match[1];
        line.kind = 'code';
        indented = false;
        previousBlank = false;
        continue;
      }
      const indent = /^(?: {4}|\t)/.test(text);
      if (indented) {
        if (blank || indent) {
          line.kind = 'code';
          continue;
        }
        indented = false;
      } else if (indent && previousBlank && !inList) {
        indented = true;
        line.kind = 'code';
        continue;
      }
      if (!blank) {
        if (LIST_ITEM.test(text)) inList = true;
        else if (!/^\s/.test(text)) inList = false;
      }
      previousBlank = blank;
      if (placeholder === -1 && (PLACEHOLDER_DIV.test(text) || PLACEHOLDER_FENCE.test(text))) {
        placeholder = index;
        line.kind = 'refs';
        if (PLACEHOLDER_FENCE.test(text)) {
          let next = index + 1;
          while (next < lines.length && lines[next].text.trim() === '') next++;
          if (next < lines.length && FENCE_CLOSE.test(lines[next].text)) {
            for (let gone = index + 1; gone <= next; gone++) lines[gone].kind = 'gone';
            index = next;
          }
        }
      }
    }
    return { lines, placeholder };
  }

  /** Applies `replace` to the parts of a line that are not inline code. */
  function outsideInlineCode(line, replace) {
    return line
      .split(/(`+[^`]*`+|<code\b[^>]*>.*?<\/code>)/)
      .map((part, index) => (index % 2 === 1 ? part : replace(part)))
      .join('');
  }

  // ---------------------------------------------------------------------------------------------
  // Formatting

  function initials(given) {
    return given
      .split(/\s+/)
      .filter(Boolean)
      .map((word) =>
        word
          .split('-')
          .map((part) => {
            const first = Array.from(part.replace(/^[^\p{L}]+/u, ''))[0];
            return first ? `${first}.` : '';
          })
          .filter(Boolean)
          .join('-')
      )
      .filter(Boolean)
      .join(' ');
  }

  function familyName(name) {
    return name.literal || [name.von, name.family].filter(Boolean).join(' ');
  }

  /** "Smith, J. A., & Doe, J." for the list of works. */
  function listNames(names, labels) {
    const people = names.filter((name) => !name.others);
    const shown = people.map((name) => {
      if (name.literal) return name.literal;
      const given = initials(name.given);
      return [familyName(name), given, name.suffix].filter(Boolean).join(', ');
    });
    if (names.some((name) => name.others)) return `${shown.join(', ')}, ${labels.etAl}`;
    if (shown.length <= 1) return shown.join('');
    return `${shown.slice(0, -1).join(', ')}, & ${shown[shown.length - 1]}`;
  }

  /** "Smith", "Smith & Doe", "Smith et al." in a citation. */
  function citedNames(names, connector, labels) {
    const people = names.filter((name) => !name.others);
    if (!people.length) return '';
    const others = names.length > people.length;
    if (people.length === 1) return familyName(people[0]) + (others ? ` ${labels.etAl}` : '');
    if (people.length === 2 && !others) return `${familyName(people[0])} ${connector} ${familyName(people[1])}`;
    return `${familyName(people[0])} ${labels.etAl}`;
  }

  function fieldText(entry, ...names) {
    for (const name of names) {
      if (entry.fields[name]) return latexToUnicode(entry.fields[name]);
    }
    return '';
  }

  function plainAddress(raw) {
    return String(raw || '')
      .replace(/\\url\s*/g, '')
      .replace(/\\([_%&#~$])/g, '$1')
      .replace(/[{}\s]/g, '');
  }

  function link(entry) {
    const doi = plainAddress(entry.fields.doi).replace(/^(?:https?:\/\/(?:dx\.)?doi\.org\/|doi:)/i, '');
    if (doi) return `https://doi.org/${doi}`;
    const url = plainAddress(entry.fields.url);
    return /^https?:\/\//i.test(url) ? url : '';
  }

  function sentence(html, plain) {
    return /[.?!]$/.test(plain) ? html : `${html}.`;
  }

  /** What one work shows: its names, year and title for citations, its entry for the list. */
  function describe(entry, labels) {
    const fromEditors = !entry.fields.author && !!entry.fields.editor;
    const names = parseNames(entry.fields.author || entry.fields.editor || '');
    const yearField = fieldText(entry, 'year') || (/\d{4}/.exec(fieldText(entry, 'date')) || [''])[0];
    const title = fieldText(entry, 'title');
    return {
      entry,
      names,
      fromEditors,
      year: yearField || labels.noDate,
      title,
      sortKey: (listNames(names, labels) || title).toLowerCase(),
      suffix: ''
    };
  }

  function entryHtml(work, labels) {
    const { entry, names, title } = work;
    const year = work.year + work.suffix;
    const container = fieldText(entry, 'journal', 'journaltitle', 'booktitle');
    const pieces = [];
    const titleHtml = container ? escapeText(title) : `<em>${escapeText(title)}</em>`;
    let authors = listNames(names, labels);
    if (authors && work.fromEditors) authors += ` (${names.length > 1 ? labels.eds : labels.ed})`;
    if (authors) {
      pieces.push(`${escapeText(authors)} (${escapeText(year)}).`);
      if (title) pieces.push(sentence(titleHtml, title));
    } else if (title) {
      pieces.push(`${titleHtml} (${escapeText(year)}).`);
    } else {
      pieces.push(`(${escapeText(year)}).`);
    }
    const pages = fieldText(entry, 'pages').replace(/(\d)\s*[-–]+\s*(\d)/g, '$1–$2');
    if (container) {
      const isPart = /^(inproceedings|incollection|inbook|conference)$/.test(entry.type) && entry.fields.booktitle;
      let part = `${isPart ? `${escapeText(labels.in)} ` : ''}<em>${escapeText(container)}</em>`;
      const volume = fieldText(entry, 'volume');
      const issue = fieldText(entry, 'number', 'issue');
      if (volume) part += `, ${escapeText(volume)}${issue ? `(${escapeText(issue)})` : ''}`;
      else if (issue) part += `, (${escapeText(issue)})`;
      if (pages) part += `, ${escapeText(pages)}`;
      // "In Proc. of Things." gets no second full stop.
      pieces.push(sentence(part, volume || issue || pages ? '-' : container));
    } else if (pages) {
      pieces.push(sentence(escapeText(pages), pages));
    }
    const publisher = fieldText(entry, 'publisher', 'school', 'institution', 'organization');
    if (publisher) pieces.push(sentence(escapeText(publisher), publisher));
    const address = link(entry);
    if (address) pieces.push(`<a href="${escapeText(address)}">${escapeText(address)}</a>`);
    return pieces.join(' ');
  }

  // ---------------------------------------------------------------------------------------------
  // The pass over the document

  /**
   * Replaces the citations of a Markdown document and lists the works cited.
   *
   * Without a bibliography (`bibtex` or `entries`) the Markdown is returned unchanged. A key the
   * bibliography does not have is left as typed and named once in the warnings when it stands in
   * brackets; a bare `@name` that is no key (a handle, `@import`) is left alone without a warning.
   * Citations in code spans and code blocks are not read.
   * @param {string} markdown
   * @param {Object} [options]
   * @param {string} [options.bibtex] The bibliography as BibTeX text
   * @param {Map} [options.entries] Or the entries parseBibtex read
   * @param {string} [options.file] Names the BibTeX text in the warnings
   * @param {string} [options.style] `numeric` (default) or `author-date`; wins over the front matter
   * @param {string} [options.lang] Language of the labels; wins over the front matter `lang`
   * @param {string} [options.title] Heading of the list; wins over `reference-section-title`
   * @returns {{ markdown: string, warnings: string[], cited: string[] }}
   */
  function applyCitations(markdown, options) {
    const settings = options || {};
    const source = String(markdown || '');
    const warnings = [];
    let entries = settings.entries;
    if (!entries) {
      if (typeof settings.bibtex !== 'string') return { markdown: source, warnings, cited: [] };
      const parsed = parseBibtex(settings.bibtex, { file: settings.file });
      entries = parsed.entries;
      warnings.push(...parsed.warnings);
    }
    const front = citationSettings(source);
    const styleName = String(settings.style || front.style || 'numeric').toLowerCase();
    const style = STYLES[styleName];
    if (!style) warnings.push(`citation-style "${styleName}" is not known: numeric is used (or write author-date)`);
    const authorDate = style === 'author-date';
    const labels = labelsFor(settings.lang || front.lang);
    const heading = settings.title || front.title || labels.references;

    const byLowercase = new Map();
    for (const key of entries.keys()) if (!byLowercase.has(key.toLowerCase())) byLowercase.set(key.toLowerCase(), key);
    const find = (key) => (entries.has(key) ? key : byLowercase.get(key.toLowerCase()) || null);

    const { lines, placeholder } = tagLines(source);
    const order = [];
    const works = new Map();
    const unknown = new Set();

    // Reads one bracketed group: null when it is not a citation.
    const readGroup = (content) => {
      const items = [];
      for (const raw of content.split(';')) {
        BARE.lastIndex = 0;
        const match = BARE.exec(raw);
        if (!match) return null;
        const start = match.index + match[1].length;
        items.push({
          raw,
          prefix: raw.slice(0, start).trim(),
          suppress: match[2] === '-',
          key: find(match[3]),
          typed: match[3],
          locator: raw.slice(match.index + match[0].length).replace(/^\s*,?\s*/, '').trim()
        });
      }
      return items;
    };

    const use = (key) => {
      if (!works.has(key)) {
        works.set(key, describe(entries.get(key), labels));
        order.push(key);
      }
      return works.get(key);
    };

    // Pass 1 notes the works in the order they are cited; pass 2 writes the citations.
    const cite = (key, write) => (write ? works.get(key) : use(key));
    const number = (key) => order.indexOf(key) + 1;
    const anchor = (key, text) => `<a href="#${anchorId(key)}">${text}</a>`;

    const groupHtml = (items, write) => {
      for (const item of items) {
        if (item.key) cite(item.key, write);
        else if (write) unknown.add(item.typed);
      }
      if (!write) return '';
      if (authorDate) {
        const parts = items.map((item) => {
          if (!item.key) return item.raw.trim();
          const work = works.get(item.key);
          const year = escapeText(work.year + work.suffix);
          const who = item.suppress ? '' : citedNames(work.names, labels.amp, labels) || work.title;
          const text = who ? `${escapeText(who)}, ${year}` : year;
          return `${item.prefix ? `${item.prefix} ` : ''}${anchor(item.key, text)}${item.locator ? `, ${item.locator}` : ''}`;
        });
        return `<span class="citation">&#40;${parts.join('; ')}&#41;</span>`;
      }
      const plain = items.every((item) => item.key && !item.prefix && !item.locator);
      const parts = items.map((item) => {
        if (!item.key) return item.raw.trim();
        return `${item.prefix ? `${item.prefix} ` : ''}${anchor(item.key, number(item.key))}${item.locator ? `, ${item.locator}` : ''}`;
      });
      return `<span class="citation">&#91;${parts.join(plain ? ', ' : '; ')}&#93;</span>`;
    };

    const inTextHtml = (key, suppress, locator) => {
      const work = works.get(key);
      const who = suppress ? '' : citedNames(work.names, labels.and, labels) || work.title;
      const more = locator ? `, ${locator}` : '';
      if (authorDate) {
        const year = `&#40;${anchor(key, escapeText(work.year + work.suffix))}${more}&#41;`;
        return `<span class="citation">${who ? `${escapeText(who)} ` : ''}${year}</span>`;
      }
      return `<span class="citation">${who ? `${escapeText(who)} ` : ''}&#91;${anchor(key, number(key))}${more}&#93;</span>`;
    };

    const bare = (text, write) => {
      let out = '';
      let last = 0;
      BARE.lastIndex = 0;
      for (let match = BARE.exec(text); match; match = BARE.exec(text)) {
        const key = find(match[3]);
        if (!key) continue;
        cite(key, write);
        const start = match.index + match[1].length;
        let end = match.index + match[0].length;
        LOCATOR.lastIndex = end;
        const locator = LOCATOR.exec(text);
        if (locator) end = LOCATOR.lastIndex;
        out += text.slice(last, start) + (write ? inTextHtml(key, match[2] === '-', locator ? locator[1].trim() : '') : '');
        last = end;
        BARE.lastIndex = end;
      }
      return out + text.slice(last);
    };

    const prose = (text, write) => {
      let out = '';
      let last = 0;
      GROUP.lastIndex = 0;
      for (let match = GROUP.exec(text); match; match = GROUP.exec(text)) {
        if (match[1].indexOf('@') === -1) continue;
        const items = readGroup(match[1]);
        if (!items) continue;
        const known = items.some((item) => item.key);
        if (!known) items.forEach((item) => write && unknown.add(item.typed));
        const html = known ? groupHtml(items, write) : match[0];
        out += bare(text.slice(last, match.index), write) + html;
        last = match.index + match[0].length;
      }
      return out + bare(text.slice(last), write);
    };

    const pass = (write) =>
      lines.map((line) => (line.kind === 'prose' ? outsideInlineCode(line.text, (text) => prose(text, write)) : line.text));

    pass(false);

    // Same names and year: 2020a, 2020b, in the order of the list.
    const listed = order.map((key) => works.get(key));
    if (authorDate) {
      listed.sort((a, b) => a.sortKey.localeCompare(b.sortKey) || a.year.localeCompare(b.year) || a.title.localeCompare(b.title));
      const groups = new Map();
      for (const work of listed) {
        const label = `${citedNames(work.names, labels.amp, labels) || work.title}|${work.year}`;
        if (!groups.has(label)) groups.set(label, []);
        groups.get(label).push(work);
      }
      for (const group of groups.values()) {
        if (group.length > 1) group.forEach((work, index) => { work.suffix = String.fromCharCode(97 + (index % 26)); });
      }
    }

    const written = pass(true);
    for (const key of unknown) warnings.push(`Citation key not found in the bibliography: ${key}`);
    if (!order.length) {
      // Nothing cited: no list, and the placeholder goes too.
      const kept = written.filter((text, index) => lines[index].kind !== 'refs' && lines[index].kind !== 'gone');
      return { markdown: kept.join('\n'), warnings, cited: [] };
    }

    const items = listed.map((work, index) => {
      const label = authorDate ? '' : `&#91;${index + 1}&#93; `;
      return `<p class="csl-entry" id="${anchorId(work.entry.key)}">${label}${entryHtml(work, labels)}</p>`;
    });
    const section = [
      `## ${heading.replace(/[<>&]/g, (char) => `&#${char.codePointAt(0)};`)}`,
      '',
      '<div class="references" id="refs">',
      '',
      ...items.flatMap((item) => [item, '']),
      '</div>'
    ].join('\n');

    if (placeholder !== -1) {
      const out = [];
      lines.forEach((line, index) => {
        if (line.kind === 'gone') return;
        out.push(index === placeholder ? `\n${section}\n` : written[index]);
      });
      return { markdown: out.join('\n'), warnings, cited: order.slice() };
    }
    return { markdown: `${written.join('\n').replace(/\s+$/, '')}\n\n${section}\n`, warnings, cited: order.slice() };
  }

  const api = { applyCitations, citationSettings, latexToUnicode, parseBibtex, parseNames };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else scope.MdPdfCitations = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
