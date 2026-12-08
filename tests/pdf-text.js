/**
 * The text of a PDF printed by Chrome or Edge, for tests: the content streams are inflated and
 * each font's glyph codes are read back through its ToUnicode map. Only what Chrome's PDF writer
 * (Skia) produces is understood; one line per text object.
 */
const fs = require('fs');
const zlib = require('zlib');

/**
 * @param {string} file
 * @returns {string}
 */
function pdfText(file) {
  const pdf = fs.readFileSync(file);
  const raw = pdf.toString('latin1');
  const objects = new Map();
  const OBJECT = /(\d+) 0 obj\s*([\s\S]*?)endobj/g;
  for (let match = OBJECT.exec(raw); match; match = OBJECT.exec(raw)) {
    const body = match[2];
    const streamAt = body.indexOf('stream');
    let data = null;
    if (streamAt !== -1) {
      const start = match.index + match[0].indexOf(body) + streamAt + 'stream'.length;
      const offset = raw[start] === '\r' ? start + 2 : start + 1;
      const length = Number(/\/Length (\d+)/.exec(body)[1]);
      const bytes = pdf.subarray(offset, offset + length);
      data = /\/FlateDecode/.test(body) ? zlib.inflateSync(bytes).toString('latin1') : bytes.toString('latin1');
    }
    objects.set(match[1], { dict: streamAt === -1 ? body : body.slice(0, streamAt), data });
  }

  const cmaps = new Map();
  const cmapOf = (fontId) => {
    if (cmaps.has(fontId)) return cmaps.get(fontId);
    const map = new Map();
    const ref = /\/ToUnicode (\d+) 0 R/.exec(objects.get(fontId).dict);
    const cmap = ref ? objects.get(ref[1]).data : '';
    map.width = (/begincodespacerange\s*<([0-9a-fA-F]+)>/.exec(cmap) || [null, '0000'])[1].length;
    const unicode = (hex) => String.fromCodePoint(...(hex.match(/.{4}/g) || []).map((unit) => parseInt(unit, 16)));
    for (const block of cmap.match(/beginbfchar[\s\S]*?endbfchar/g) || []) {
      for (const [, code, text] of block.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
        map.set(parseInt(code, 16), unicode(text));
      }
    }
    for (const block of cmap.match(/beginbfrange[\s\S]*?endbfrange/g) || []) {
      for (const [, low, high, first] of block.matchAll(/<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>\s*<([0-9a-fA-F]+)>/g)) {
        for (let code = parseInt(low, 16); code <= parseInt(high, 16); code++) {
          map.set(code, String.fromCodePoint(parseInt(first, 16) + code - parseInt(low, 16)));
        }
      }
    }
    cmaps.set(fontId, map);
    return map;
  };

  let text = '';
  for (const { dict } of objects.values()) {
    if (!/\/Type \/Page\b/.test(dict)) continue;
    const fontList = (/\/Font <<([^>]*)>>/.exec(dict) || [null, ''])[1];
    const fonts = new Map(Array.from(fontList.matchAll(/\/(\w+) (\d+) 0 R/g), (match) => [match[1], match[2]]));
    const contents = objects.get(/\/Contents (\d+) 0 R/.exec(dict)[1]).data;
    let font = null;
    for (const [, name, hexString, end] of contents.matchAll(/\/(\w+) [\d.]+ Tf|<([0-9a-fA-F]*)>|(ET)/g)) {
      if (name) font = fonts.get(name);
      else if (end) text += '\n';
      else if (font && hexString) {
        const map = cmapOf(font);
        for (const code of hexString.match(new RegExp(`.{${map.width}}`, 'g')) || []) {
          text += map.get(parseInt(code, 16)) || '';
        }
      }
    }
  }
  return text;
}

module.exports = { pdfText };
