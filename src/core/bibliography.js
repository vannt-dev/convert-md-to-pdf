/*! SPDX-License-Identifier: MIT | Copyright (c) 2026 Van Nguyen | github.com/vannt-dev/convert-md-to-pdf */
/**
 * Citations for the command line: reads the BibTeX files a document names and hands them to the
 * shared citations code (citations.js, also shipped in the extension).
 */
const fs = require('fs');
const path = require('path');
const { applyCitations, citationSettings, parseBibtex } = require('./citations');

/**
 * The BibTeX files of a document: `options.bibliography` (already resolved by the caller, e.g.
 * against the current folder for --bibliography), else the front matter's `bibliography`, relative
 * to the Markdown file.
 * @param {string} markdown
 * @param {string} inputPath Absolute path of the Markdown file
 * @param {Object} [options]
 * @returns {string[]} Absolute paths
 */
function bibliographyFiles(markdown, inputPath, options = {}) {
  if (options.bibliography) return [].concat(options.bibliography).map(file => path.resolve(file));
  return citationSettings(markdown).bibliography.map(file => path.resolve(path.dirname(inputPath), file));
}

/**
 * Replaces the citations of a document from the BibTeX files it names. Without one the Markdown
 * comes back unchanged.
 * @param {string} markdown
 * @param {string} inputPath Absolute path of the Markdown file
 * @param {Object} [options] `bibliography` (path or paths), `citationStyle`
 * @returns {{ markdown: string, warnings: string[], files: string[] }}
 * @throws {Error} When a named file does not exist
 */
function applyBibliography(markdown, inputPath, options = {}) {
  const files = bibliographyFiles(markdown, inputPath, options);
  if (!files.length) return { markdown, warnings: [], files };
  const entries = new Map();
  const warnings = [];
  for (const file of files) {
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
      throw new Error(`Bibliography file not found: ${file}`);
    }
    const parsed = parseBibtex(fs.readFileSync(file, 'utf8'), { file });
    warnings.push(...parsed.warnings);
    // With several files, the first one that has a key wins.
    for (const [key, entry] of parsed.entries) if (!entries.has(key)) entries.set(key, entry);
  }
  const result = applyCitations(markdown, { entries, style: options.citationStyle });
  return { markdown: result.markdown, warnings: [...warnings, ...result.warnings], files };
}

module.exports = { applyBibliography, bibliographyFiles };
