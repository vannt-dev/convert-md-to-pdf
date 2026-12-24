/*! SPDX-License-Identifier: MIT | Copyright (c) 2026 Van Nguyen | github.com/vannt-dev/convert-md-to-pdf */
const { buildDocument, collectHeadings, isPortableLink, plainText } = require('./docmodel');
const { readLocalImage } = require('./images');
const { mathmlToOmml } = require('./omml');
const { createZip } = require('./zip');

/**
 * Markdown to Word (.docx), written from the document model rather than from
 * HTML: headings, lists, tables, code and quotes become real Word styles and
 * structures, which a reader can restyle, instead of formatted lookalikes.
 *
 * Mermaid diagrams and markmap mind maps become pictures and LaTeX formulas Word equations when
 * `options.media` has them drawn (see docmodel's collectMedia and mediaLookup);
 * without it a diagram is kept as its source and a formula as typed. Themes and
 * custom CSS are not carried over. Images are embedded when they are local PNG,
 * JPEG or GIF files; any other image is named with its address.
 *
 * With `options.reference` (docx-reference.js) the look is that of a Word template: its styles,
 * lists, page, header and footer. The styles below then only fill in what the template lacks.
 */

const TWIPS_PER_MM = 1440 / 25.4;
const EMU_PER_PIXEL = 9525;
const EMU_PER_TWIP = 635;
const NO_MEDIA = { diagram: () => null, mindmap: () => null, formula: () => null };
const PAGE_SIZES = { A4: [11906, 16838], LETTER: [12240, 15840], A3: [16838, 23811], LEGAL: [12240, 20160] };
const HEADING_SIZES = [36, 30, 26, 24, 22, 22];
const CODE_FONT = 'Consolas';
const OFFICE = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';

/** The paragraph styles of this tool: id, name, paragraph properties, run properties. */
const OWN_STYLES = [
  ...HEADING_SIZES.map((size, index) => [
    `Heading${index + 1}`,
    `heading ${index + 1}`,
    `<w:keepNext/><w:spacing w:before="${index === 0 ? 360 : 240}" w:after="120"/><w:outlineLvl w:val="${index}"/>`,
    `<w:b/><w:sz w:val="${size}"/><w:szCs w:val="${size}"/>`
  ]),
  ['Title', 'Title', '<w:spacing w:before="2400" w:after="240"/><w:jc w:val="center"/>', '<w:b/><w:sz w:val="56"/><w:szCs w:val="56"/>'],
  ['Subtitle', 'Subtitle', '<w:spacing w:after="480"/><w:jc w:val="center"/>', '<w:color w:val="595959"/><w:sz w:val="32"/><w:szCs w:val="32"/>'],
  ['CoverLine', 'Cover Line', '<w:jc w:val="center"/>', '<w:color w:val="595959"/>'],
  ['Quote', 'Quote', '<w:pBdr><w:left w:val="single" w:sz="18" w:space="8" w:color="BFBFBF"/></w:pBdr>', '<w:color w:val="595959"/>'],
  [
    'CodeBlock',
    'Code Block',
    '<w:spacing w:after="0" w:line="240" w:lineRule="auto"/><w:shd w:val="clear" w:color="auto" w:fill="F5F5F5"/>',
    `<w:rFonts w:ascii="${CODE_FONT}" w:hAnsi="${CODE_FONT}" w:cs="${CODE_FONT}"/><w:sz w:val="19"/><w:szCs w:val="19"/>`
  ],
  ['CodeSpacer', 'Code Spacer', '<w:spacing w:after="0" w:line="120" w:lineRule="exact"/>', '<w:sz w:val="8"/>'],
  ['Figure', 'Figure', '<w:spacing w:before="120" w:after="200"/><w:jc w:val="center"/>', ''],
  ['TableText', 'Table Text', '<w:spacing w:before="40" w:after="40"/>', ''],
  ['Rule', 'Rule', '<w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="BFBFBF"/></w:pBdr><w:spacing w:after="240"/>', ''],
  ['ContentsTitle', 'Contents Title', '<w:spacing w:before="240" w:after="120"/>', '<w:b/><w:sz w:val="28"/><w:szCs w:val="28"/>'],
  ['ContentsEntry', 'Contents Entry', '<w:spacing w:after="60"/>', '']
];

