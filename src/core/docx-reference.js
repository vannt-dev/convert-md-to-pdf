/*! SPDX-License-Identifier: MIT | Copyright (c) 2026 Van Nguyen | github.com/vannt-dev/convert-md-to-pdf */
const fs = require('fs');
const { openZip } = require('./unzip');
const { parseXml, scanXml } = require('./xmlread');

/**
 * The Word template of `--reference-docx`: a .docx or .dotx whose look a Word export takes over.
 * Its styles, lists, theme, fonts, page setup, headers and footers are used; its text, macros,
 * comments, protection and link to a template of its own are left out.
 *
 * Styles are found by their name, which Word keeps in English in the file whatever its own
 * language is ("heading 1"); the ids are translated. Everything here is what docx.js asks a
 * template; what the template does not have, docx.js fills in.
 */

const MAX_FILE = 256 * 1024 * 1024;
const WORD_NS = 'http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const RELATIONS_NS = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const STRICT = 'http://purl.oclc.org/ooxml/';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const MAIN_TYPES = /^application\/vnd\.(?:openxmlformats-officedocument\.wordprocessingml\.(?:document|template)|ms-word\.(?:document|template)\.macroEnabled)\.main\+xml$/i;
const CUSTOM_TYPE = 'application/vnd.openxmlformats-officedocument.custom-properties+xml';
const APP_TYPE = 'application/vnd.openxmlformats-officedocument.extended-properties+xml';
const SETTINGS_TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml';
const RELS_TYPE = 'application/vnd.openxmlformats-package.relationships+xml';

/** The names a style is looked for by, the first one the template has being used. */
const STYLE_NAMES = {
  Body: ['Body Text'],
  Title: ['Title'],
  Subtitle: ['Subtitle'],
  CoverAuthor: ['Author', 'Subtitle'],
  CoverDate: ['Date', 'Subtitle'],
  Quote: ['Quote', 'Block Text', 'Quotations'],
  CodeBlock: ['Code Block', 'Source Code', 'Code', 'HTML Preformatted', 'Preformatted Text'],
  Figure: ['Figure'],
  TableText: ['Table Text', 'Table Contents', 'Compact'],
  Rule: ['Horizontal Line'],
  ContentsTitle: ['TOC Heading', 'Contents Heading'],
  ListText: ['List Paragraph'],
  InlineCode: ['Inline Code', 'Verbatim Char', 'Code Char', 'HTML Code', 'Source Text'],
  Hyperlink: ['Hyperlink', 'Internet Link']
};
for (let level = 1; level <= 6; level++) STYLE_NAMES[`Heading${level}`] = [`heading ${level}`];
for (let level = 1; level <= 3; level++) STYLE_NAMES[`Contents${level}`] = [`toc ${level}`];
const CHARACTER_STYLES = ['InlineCode', 'Hyperlink'];
const TABLE_STYLES = ['Table', 'Table Grid'];

/** What is kept of the page setup, besides its size, margins, header and footer. */
const SECTION_KEPT = ['pgBorders', 'lnNumType', 'pgNumType', 'cols', 'vAlign', 'titlePg', 'textDirection', 'bidi', 'rtlGutter', 'docGrid'];
/** What is kept of the settings: how the text is laid out, not how the template was edited. */
const SETTINGS_KEPT = [
  'embedTrueTypeFonts', 'embedSystemFonts', 'saveSubsetFonts', 'mirrorMargins', 'alignBordersAndEdges', 'bordersDoNotSurroundHeader',
  'bordersDoNotSurroundFooter', 'gutterAtTop', 'defaultTabStop', 'autoHyphenation', 'consecutiveHyphenLimit', 'hyphenationZone',
  'doNotHyphenateCaps', 'defaultTableStyle', 'evenAndOddHeaders', 'characterSpacingControl', 'noLineBreaksAfter', 'noLineBreaksBefore',
  'compat', 'themeFontLang', 'clrSchemeMapping', 'decimalSymbol', 'listSeparator'
];
/** The parts docx.js writes itself: nothing of the template takes their place. */
const OWN_PARTS = [
  '[content_types].xml', '_rels/.rels', 'docprops/core.xml', 'docprops/app.xml', 'word/document.xml', 'word/styles.xml',
  'word/numbering.xml', 'word/settings.xml', 'word/_rels/document.xml.rels', 'word/_rels/numbering.xml.rels'
];

