/*! SPDX-License-Identifier: MIT | Copyright (c) 2026 Van Nguyen | github.com/vannt-dev/convert-md-to-pdf */
/**
 * Front Matter Parser Utility
 *
 * Needs nothing from Node: the same file is shipped in the extension as extension/lib/frontmatter.js
 * (a test keeps the two identical), so the preview reads the front matter as the CLI does.
 */
(function (scope) {
  /**
   * Parses YAML Front Matter from Markdown raw content
   * @param {string} rawContent
   * @returns {{ data: Object, content: string }}
   */
  function parseFrontMatter(rawContent = '') {
    if (!rawContent || typeof rawContent !== 'string') {
      return { data: {}, content: '' };
    }

    const frontMatterRegex = /^---\r?\n([\s\S]*?)\r?\n---\r?\n/;
    const match = rawContent.match(frontMatterRegex);

    if (!match) {
      return { data: {}, content: rawContent };
    }

    const yamlBlock = match[1];
    const content = rawContent.slice(match[0].length);
    const data = {};

    yamlBlock.split('\n').forEach(line => {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) return;

      const colonIdx = trimmed.indexOf(':');
      if (colonIdx === -1) return;

      const key = trimmed.slice(0, colonIdx).trim();
      let val = trimmed.slice(colonIdx + 1).trim();

      // Remove quotes
      if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) {
        val = val.slice(1, -1);
      }

      // Convert booleans & numbers
      if (val.toLowerCase() === 'true') val = true;
      else if (val.toLowerCase() === 'false') val = false;
      else if (!isNaN(val) && val !== '') val = Number(val);

      data[key] = val;
    });

    return { data, content };
  }

  const api = { parseFrontMatter };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else scope.MdPdfFrontMatter = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