function paragraphStyle(id, name, paragraph, run, basedOn = 'Normal') {
  return (
    `<w:style w:type="paragraph" w:styleId="${id}"><w:name w:val="${name}"/>` +
    (basedOn ? `<w:basedOn w:val="${basedOn}"/>` : '') +
    `<w:qFormat/>${paragraph ? `<w:pPr>${paragraph}</w:pPr>` : ''}${run ? `<w:rPr>${run}</w:rPr>` : ''}</w:style>`
  );
}

function linkStyle(id, name) {
  return `<w:style w:type="character" w:styleId="${id}"><w:name w:val="${name}"/><w:rPr><w:color w:val="0563C1"/><w:u w:val="single"/></w:rPr></w:style>`;
}

function xml(text) {
  return String(text)
    // Characters XML 1.0 cannot carry at all.
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** `14mm 12mm 16mm 12mm` (top right bottom left, as in CSS) in twips. */
function parseMargins(margin) {
  const parts = String(margin || '').trim().split(/\s+/).map(part => {
    const match = /^([\d.]+)(mm|cm|in|pt|px)?$/.exec(part);
    if (!match) return null;
    const value = parseFloat(match[1]);
    const factor = { mm: TWIPS_PER_MM, cm: TWIPS_PER_MM * 10, in: 1440, pt: 20, px: 15 }[match[2] || 'mm'];
    return Math.round(value * factor);
  });
  if (!parts.length || parts.some(part => part === null)) return parseMargins('14mm 12mm 16mm 12mm');
  const [top, right = top, bottom = top, left = right] = parts;
  return { top, right, bottom, left };
}

function bookmarkName(id) {
  return `h_${id.replace(/[^\w]/g, '_')}`.slice(0, 40);
}

class DocxWriter {
  constructor(document, readImage, media = NO_MEDIA, reference = null) {
    this.document = document;
    this.readImage = readImage;
    this.media = media;
    this.reference = reference;
    // With a template: the styles of ours that are used all the same, by our id.
    this.ownStyles = new Map();
    // Our bullet list, and after it a list for each numbered one.
    this.bulletListId = reference ? reference.nextListId : 1;
    this.abstractListId = reference ? reference.nextAbstractListId : 1;
    this.relationships = [];
    // The files of word/media/.
    this.files = [];
    // What each numbered list is: the abstract list it follows and where it starts.
    this.orderedLists = [];
    this.bookmarks = new Map();
    this.drawingId = 0;

    this.setPage(document.settings);

    // Bookmark names are cut to Word's limit, so two long headings could collide.
    const taken = new Set();
    let bookmarkId = 0;
    for (const heading of collectHeadings(document.blocks)) {
      let name = bookmarkName(heading.id);
      for (let suffix = 2; taken.has(name); suffix++) name = `${bookmarkName(heading.id).slice(0, 36)}_${suffix}`;
      taken.add(name);
      bookmarkId = this.freeId(bookmarkId, 'bookmarkIds');
      this.bookmarks.set(heading.id, { id: bookmarkId, name });
    }
  }

  /** The page: the template's, but for what was asked for. */
  setPage({ pageSize, orientation, margin, asked }) {
    const theirs = this.reference && this.reference.page;
    const size = theirs && !asked.pageSize
      ? [theirs.width, theirs.height]
      : PAGE_SIZES[String(pageSize).toUpperCase()] || PAGE_SIZES.A4;
    const landscape = theirs && !asked.orientation ? theirs.width > theirs.height : orientation === 'landscape';
    this.page = {
      width: landscape ? Math.max(...size) : Math.min(...size),
      height: landscape ? Math.min(...size) : Math.max(...size),
      landscape
    };
    this.margins = theirs && theirs.margins && !asked.margin ? theirs.margins : parseMargins(margin);
    this.contentWidth = this.page.width - this.margins.left - this.margins.right;
    this.contentHeight = this.page.height - Math.abs(this.margins.top) - Math.abs(this.margins.bottom);
    if (theirs) {
      const text = this.contentWidth - theirs.gutter;
      const column = theirs.narrowestColumn || Math.floor((text - theirs.columnSpace * (theirs.columns - 1)) / theirs.columns);
      // At least half an inch, however little the template leaves for the text.
      this.contentWidth = Math.max(Math.min(column, text), 720);
      this.contentHeight = Math.max(this.contentHeight, 720);
    }
  }

  /** The next id after `last` that the headers and footers of the template do not use. */
  freeId(last, kind) {
    let id = last + 1;
    while (this.reference && this.reference[kind].has(id)) id += 1;
    return id;
  }

  /** The template's style for a part of the text (docx-reference.js STYLE_NAMES), or null. */
  theirStyle(role) {
    return this.reference ? this.reference.style(role) : null;
  }

  /** The id of the style for a part of the text: the template's, or else ours. */
  style(role, own = role) {
    if (!this.reference) return own;
    const theirs = this.reference.style(role);
    if (theirs) return theirs;
    if (!this.ownStyles.has(own)) {
      const known = OWN_STYLES.find(([id]) => id === own);
      this.ownStyles.set(own, this.reference.freeStyle(own, known ? known[1] : own));
    }
    return this.ownStyles.get(own).id;
  }

  relationship(type, target, external = false) {
    const id = `rId${this.relationships.length + 1}`;
    this.relationships.push({ id, type, target, external });
    return id;
  }

  runProperties(run, extra = '') {
    let properties = extra;
    // Text has one character style: that of a link goes first.
    const codeStyle = run.code && !extra ? this.theirStyle('InlineCode') : null;
    if (codeStyle) {
      properties += `<w:rStyle w:val="${codeStyle}"/>`;
    } else if (run.code) {
      properties += `<w:rFonts w:ascii="${CODE_FONT}" w:hAnsi="${CODE_FONT}" w:cs="${CODE_FONT}"/><w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/>`;
    }
    if (run.bold) properties += '<w:b/>';
    if (run.italic) properties += '<w:i/>';
    if (run.strike) properties += '<w:strike/>';
    if (run.mark) properties += '<w:highlight w:val="yellow"/>';
    if (run.sup) properties += '<w:vertAlign w:val="superscript"/>';
    else if (run.sub) properties += '<w:vertAlign w:val="subscript"/>';
    return properties ? `<w:rPr>${properties}</w:rPr>` : '';
  }

  textRun(run, extra = '') {
    // A tab or newline inside text is its own element in Word.
    const pieces = run.text.split(/(\t|\n)/).map(piece => {
      if (piece === '\t') return '<w:tab/>';
      if (piece === '\n') return '<w:br/>';
      return piece ? `<w:t xml:space="preserve">${xml(piece)}</w:t>` : '';
    });
    return `<w:r>${this.runProperties(run, extra)}${pieces.join('')}</w:r>`;
  }

  /** A formula in the text: a Word equation when it was drawn, else the text it was typed as. */
  mathRun(run, extra = '') {
    const math = this.media.formula(run.math.tex, run.math.display);
    if (!math) return this.textRun({ ...run, text: run.math.raw }, extra);
    return mathmlToOmml(math, false);
  }

  imageRun(run) {
    const image = this.readImage(run.image.src);
    if (!image || !image.size || !['png', 'jpg', 'gif'].includes(image.extension)) {
      // Not a file Word can hold: say what was there instead of dropping it silently.
      const label = run.image.alt ? `${run.image.alt} (${run.image.src})` : run.image.src;
      return this.textRun({ text: `[${label}]`, italic: true });
    }
    return this.drawing(image, run.image.alt);
  }

  /** Whether a file of word/media/ has this name: one of the template's, or one of ours. */
  takenName(name) {
    if (!this.reference) return false;
    return this.reference.carried.has(`word/media/${name}`) || this.files.some(file => file.name === name);
  }

  /** A picture in the text, at its own size or shrunk to fit the page. */
  drawing(image, description) {
    let number = this.files.length + 1;
    while (this.takenName(`image${number}.${image.extension}`)) number += 1;
    const name = `image${number}.${image.extension}`;
    this.files.push({ name, data: image.data });
    const relationshipId = this.relationship(`${OFFICE}/image`, `media/${name}`);
    let cx = image.size.width * EMU_PER_PIXEL;
    let cy = image.size.height * EMU_PER_PIXEL;
    const fit = Math.min(1, (this.contentWidth * EMU_PER_TWIP) / cx, (this.contentHeight * EMU_PER_TWIP) / cy);
    cx = Math.round(cx * fit);
    cy = Math.round(cy * fit);
    const id = (this.drawingId = this.freeId(this.drawingId, 'drawingIds'));
    // Line breaks kept, so a diagram's source reads as it was written.
    const alt = xml(description || name).replace(/\r?\n/g, '&#10;');
    return (
      '<w:r><w:drawing>' +
      `<wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/>` +
      `<wp:docPr id="${id}" name="Picture ${id}" descr="${alt}"/>` +
      '<a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">' +
      '<a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
      '<pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">' +
      `<pic:nvPicPr><pic:cNvPr id="${id}" name="${xml(name)}" descr="${alt}"/><pic:cNvPicPr/></pic:nvPicPr>` +
      `<pic:blipFill><a:blip r:embed="${relationshipId}"/><a:stretch><a:fillRect/></a:stretch></pic:blipFill>` +
      `<pic:spPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="${cx}" cy="${cy}"/></a:xfrm>` +
      '<a:prstGeom prst="rect"><a:avLst/></a:prstGeom></pic:spPr>' +
      '</pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r>'
    );
  }

  /**
   * Runs, with neighbouring runs of one link wrapped in a single hyperlink.
   * @param {Object[]} runs
   * @param {string} [align] Set when the runs are all their paragraph holds, and how it is aligned
   */
  runs(runs, align) {
    const only = runs.length === 1 && runs[0].math && !runs[0].href ? runs[0].math : null;
    const formula = only && align ? this.media.formula(only.tex, only.display) : null;
    // Word shows a formula that is all its paragraph holds as an equation of its own, centred;
    // said so, it keeps the place the text would have.
    if (formula) return mathmlToOmml(formula, true, align);
    let output = '';
    const linkStyleRun = runs.some(run => run.href) ? `<w:rStyle w:val="${this.style('Hyperlink')}"/>` : '';
    for (let index = 0; index < runs.length; ) {
      const href = runs[index].href;
      let end = index;
      while (end < runs.length && runs[end].href === href) end += 1;
      const group = runs.slice(index, end);
      const body = group
        .map(run => {
          if (run.lineBreak) return '<w:r><w:br/></w:r>';
          if (run.image) return this.imageRun(run);
          if (run.math) return this.mathRun(run, href ? linkStyleRun : '');
          return this.textRun(run, href ? linkStyleRun : '');
        })
        .join('');
      if (!href) {
        output += body;
      } else if (href[0] === '#') {
        const bookmark = this.bookmarks.get(decodeURIComponentSafe(href.slice(1)));
        output += bookmark ? `<w:hyperlink w:anchor="${xml(bookmark.name)}" w:history="1">${body}</w:hyperlink>` : body;
      } else if (!isPortableLink(href)) {
        // A path to a file next to the Markdown leads nowhere from a Word document.
        output += body;
      } else {
        const id = this.relationship(`${OFFICE}/hyperlink`, href, true);
        output += `<w:hyperlink r:id="${id}" w:history="1">${body}</w:hyperlink>`;
      }
      index = end;
    }
    return output;
  }

  paragraph(content, { style, indent, numbering, bookmark, joined, align } = {}) {
    let properties = '';
    if (style) properties += `<w:pStyle w:val="${style}"/>`;
    if (numbering) properties += `<w:numPr><w:ilvl w:val="${numbering.level}"/><w:numId w:val="${numbering.id}"/></w:numPr>`;
    if (indent) properties += `<w:ind w:left="${indent.left}"${indent.hanging ? ` w:hanging="${indent.hanging}"` : ''}/>`;
    // No space between this paragraph and its neighbours of the same style.
    if (joined) properties += '<w:contextualSpacing/>';
    if (align) properties += `<w:jc w:val="${align}"/>`;
    const mark = bookmark
      ? `<w:bookmarkStart w:id="${bookmark.id}" w:name="${xml(bookmark.name)}"/><w:bookmarkEnd w:id="${bookmark.id}"/>`
      : '';
    return `<w:p>${properties ? `<w:pPr>${properties}</w:pPr>` : ''}${mark}${content}</w:p>`;
  }

  /**
   * @param {Object[]} blocks
   * @param {{ quote: number, list: number, left: number, origin: number, numbering: Object | null }} context
   *   How deep in quotes and lists the blocks are, how far from the left that is, and where the
   *   outermost list started; `numbering` is set for the first paragraph of a list item only,
   *   which is the one that carries the marker.
   */
  blocks(blocks, context = { quote: 0, list: -1, left: this.reference ? this.reference.left('Body') : 0, origin: 0, numbering: null }) {
    let output = '';
    let numbering = context.numbering;
    const topLevel = context.quote === 0 && context.list === -1;
    // At the top the styles say where text starts; in quotes and lists it is counted.
    const plainIndent = topLevel ? undefined : { left: context.left };
    const quoteStyle = this.theirStyle('Quote');
    const takeNumbering = () => {
      const current = numbering;
      numbering = null;
      return current;
    };

    for (const block of blocks) {
      switch (block.type) {
        case 'heading': {
          output += this.paragraph(this.runs(block.runs), {
            style: this.style(`Heading${Math.min(block.depth, 6)}`),
            indent: plainIndent,
            bookmark: this.bookmarks.get(block.id)
          });
          break;
        }
        case 'paragraph': {
          const marker = takeNumbering();
          const prefix = marker && marker.checkbox ? this.textRun({ text: `${marker.checkbox} ` }) : '';
          const textStyle = (marker && marker.style) || this.theirStyle('Body') || undefined;
          // The template's quote is indented as its style says, unless it is inside something else.
          const plainQuote = quoteStyle && context.quote === 1 && context.list === -1;
          output += this.paragraph(prefix + this.runs(block.runs, prefix ? undefined : 'left'), {
            style: context.quote > 0 ? this.style('Quote') : textStyle,
            numbering: marker ? { id: marker.id, level: marker.level } : undefined,
            indent: marker ? { left: context.left, hanging: marker.hanging } : plainQuote ? undefined : plainIndent,
            // Word's own Quote style is centred, which does not suit a list.
            align: quoteStyle && context.quote > 0 && context.list >= 0 ? 'left' : undefined
          });
          break;
        }
        case 'code': {
          const lines = block.text.replace(/\t/g, '    ').split(/\r?\n/);
          const style = this.style('CodeBlock');
          // Each line is a paragraph, which a style of the template may set apart from the next.
          const joined = Boolean(this.theirStyle('CodeBlock'));
          for (const line of lines) {
            output += this.paragraph(line ? `<w:r><w:t xml:space="preserve">${xml(line)}</w:t></w:r>` : '', {
              style,
              indent: plainIndent,
              joined
            });
          }
          // Two code blocks in a row would otherwise merge into one shaded box.
          output += this.paragraph('', { style: this.style('CodeSpacer') });
          break;
        }
        case 'diagram':
        case 'mindmap': {
          const mindmap = block.type === 'mindmap';
          // A lookup made before mind maps were drawn has no `mindmap`.
          const image = mindmap ? (this.media.mindmap ? this.media.mindmap(block.text) : null) : this.media.diagram(block.text);
          if (!image) {
            output += this.blocks([{ type: 'code', lang: mindmap ? 'markmap' : 'mermaid', text: block.text }], { ...context, numbering: null });
            break;
          }
          // The description is the diagram's source: what a screen reader can tell of it.
          output += this.paragraph(this.drawing(image, block.text.trim()), { style: this.style('Figure'), indent: plainIndent });
          break;
        }
        case 'math': {
          const math = this.media.formula(block.tex, true);
          output += math
            ? this.paragraph(mathmlToOmml(math, true), { indent: plainIndent })
            : this.paragraph(this.textRun({ text: block.raw }), { indent: plainIndent });
          break;
        }
        case 'quote':
          output += this.blocks(block.blocks, {
            ...context,
            quote: context.quote + 1,
            left: quoteStyle && topLevel ? this.reference.left('Quote') : context.left + 360,
            numbering: null
          });
          break;
        case 'list': {
          const level = Math.min(context.list + 1, 8);
          const { left, origin, ...marker } = this.listMarker(block, level, context);
          for (const item of block.items) {
            const checkbox = item.checked === null ? null : item.checked ? '☑' : '☐';
            const content = item.blocks.length ? item.blocks : [{ type: 'paragraph', runs: [] }];
            // An item that opens with something other than text still needs a line for its marker.
            const lead = content[0].type === 'paragraph' ? [] : [{ type: 'paragraph', runs: [] }];
            output += this.blocks([...lead, ...content], {
              quote: context.quote,
              list: level,
              left,
              origin,
              numbering: { ...marker, checkbox }
            });
          }
          break;
        }
        case 'table':
          output += this.table(block);
          break;
        case 'rule':
          output += this.paragraph('', { style: this.style('Rule') });
          break;
        case 'pageBreak':
          output += '<w:p><w:r><w:br w:type="page"/></w:r></w:p>';
          break;
        default:
          break;
      }
    }
    return output;
  }

  /**
   * How the items of a list are marked and indented: as in the template where it has such a list,
   * else our own way.
   * @returns {{ id: number | string, level: number, left: number, hanging: number, origin: number, style?: string }}
   */
  listMarker(block, level, context) {
    const theirs = this.reference ? this.reference.listAt(block.ordered, level) : {};
    // The template counts from the edge of the text, a list in a quote from the quote.
    const origin = context.list === -1 && context.quote > 0 ? context.left : context.origin;
    const newList = content => {
      this.orderedLists.push(content);
      return this.bulletListId + this.orderedLists.length;
    };
    if (theirs.id) {
      const left = theirs.left + origin;
      return {
        style: theirs.style,
        id: block.ordered ? newList(theirs.restart(block.start)) : theirs.id,
        level: theirs.level,
        // A level always starts further in than the one around it.
        left: context.list === -1 || left > context.left ? left : context.left + 360,
        hanging: theirs.hanging,
        origin
      };
    }
    // One list per ordered list, so each starts where its Markdown says.
    const restart =
      `<w:abstractNumId w:val="${this.abstractListId + 1}"/>` +
      `<w:lvlOverride w:ilvl="${level}"><w:startOverride w:val="${block.start}"/></w:lvlOverride>`;
    return {
      style: theirs.style,
      id: block.ordered ? newList(restart) : this.bulletListId,
      level,
      left: context.left + (context.list < 8 ? 720 : 0),
      hanging: 360,
      origin
    };
  }

  table(block) {
    const columns = Math.max(block.header.length, 1);
    const width = Math.floor(this.contentWidth / columns);
    const style = this.reference ? this.reference.tableStyle() : null;
    const textStyle = this.style('TableText');
    const border = name => `<w:${name} w:val="single" w:sz="4" w:space="0" w:color="BFBFBF"/>`;
    const cell = (source, header) => {
      const align = { center: 'center', right: 'right' }[source.align];
      const runs = header && !(style && style.header) ? source.runs.map(run => (run.text !== undefined ? { ...run, bold: true } : run)) : source.runs;
      return (
        `<w:tc><w:tcPr><w:tcW w:w="${width}" w:type="dxa"/>` +
        (header && !style ? '<w:shd w:val="clear" w:color="auto" w:fill="F2F2F2"/>' : '') +
        `</w:tcPr><w:p><w:pPr><w:pStyle w:val="${textStyle}"/>${align ? `<w:jc w:val="${align}"/>` : ''}</w:pPr>` +
        `${this.runs(runs, align || 'left')}</w:p></w:tc>`
      );
    };
    const row = (cells, header) =>
      `<w:tr>${header ? '<w:trPr><w:tblHeader/></w:trPr>' : ''}${cells.map(source => cell(source, header)).join('')}</w:tr>`;
    const look = style
      ? `<w:tblStyle w:val="${style.id}"/><w:tblW w:w="0" w:type="auto"/>` +
        '<w:tblLook w:val="0420" w:firstRow="1" w:lastRow="0" w:firstColumn="0" w:lastColumn="0" w:noHBand="0" w:noVBand="1"/>'
      : '<w:tblW w:w="0" w:type="auto"/><w:tblBorders>' +
        ['top', 'left', 'bottom', 'right', 'insideH', 'insideV'].map(border).join('') +
        '</w:tblBorders><w:tblCellMar><w:left w:w="100" w:type="dxa"/><w:right w:w="100" w:type="dxa"/></w:tblCellMar>';
    return (
      `<w:tbl><w:tblPr>${look}</w:tblPr>` +
      `<w:tblGrid>${`<w:gridCol w:w="${width}"/>`.repeat(columns)}</w:tblGrid>` +
      row(block.header, true) +
      block.rows.map(cells => row(cells, false)).join('') +
      '</w:tbl>' +
      // Word needs a paragraph between a table and whatever follows it.
      this.paragraph('', { style: this.style('CodeSpacer') })
    );
  }

  cover() {
    const { meta } = this.document;
    let output = this.paragraph(this.textRun({ text: meta.title }), { style: this.style('Title') });
    if (meta.subtitle) output += this.paragraph(this.textRun({ text: meta.subtitle }), { style: this.style('Subtitle') });
    for (const [line, role] of [[meta.author, 'CoverAuthor'], [meta.date, 'CoverDate']]) {
      if (line) output += this.paragraph(this.textRun({ text: String(line) }), { style: this.style(role, 'CoverLine') });
    }
    return `${output}<w:p><w:r><w:br w:type="page"/></w:r></w:p>`;
  }

  contents() {
    const headings = collectHeadings(this.document.blocks).filter(heading => heading.depth <= 3);
    if (!headings.length) return '';
    let output = this.paragraph(this.textRun({ text: 'Table of Contents' }), { style: this.style('ContentsTitle') });
    for (const heading of headings) {
      const run = { text: plainText(heading.runs), href: `#${heading.id}` };
      const role = `Contents${heading.depth}`;
      output += this.paragraph(this.runs([run]), {
        style: this.style(role, 'ContentsEntry'),
        indent: this.theirStyle(role) ? undefined : { left: (heading.depth - 1) * 360 }
      });
    }
    return output;
  }

  documentXml() {
    const { settings, blocks } = this.document;
    let body = this.blocks(blocks);
    if (settings.toc) {
      // After the title when the document opens with one, as in the PDF.
      const contents = this.contents();
      const titleEnd = blocks[0] && blocks[0].type === 'heading' && blocks[0].depth === 1 ? body.indexOf('</w:p>') + 6 : 0;
      body = body.slice(0, titleEnd) + contents + body.slice(titleEnd);
    }
    if (settings.cover) body = this.cover() + body;
    const { page, margins } = this;
    const theirs = (this.reference && this.reference.page) || { header: 708, footer: 708, gutter: 0, rest: '' };
    const references = (this.reference ? this.reference.headers : [])
      .map(({ kind, type, relation }) => `<w:${kind}Reference w:type="${type}" r:id="${this.relationship(relation.type, relation.target)}"/>`)
      .join('');
    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" ' +
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" ' +
      'xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" ' +
      'xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math">' +
      `<w:body>${body}<w:sectPr>${references}` +
      `<w:pgSz w:w="${page.width}" w:h="${page.height}"${page.landscape ? ' w:orient="landscape"' : ''}/>` +
      `<w:pgMar w:top="${margins.top}" w:right="${margins.right}" w:bottom="${margins.bottom}" w:left="${margins.left}" w:header="${theirs.header}" w:footer="${theirs.footer}" w:gutter="${theirs.gutter}"/>` +
      `${theirs.rest}</w:sectPr></w:body></w:document>`
    );
  }

  stylesXml() {
    if (this.reference) {
      const base = this.reference.defaultStyle;
      return this.reference.stylesXml(
        [...this.ownStyles]
          .map(([own, { id, name }]) => {
            const known = OWN_STYLES.find(([ownId]) => ownId === own);
            return known ? paragraphStyle(id, name, known[2], known[3], base) : linkStyle(id, name);
          })
          .join('')
      );
    }
    // Inter, the default of the PDF output, is rarely installed where Word runs, and Word
    // would put a serif face in its place. A font that was asked for is used as named.
    const chosen = this.document.settings.font;
    const font = xml(!chosen || chosen === 'Inter' ? 'Calibri' : chosen);
    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">' +
      `<w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="${font}" w:hAnsi="${font}" w:cs="${font}"/>` +
      '<w:sz w:val="22"/><w:szCs w:val="22"/></w:rPr></w:rPrDefault>' +
      '<w:pPrDefault><w:pPr><w:spacing w:after="160" w:line="276" w:lineRule="auto"/></w:pPr></w:pPrDefault></w:docDefaults>' +
      '<w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/><w:qFormat/></w:style>' +
      OWN_STYLES.map(style => paragraphStyle(...style)).join('') +
      linkStyle('Hyperlink', 'Hyperlink') +
      '</w:styles>'
    );
  }

  numberingXml() {
    const bullets = ['•', '◦', '▪'];
    const formats = ['decimal', 'lowerLetter', 'lowerRoman'];
    const level = (index, format, text) =>
      `<w:lvl w:ilvl="${index}"><w:start w:val="1"/><w:numFmt w:val="${format}"/><w:lvlText w:val="${text}"/>` +
      `<w:lvlJc w:val="left"/><w:pPr><w:ind w:left="${(index + 1) * 720}" w:hanging="360"/></w:pPr></w:lvl>`;
    const levels = make => Array.from({ length: 9 }, (_, index) => make(index)).join('');
    const abstract = (id, make) =>
      `<w:abstractNum w:abstractNumId="${id}"><w:multiLevelType w:val="hybridMultilevel"/>${levels(make)}</w:abstractNum>`;
    const abstracts =
      abstract(this.abstractListId, index => level(index, 'bullet', bullets[index % 3])) +
      abstract(this.abstractListId + 1, index => level(index, formats[index % 3], `%${index + 1}.`));
    const lists =
      `<w:num w:numId="${this.bulletListId}"><w:abstractNumId w:val="${this.abstractListId}"/></w:num>` +
      this.orderedLists.map((content, index) => `<w:num w:numId="${this.bulletListId + 1 + index}">${content}</w:num>`).join('');
    if (this.reference) return this.reference.numberingXml(abstracts, lists);
    return (
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      `<w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${abstracts}${lists}</w:numbering>`
    );
  }

  entries() {
    const { meta } = this.document;
    // The body first: it is what registers images, links and lists.
    const documentXml = this.documentXml();
    const numberingXml = this.numberingXml();
    this.relationship(`${OFFICE}/styles`, 'styles.xml');
    this.relationship(`${OFFICE}/numbering`, 'numbering.xml');
    const { parts, documentRelations, packageRelations } = this.reference || { parts: [], documentRelations: [], packageRelations: [] };
    documentRelations.forEach(({ type, target }) => this.relationship(type, target));

    const extensions = [...new Set(this.files.map(file => file.name.split('.').pop()))];
    const imageTypes = { png: 'image/png', jpg: 'image/jpeg', gif: 'image/gif' };
    const contentTypes =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      extensions.map(extension => `<Default Extension="${extension}" ContentType="${imageTypes[extension]}"/>`).join('') +
      '<Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>' +
      '<Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>' +
      '<Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/>' +
      '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/>' +
      parts
        .filter(({ name }) => !name.endsWith('.rels'))
        .map(({ name, type }) => `<Override PartName="/${xml(/%[0-9A-Fa-f]{2}/.test(name) ? name : encodeURI(name))}" ContentType="${xml(type)}"/>`)
        .join('') +
      '</Types>';
    const packageRels =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/>' +
      packageRelations.map(({ type, target }, index) => `<Relationship Id="rId${index + 3}" Type="${xml(type)}" Target="${target}"/>`).join('') +
      '</Relationships>';
    const documentRels =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      this.relationships
        .map(
          relation =>
            `<Relationship Id="${relation.id}" Type="${xml(relation.type)}" Target="${xml(relation.target)}"${relation.external ? ' TargetMode="External"' : ''}/>`
        )
        .join('') +
      '</Relationships>';
    const core =
      '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" ' +
      'xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" ' +
      'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
      `<dc:title>${xml(meta.title)}</dc:title>${meta.author ? `<dc:creator>${xml(meta.author)}</dc:creator>` : ''}` +
      '</cp:coreProperties>';

    return [
      { name: '[Content_Types].xml', data: contentTypes },
      { name: '_rels/.rels', data: packageRels },
      { name: 'docProps/core.xml', data: core },
      { name: 'word/document.xml', data: documentXml },
      { name: 'word/styles.xml', data: this.stylesXml() },
      { name: 'word/numbering.xml', data: numberingXml },
      { name: 'word/_rels/document.xml.rels', data: documentRels },
      ...parts.map(({ name, data }) => ({ name, data })),
      ...this.files.map(file => ({ name: `word/media/${file.name}`, data: file.data, store: true }))
    ];
  }
}