function xml(text) {
  return String(text).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

function damaged(detail) {
  return new Error(`it is damaged: ${detail}`);
}

const child = (node, name) => (node ? node.children.find(item => item.name === `w:${name}`) : undefined);
const value = (node, name = 'val') => (node ? node.attributes[`w:${name}`] : undefined);
const isOn = text => ['1', 'true', 'on'].includes(text);
const integer = text => (/^-?\d{1,9}$/.test(text || '') ? parseInt(text, 10) : null);

/** A length in twips, as Word writes it (`1440`) or as the standard also allows (`2.54cm`). */
function twips(text) {
  const match = /^(-?\d{1,9}(?:\.\d{1,9})?)(mm|cm|in|pt|pc|pi)?$/.exec(text || '');
  if (!match) return null;
  const unit = match[2] ? { mm: 1440 / 25.4, cm: 1440 / 2.54, in: 1440, pt: 20, pc: 240, pi: 240 }[match[2]] : 1;
  return Math.round(parseFloat(match[1]) * unit);
}

/** An element written again with only Word's own elements and attributes, none of which lead to another part. */
function rewrite(node) {
  const attributes = Object.entries(node.attributes)
    .filter(([name]) => name.startsWith('w:'))
    .map(([name, text]) => ` ${name}="${xml(text)}"`)
    .join('');
  const content = node.children.filter(item => item.name.startsWith('w:')).map(rewrite).join('');
  return content ? `<${node.name}${attributes}>${content}</${node.name}>` : `<${node.name}${attributes}/>`;
}

/** The parts of a package, how they are related and what they are. */
class Package {
  constructor(bytes) {
    this.zip = openZip(bytes);
    this.names = new Map(this.zip.names.map(name => [name.toLowerCase(), name]));
    this.defaults = new Map();
    this.overrides = new Map();
    const types = this.find('[Content_Types].xml');
    if (!types) throw new Error('it is not a Word document (.docx or .dotx)');
    for (const { name, attributes } of this.tree(types).children) {
      const type = attributes.ContentType || '';
      if (/(?:^|:)Default$/.test(name)) this.defaults.set((attributes.Extension || '').toLowerCase(), type);
      else if (/(?:^|:)Override$/.test(name)) this.overrides.set((attributes.PartName || '').replace(/^\//, '').toLowerCase(), type);
    }
  }

  /** The name a part really has: names are the same whatever their case. */
  find(name) {
    return this.names.get(name.toLowerCase());
  }

  text(name) {
    const bytes = this.zip.read(name);
    const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le' : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
    try {
      return new TextDecoder(encoding, { fatal: true }).decode(bytes);
    } catch (_) {
      throw damaged(`${name} is not text`);
    }
  }

  /** Runs one of the XML readers on a part, its errors naming the part. */
  read(name, reader) {
    try {
      return reader(this.text(name));
    } catch (error) {
      throw error.message.startsWith('not well-formed') ? damaged(`${name}: ${error.message}`) : error;
    }
  }

  tree(name) {
    return this.read(name, parseXml);
  }

  contentType(name) {
    return this.overrides.get(name.toLowerCase()) || this.defaults.get(name.split('.').pop().toLowerCase());
  }

  /**
   * What a part (or, for '', the package) is related to.
   * @returns {{ id: string, type: string, target: string, external: boolean, path: string }[]} `target`
   *   as written, `path` the name in the package it leads to
   */
  relations(name) {
    const folder = name.slice(0, name.lastIndexOf('/') + 1);
    const rels = this.find(`${folder}_rels/${name.slice(folder.length)}.rels`);
    if (!rels) return [];
    return this.tree(rels).children.map(({ attributes }) => {
      const target = attributes.Target || '';
      // What Word writes for a picture it could not find.
      const external = attributes.TargetMode === 'External' || /^(?:.*\/)?NULL$/.test(target);
      const steps = [];
      if (!external) {
        for (const step of (target.startsWith('/') ? target : folder + target).split('/')) {
          if (step === '..' && !steps.length) throw damaged(`${name} leads to ${target}`);
          if (step === '..') steps.pop();
          else if (step && step !== '.') steps.push(step);
        }
      }
      return { id: attributes.Id || '', type: attributes.Type || '', target, external, path: steps.join('/') };
    });
  }

  /** The part a relation leads to, by the name it has in the package. */
  target(relation, from) {
    let name = this.find(relation.path);
    if (!name) {
      try {
        name = this.find(decodeURIComponent(relation.path));
      } catch (_) {
        // Not an encoded name: it is just not there.
      }
    }
    if (!name || /[\\:\u0000-\u001f]/.test(name)) throw damaged(`${from} needs ${relation.path}, which is not in it`);
    return name;
  }
}

class ReferenceDocx {
  constructor(bytes) {
    this.package = new Package(bytes);
    const root = this.package.relations('').find(({ type }) => type.endsWith('/officeDocument'));
    if (!root) throw new Error('it is not a Word document (.docx or .dotx)');
    if (root.type.startsWith(STRICT)) {
      throw new Error('it is saved as "Strict Open XML Document": save it in Word as "Word Document (*.docx)" or "Word Template (*.dotx)"');
    }
    this.main = this.package.target(root, 'the file');
    if (!MAIN_TYPES.test(this.package.contentType(this.main) || '')) throw new Error('it is not a Word document (.docx or .dotx)');
    this.relations = this.package.relations(this.main);

    /** Parts of the template that go into the document: `{ name, data, type }`. */
    this.parts = [];
    this.carried = new Set();
    // Ids the headers and footers use, which the text should not use again.
    this.drawingIds = new Set();
    this.bookmarkIds = new Set();
    this.usesProperties = false;

    this.readStyles();
    this.readNumbering();
    this.readSettings();
    this.readPage();
    /** What the document is related to besides what docx.js writes: `{ type, target }`. */
    this.documentRelations = [];
    for (const kind of ['theme', 'fontTable']) {
      const relation = this.related(kind);
      if (relation) this.documentRelations.push(this.carryFor(relation));
    }
    if (this.settingsXml) {
      this.parts.push({ name: 'word/settings.xml', data: this.settingsXml, type: SETTINGS_TYPE });
      this.documentRelations.push({ type: `${RELATIONS_NS}/settings`, target: 'settings.xml' });
    }
    this.readProperties();
  }

  related(kind) {
    return this.relations.find(({ type, external }) => !external && type === `${RELATIONS_NS}/${kind}`);
  }

  /** The tree of one of Word's own parts, with its text; null when the template does not have it. */
  wordPart(kind, rootName) {
    const relation = this.related(kind);
    if (!relation) return null;
    const name = this.package.target(relation, this.main);
    const root = this.package.tree(name);
    if (root.name !== `w:${rootName}` || root.attributes['xmlns:w'] !== WORD_NS) {
      throw new Error(`${name} is written in a way that is not supported: open the file in Word or LibreOffice and save it again`);
    }
    // From the root on: the declaration in front of it may name another encoding.
    return { name, root, source: this.package.text(name) };
  }

  // Parts taken over as they are --------------------------------------------------------------

  /** Takes over the part a relation of the document leads to, and returns how the new document names it. */
  carryFor(relation) {
    this.carry(this.package.target(relation, this.main), this.main);
    const sameFolder = this.main.slice(0, this.main.lastIndexOf('/') + 1) === 'word/';
    return { type: relation.type, target: sameFolder ? relation.target : `/${relation.path}` };
  }

  /** Takes over a part and all it leads to: the pictures and links of a header, the fonts of the font table. */
  carry(first, from) {
    const waiting = [[first, from]];
    while (waiting.length) {
      const [name, source] = waiting.pop();
      if (this.carried.has(name.toLowerCase())) continue;
      if (OWN_PARTS.includes(name.toLowerCase()) || name === this.main) throw damaged(`${source} leads to ${name}`);
      this.carried.add(name.toLowerCase());
      const type = this.package.contentType(name);
      if (!type) throw damaged(`${name} has no content type`);
      const relations = this.package.relations(name);
      if (/[+/]xml$/i.test(type)) this.checkPart(name, relations);
      this.parts.push({ name, data: this.package.zip.read(name), type });
      this.addRelations(name, relations);
      for (const relation of relations) if (!relation.external) waiting.push([this.package.target(relation, name), name]);
    }
  }

  addRelations(name, relations) {
    if (!relations.length) return;
    const at = name.lastIndexOf('/') + 1;
    this.parts.push({
      name: `${name.slice(0, at)}_rels/${name.slice(at)}.rels`,
      type: RELS_TYPE,
      data:
        `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">` +
        relations
          .map(({ id, type, target, external }) => `<Relationship Id="${xml(id)}" Type="${xml(type)}" Target="${xml(target)}"${external ? ' TargetMode="External"' : ''}/>`)
          .join('') +
        '</Relationships>'
    });
  }

  /** Checks that a part is well formed and that every relation it uses exists, and notes its ids. */
  checkPart(name, relations) {
    const ids = new Set(relations.map(({ id }) => id));
    const prefixes = new Set();
    this.package.read(name, text =>
      scanXml(text, element => {
        const attributes = Object.entries(element.attributes);
        for (const [key, text_] of attributes) if (text_ === RELATIONS_NS && key.startsWith('xmlns:')) prefixes.add(key.slice(6));
        for (const [key, text_] of attributes) {
          const colon = key.indexOf(':');
          if (colon > 0 && text_ && prefixes.has(key.slice(0, colon)) && !ids.has(text_)) throw damaged(`${name} uses ${text_}, which is not defined`);
        }
        if (element.name === 'wp:docPr') this.drawingIds.add(integer(element.attributes.id));
        if (element.name === 'w:bookmarkStart') this.bookmarkIds.add(integer(element.attributes['w:id']));
      })
    );
  }

  // Styles --------------------------------------------------------------------------------------

  readStyles() {
    this.styles = this.wordPart('styles', 'styles');
    if (!this.styles) throw new Error('it has no styles');
    this.byId = new Map();
    this.byName = new Map();
    this.styleNames = new Set();
    const all = this.styles.root.children.filter(node => node.name === 'w:style');
    const nodeName = node => value(child(node, 'name')) || value(node, 'styleId') || '';
    all.forEach(node => this.styleNames.add(nodeName(node).toLowerCase()));
    const nodes = all.filter(node => value(node, 'styleId'));
    const remember = (node, text) => {
      const key = `${value(node, 'type') || 'paragraph'}:${text.trim().toLowerCase()}`;
      if (text.trim() && !this.byName.has(key)) this.byName.set(key, node);
    };
    for (const node of nodes) {
      if (!this.byId.has(value(node, 'styleId'))) this.byId.set(value(node, 'styleId'), node);
      remember(node, nodeName(node));
    }
    // The other names of a style ("ACME Listing,Code Block") count too, after the names proper.
    for (const node of nodes) (value(child(node, 'aliases')) || '').split(',').forEach(alias => remember(node, alias));
    this.defaultNode = nodes.find(node => value(node, 'type') === 'paragraph' && isOn(value(node, 'default'))) || this.named(['Normal']);
    this.defaultStyle = this.defaultNode ? xml(value(this.defaultNode, 'styleId')) : null;
  }

  named(names, type = 'paragraph') {
    for (const name of names) {
      const node = this.byName.get(`${type}:${name.toLowerCase()}`);
      if (node) return node;
    }
    return null;
  }

  styleNode(role) {
    return this.named(STYLE_NAMES[role] || [], CHARACTER_STYLES.includes(role) ? 'character' : 'paragraph');
  }

  /**
   * The id, ready for XML, of the template's style for a part of the text (see STYLE_NAMES).
   * @param {string} role
   * @returns {string | null} null when the template has none
   */
  style(role) {
    const node = this.styleNode(role);
    return node ? xml(value(node, 'styleId')) : null;
  }

  /** How far from the left the text of a role starts, in twips. */
  left(role) {
    return this.indent(this.styleNode(role) || (role === 'Body' ? this.defaultNode : null)).left || 0;
  }

  /** A style and those it is based on, the nearest first. */
  chain(node) {
    const found = new Set();
    for (let next = node; next && !found.has(next); next = this.byId.get(value(child(next, 'basedOn')))) found.add(next);
    return [...found];
  }

  /** The indentation of a style, or with `[level]` of a level of a list: `{ left, hanging }`, null where it is not said. */
  indent(node, nodes = this.chain(node)) {
    const said = (...names) => {
      for (const item of nodes) {
        for (const name of names) {
          const length = twips(value(child(child(item, 'pPr'), 'ind'), name));
          if (length !== null) return length;
        }
      }
      return null;
    };
    return { left: said('left', 'start'), hanging: said('hanging') };
  }

  /** An id and a name for a style of ours that no style of the template has. */
  freeStyle(id, name) {
    const ids = new Set([...this.byId.keys()].map(key => key.toLowerCase()));
    let freeId = id;
    for (let number = 1; ids.has(freeId.toLowerCase()); number++) freeId = `Md${id}${number > 1 ? number : ''}`;
    let freeName = name;
    for (let number = 1; this.styleNames.has(freeName.toLowerCase()); number++) freeName = `${name} (Markdown${number > 1 ? ` ${number}` : ''})`;
    return { id: freeId, name: freeName };
  }

  /** The styles of the template, followed by the ones given. */
  stylesXml(added) {
    const { root, source } = this.styles;
    // A list of styles that is empty (`<w:styles/>`) has no end tag to put them before.
    if (root.inner === -1) return `${HEAD}<w:styles xmlns:w="${WORD_NS}">${added}</w:styles>`;
    return HEAD + source.slice(root.start, root.inner) + added + source.slice(root.inner);
  }

  /**
   * The style of tables: the one the template sets as its default, else one called "Table" or "Table Grid".
   * @returns {{ id: string, header: boolean } | null} `header`: whether it formats the header row
   */
  tableStyle() {
    const chosen = this.byId.get(this.defaultTable);
    const usable = chosen && value(chosen, 'type') === 'table' && (value(child(chosen, 'name')) || '').toLowerCase() !== 'normal table';
    const node = usable ? chosen : this.named(TABLE_STYLES, 'table');
    if (!node) return null;
    const header = this.chain(node).some(style => style.children.some(item => item.name === 'w:tblStylePr' && value(item, 'type') === 'firstRow'));
    return { id: xml(value(node, 'styleId')), header };
  }

  // Lists ---------------------------------------------------------------------------------------

  readNumbering() {
    this.abstractLists = new Map();
    this.lists = new Map();
    this.numbering = this.wordPart('numbering', 'numbering');
    if (this.numbering) {
      for (const node of this.numbering.root.children) {
        if (node.name === 'w:abstractNum') this.abstractLists.set(value(node, 'abstractNumId'), node);
        else if (node.name === 'w:num') this.lists.set(value(node, 'numId'), node);
      }
      // The pictures some bullets are.
      const { name } = this.numbering;
      const relations = this.package.relations(name);
      this.checkPart(name, relations);
      if (relations.length) {
        for (const relation of relations) if (!relation.external) this.carry(this.package.target(relation, name), name);
        const folder = name.slice(0, name.lastIndexOf('/') + 1);
        this.addRelations(
          'word/numbering.xml',
          relations.map(relation => (relation.external || folder === 'word/' ? relation : { ...relation, target: `/${relation.path}` }))
        );
      }
    }
    const next = ids => Math.max(0, ...[...ids].map(id => integer(id) || 0)) + 1;
    // Above the lists the styles name too: one the template does not have must not turn out to be ours.
    const named = [...this.byId.values()].map(node => value(child(child(child(node, 'pPr'), 'numPr'), 'numId')));
    this.nextListId = next([...this.lists.keys(), ...named]);
    this.nextAbstractListId = next(this.abstractLists.keys());
  }

  /** The list a paragraph style puts its paragraphs in: `{ list, abstract, level }`, or null. */
  listOf(node) {
    const said = this.chain(node).map(style => child(child(style, 'pPr'), 'numPr')).filter(Boolean);
    const withId = said.find(item => child(item, 'numId'));
    const list = withId && this.lists.get(value(child(withId, 'numId')));
    if (!list) return null;
    let abstract = this.abstractLists.get(value(child(list, 'abstractNumId')));
    // A list can be defined by a list style, which names another list.
    for (let step = 0; step < 5 && abstract && child(abstract, 'numStyleLink'); step++) {
      const linked = child(child(child(this.byId.get(value(child(abstract, 'numStyleLink'))), 'pPr'), 'numPr'), 'numId');
      const next = this.lists.get(value(linked));
      abstract = next && this.abstractLists.get(value(child(next, 'abstractNumId')));
    }
    if (!abstract) return null;
    const withLevel = said.find(item => child(item, 'ilvl'));
    const linkedLevel = abstract.children.find(item => item.name === 'w:lvl' && value(child(item, 'pStyle')) === value(node, 'styleId'));
    const level = integer(withLevel ? value(child(withLevel, 'ilvl')) : value(linkedLevel, 'ilvl')) || 0;
    return { list, abstract, level };
  }

  /**
   * How the template writes a list at some depth: its "List Bullet" or "List Number" style ("List
   * Bullet 2" for the second level, and so on), or a deeper level of the list the first one belongs to.
   * @param {boolean} ordered
   * @param {number} depth From 0
   * @returns {{ style: string | null, id?: string, level?: number, left?: number, hanging?: number, restart?: Function }}
   *   Without `id` only the style of the text is the template's. `restart(start)` is the content of
   *   a list of its own (`<w:num>`) that counts from `start`
   */
  listAt(ordered, depth) {
    const base = ordered ? 'List Number' : 'List Bullet';
    const first = this.named([base]);
    const own = depth === 0 ? first : this.named([`${base} ${depth + 1}`]);
    const styled = own || first || this.styleNode('ListText');
    const style = styled ? xml(value(styled, 'styleId')) : null;

    let found = own && this.listOf(own);
    let node = own;
    if (!found && first) {
      found = this.listOf(first);
      if (found) found = { ...found, level: found.level + depth };
      node = null;
    }
    const definition = found && found.abstract.children.find(item => item.name === 'w:lvl' && integer(value(item, 'ilvl')) === found.level);
    const format = value(child(definition, 'numFmt'));
    if (!definition || format === 'none' || (format === 'bullet') === ordered) return { style };

    // A style's own indentation goes before that of the list it is in.
    const indent = this.indent(null, [...(node ? this.chain(node) : []), definition]);
    return {
      style,
      id: xml(value(found.list, 'numId')),
      level: found.level,
      left: indent.left === null ? 360 : indent.left,
      hanging: indent.hanging === null ? 0 : indent.hanging,
      restart: start => this.restart(found, start)
    };
  }

  restart({ list, abstract, level }, start) {
    const { source } = this.numbering;
    const overrides = list.children.filter(item => item.name === 'w:lvlOverride');
    const changed = child(overrides.find(item => integer(value(item, 'ilvl')) === level), 'lvl');
    return (
      `<w:abstractNumId w:val="${xml(value(abstract, 'abstractNumId'))}"/>` +
      overrides.filter(item => integer(value(item, 'ilvl')) !== level).map(item => source.slice(item.start, item.end)).join('') +
      `<w:lvlOverride w:ilvl="${level}"><w:startOverride w:val="${start}"/>${changed ? source.slice(changed.start, changed.end) : ''}</w:lvlOverride>`
    );
  }

  /** The lists of the template with those given: Word wants every abstract list before the first list. */
  numberingXml(abstracts, lists) {
    if (!this.numbering || this.numbering.root.inner === -1) {
      return `${HEAD}<w:numbering xmlns:w="${WORD_NS}">${abstracts}${lists}</w:numbering>`;
    }
    const { root, source } = this.numbering;
    const after = root.children.find(node => node.name === 'w:numIdMacAtCleanup');
    const end = after ? after.start : root.inner;
    const firstList = root.children.find(node => node.name === 'w:num');
    const middle = firstList ? firstList.start : end;
    return HEAD + source.slice(root.start, middle) + abstracts + source.slice(middle, end) + lists + source.slice(end);
  }

  // Page and settings ---------------------------------------------------------------------------

  readSettings() {
    const settings = this.wordPart('settings', 'settings');
    if (!settings) return;
    this.defaultTable = value(child(settings.root, 'defaultTableStyle'));
    const kept = settings.root.children.filter(node =>
      SETTINGS_KEPT.includes(node.name.replace(/^w:/, '')) && (node.name !== 'w:defaultTableStyle' || this.byId.has(this.defaultTable))
    );
    this.settingsXml = `${HEAD}<w:settings xmlns:w="${WORD_NS}">${kept.map(rewrite).join('')}</w:settings>`;
  }

  /** The page of the template's last section; a header or footer it does not name is that of the section before. */
  readPage() {
    const sections = [];
    let within = 0;
    this.package.read(this.main, text => {
      let root = null;
      const isSection = ({ name }) => name === 'w:sectPr';
      scanXml(
        text,
        element => {
          if (!root) root = element;
          // A section inside another is how it was before a tracked change.
          if (isSection(element)) within += 1;
        },
        element => {
          if (isSection(element) && --within === 0) sections.push(text.slice(element.start, element.end));
        }
      );
      if (root.name !== 'w:document' || root.attributes['xmlns:w'] !== WORD_NS) {
        throw new Error(`${this.main} is written in a way that is not supported: open the file in Word or LibreOffice and save it again`);
      }
    });

    const references = new Map();
    let last = null;
    for (const section of sections) {
      last = parseXml(section);
      for (const node of last.children) {
        const kind = { 'w:headerReference': 'header', 'w:footerReference': 'footer' }[node.name];
        const type = value(node, 'type') || 'default';
        if (kind && ['default', 'first', 'even'].includes(type)) references.set(`${kind} ${type}`, { kind, type, id: node.attributes['r:id'] });
      }
    }

    /** `{ kind: 'header' | 'footer', type, relation: { type, target } }` */
    this.headers = [...references.values()].map(({ kind, type, id }) => {
      const relation = this.relations.find(item => item.id === id && !item.external);
      if (!relation) throw damaged(`${this.main} uses ${id}, which is not defined`);
      const name = this.package.target(relation, this.main);
      const carried = this.carryFor(relation);
      if (/DOCPROPERTY|extended-properties/.test(this.package.text(name))) this.usesProperties = true;
      return { kind, type, relation: carried };
    });

    /** Null when the template says nothing of its page. */
    this.page = null;
    const width = twips(value(child(last, 'pgSz'), 'w'));
    const height = twips(value(child(last, 'pgSz'), 'h'));
    const margin = name => twips(value(child(last, 'pgMar'), name));
    if (!(width > 0) || !(height > 0)) return;
    const columns = child(last, 'cols');
    const widths = columns ? columns.children.map(node => twips(value(node, 'w'))).filter(length => length > 0) : [];
    this.page = {
      width,
      height,
      margins: child(last, 'pgMar')
        ? { top: margin('top') || 0, right: margin('right') || margin('end') || 0, bottom: margin('bottom') || 0, left: margin('left') || margin('start') || 0 }
        : null,
      header: margin('header') === null ? 708 : margin('header'),
      footer: margin('footer') === null ? 708 : margin('footer'),
      gutter: margin('gutter') || 0,
      columns: columns ? Math.min(Math.max(integer(value(columns, 'num')) || 1, 1), 45) : 1,
      columnSpace: columns && twips(value(columns, 'space')) !== null ? twips(value(columns, 'space')) : 720,
      // Set when the columns are not equally wide.
      narrowestColumn: widths.length && !isOn(value(columns, 'equalWidth') || '1') ? Math.min(...widths) : null,
      rest: last.children.filter(node => SECTION_KEPT.includes(node.name.replace(/^w:/, ''))).map(rewrite).join('')
    };
  }

  /** The document properties a header or footer can show: the custom ones, and the company and manager. */
  readProperties() {
    /** Relations of the package to them: `{ type, target }`. */
    this.packageRelations = [];
    if (!this.usesProperties) return;
    for (const relation of this.package.relations('')) {
      if (relation.external) continue;
      if (relation.type.endsWith('/custom-properties')) {
        const name = this.package.target(relation, 'the file');
        this.checkPart(name, []);
        this.carried.add('docprops/custom.xml');
        this.parts.push({ name: 'docProps/custom.xml', data: this.package.zip.read(name), type: CUSTOM_TYPE });
        this.packageRelations.push({ type: relation.type, target: 'docProps/custom.xml' });
      } else if (relation.type.endsWith('/extended-properties')) {
        const name = this.package.target(relation, 'the file');
        const text = this.package.text(name);
        const shown = this.package.tree(name).children
          .filter(node => /(?:^|:)(?:Manager|Company)$/.test(node.name) && node.inner > 0 && !node.children.length)
          .map(node => {
            const local = node.name.split(':').pop();
            return `<${local}>${text.slice(node.content, node.inner)}</${local}>`;
          });
        if (!shown.length) continue;
        this.parts.push({
          name: 'docProps/app.xml',
          data: `${HEAD}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">${shown.join('')}</Properties>`,
          type: APP_TYPE
        });
        this.packageRelations.push({ type: relation.type, target: 'docProps/app.xml' });
      }
    }
  }
}

/**
 * Reads a Word template from its bytes.
 * @param {Buffer} bytes
 * @param {string} [name] What the error messages call it
 * @returns {ReferenceDocx} What markdownToDocx takes as `options.reference`
 * @throws {Error} When it is not a Word document, is damaged, protected by a password or too large
 */
function parseReferenceDocx(bytes, name = 'template') {
  try {
    // An OLE file: Word before 2007, or any Office file locked with a password.
    if (bytes.length >= 8 && bytes.readUInt32BE(0) === 0xd0cf11e0) {
      throw new Error('it is protected by a password or is an old .doc file: save it as .docx, without a password');
    }
    if (bytes.length < 4 || bytes.readUInt32LE(0) !== 0x04034b50) throw new Error('it is not a Word document (.docx or .dotx)');
    return new ReferenceDocx(bytes);
  } catch (error) {
    throw new Error(`Reference document ${name} cannot be used: ${error.message}`);
  }
}

/**
 * Reads the Word template of `--reference-docx`.
 * @param {string} file
 * @returns {ReferenceDocx}
 */
function readReferenceDocx(file) {
  const stat = fs.statSync(file, { throwIfNoEntry: false });
  if (!stat || !stat.isFile()) throw new Error(`Reference document not found: ${file}`);
  if (stat.size > MAX_FILE) throw new Error(`Reference document ${file} cannot be used: it is too large`);
  return parseReferenceDocx(fs.readFileSync(file), file);
}

module.exports = { parseReferenceDocx, readReferenceDocx };
