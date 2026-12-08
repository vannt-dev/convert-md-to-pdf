/*! SPDX-License-Identifier: MIT | Copyright (c) 2026 Van Nguyen | github.com/vannt-dev/convert-md-to-pdf */
const fs = require('fs');
const path = require('path');
const markedLib = require('marked');
const { checkMarkdown, checkCss } = require('./a11y');

/**
 * The accessibility check of the CLI (`--a11y`): the rules of a11y.js, with each finding placed
 * at the file and line it comes from, also in `@import`-ed files and in the custom CSS file.
 * @param {string} markdown The document, with its `@import` lines already filled in
 * @param {Object} options
 * @param {string} options.file Path of the document
 * @param {{ file: string, line: number }[]} [options.origins] For each line of `markdown`, the
 *   file and line it was read from (see include.js); by default the lines of `file`
 * @param {string} [options.cssFile] Custom CSS file whose colours are checked
 * @returns {{ rule: string, file: string, line: number, message: string, hint: string }[]}
 */
function checkAccessibility(markdown, options = {}) {
  const file = options.file ? path.resolve(options.file) : path.resolve('document.md');
  const findings = checkMarkdown(markdown, { marked: markedLib }).map(({ line, ...finding }) => {
    const origin = options.origins && options.origins[line - 1];
    return { ...finding, ...(origin ? { file: origin.file, line: origin.line } : { file, line }) };
  });
  if (options.cssFile) {
    const cssFile = path.resolve(options.cssFile);
    if (fs.existsSync(cssFile)) {
      for (const finding of checkCss(fs.readFileSync(cssFile, 'utf8'))) findings.push({ ...finding, file: cssFile });
    }
  }
  return findings.map(({ rule, file: where, line, message, hint }) => ({ rule, file: where, line, message, hint }));
}

/**
 * One line per finding: `file:line: [rule] message. Fix: hint`.
 * @param {{ rule: string, file: string, line: number, message: string, hint: string }} finding
 * @returns {string}
 */
function formatA11yFinding(finding) {
  return `${finding.file}:${finding.line}: [${finding.rule}] ${finding.message}. Fix: ${finding.hint}`;
}

module.exports = {
  checkAccessibility,
  formatA11yFinding
};