function decodeURIComponentSafe(value) {
  try {
    return decodeURIComponent(value);
  } catch (_) {
    return value;
  }
}

/**
 * The files of a .docx package, in the order they are zipped.
 * @param {string} rawMarkdown
 * @param {Object} [options] The converter's options, plus `baseDir`: the folder images are relative to,
 *   or `readImage(src)`: how to get an image instead of reading a local file (the browser extension
 *   hands over the pictures its page has), returning what `readLocalImage` returns, or null;
 *   `media`: the diagrams and formulas drawn beforehand (docmodel's mediaLookup);
 *   and `reference`: the Word template to take the look from (docx-reference.js readReferenceDocx)
 * @returns {{ name: string, data: Uint8Array | string, store?: boolean }[]}
 */
function docxEntries(rawMarkdown, options = {}) {
  const readImage = options.readImage || (src => readLocalImage(src, options.baseDir));
  return new DocxWriter(buildDocument(rawMarkdown, options), readImage, options.media || NO_MEDIA, options.reference || null).entries();
}

/**
 * Converts Markdown to the bytes of a .docx file.
 * @param {string} rawMarkdown
 * @param {Object} [options] See docxEntries
 * @returns {Buffer}
 */
function markdownToDocx(rawMarkdown, options = {}) {
  return createZip(docxEntries(rawMarkdown, options));
}

module.exports = {
  docxEntries,
  markdownToDocx
};
