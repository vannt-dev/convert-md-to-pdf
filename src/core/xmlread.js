/*! SPDX-License-Identifier: MIT | Copyright (c) 2026 Van Nguyen | github.com/vannt-dev/convert-md-to-pdf */

/**
 * A small XML reader for the parts of a Word template (docx-reference.js). It reads in one pass and
 * stops at the first mistake, so its time grows with the size of the text only. A document type
 * declaration is refused, as Office files may not have one: no entities to expand, nothing to load.
 */

const MAX_DEPTH = 256;
const MAX_ELEMENTS = 5000000;
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'" };
// No name starts with "!", so a <!DOCTYPE> is no tag either.
const NAME = '[^\\s<>/="\'&!?]+';

function decode(text) {
  if (!text.includes('&')) return text;
  return text.replace(/&(#x[0-9a-fA-F]+|#\d+|\w+);/g, (whole, name) => {
    if (name[0] !== '#') return ENTITIES[name];
    const code = name[1] === 'x' ? parseInt(name.slice(2), 16) : parseInt(name.slice(1), 10);
    return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : '';
  });
}

/** Text or an attribute value with an `&` that starts no reference XML knows. */
function badReference(text) {
  return text.includes('&') && /&(?!(?:#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);)/.test(text);
}

/**
 * Goes through the elements of an XML text, in order.
 * @param {string} source
 * @param {(element: Object) => void} open Called at each start tag with `{ name, attributes, depth,
 *   start, content, end }`: attributes decoded, the root at depth 0, `start` and `end` around the tag
 * @param {(element: Object) => void} [close] Called at its end with the same object, `end` then
 *   being the end of the whole element, and its content from `content` to `inner` (-1 when it was written `<a/>`)
 * @throws {Error} When the text is not well formed
 */
function scanXml(source, open, close = () => {}) {
  const tagName = new RegExp(`<(/?)(${NAME})`, 'y');
  const attribute = new RegExp(`\\s+(${NAME})\\s*=\\s*(?:"([^"<]*)"|'([^'<]*)')`, 'y');
  const tagEnd = /\s*(\/?)>/y;
  const stack = [];
  let count = 0;
  let rootSeen = false;
  let at = source.charCodeAt(0) === 0xfeff ? 1 : 0;
  const fail = () => {
    throw new Error(`not well-formed XML near character ${at}`);
  };

  while (at < source.length) {
    let next = source.indexOf('<', at);
    if (next === -1) next = source.length;
    if (next > at) {
      const text = source.slice(at, next);
      if (badReference(text) || (!stack.length && text.trim())) fail();
      at = next;
      continue;
    }
    const skipTo = { '<!--': '-->', '<![CDATA[': ']]>', '<?': '?>' };
    const special = Object.keys(skipTo).find(mark => source.startsWith(mark, at));
    if (special) {
      const last = source.indexOf(skipTo[special], at + special.length);
      if (last === -1 || (special === '<![CDATA[' && !stack.length)) fail();
      at = last + skipTo[special].length;
      continue;
    }

    tagName.lastIndex = at;
    const tag = tagName.exec(source);
    if (!tag) fail();
    let end = tagName.lastIndex;
    const attributes = {};
    if (!tag[1]) {
      for (;;) {
        attribute.lastIndex = end;
        const match = attribute.exec(source);
        if (!match) break;
        const value = match[2] !== undefined ? match[2] : match[3];
        if (badReference(value) || Object.hasOwn(attributes, match[1])) fail();
        // Not a plain assignment: an attribute may be called __proto__.
        Object.defineProperty(attributes, match[1], { value: decode(value), enumerable: true });
        end = attribute.lastIndex;
      }
    }
    tagEnd.lastIndex = end;
    const finish = tagEnd.exec(source);
    if (!finish) fail();
    end = tagEnd.lastIndex;

    if (tag[1]) {
      const element = stack.pop();
      if (!element || element.name !== tag[2] || finish[1]) fail();
      element.inner = at;
      element.end = end;
      close(element);
    } else {
      if ((!stack.length && rootSeen) || stack.length >= MAX_DEPTH || ++count > MAX_ELEMENTS) fail();
      rootSeen = true;
      const element = { name: tag[2], attributes, depth: stack.length, start: at, content: end, end };
      open(element);
      if (finish[1]) {
        element.inner = -1;
        close(element);
      } else {
        stack.push(element);
      }
    }
    at = end;
  }
  if (stack.length || !rootSeen) fail();
}

/**
 * An XML text as a tree of its elements; text is left in `source`, between their positions.
 * @param {string} source
 * @returns {{ name: string, attributes: Object, children: Object[], start: number, content: number, inner: number, end: number }}
 */
function parseXml(source) {
  const path = [];
  let root = null;
  scanXml(
    source,
    element => {
      element.children = [];
      if (path.length) path[path.length - 1].children.push(element);
      else root = element;
      path.push(element);
    },
    () => path.pop()
  );
  return root;
}

module.exports = { parseXml, scanXml };
