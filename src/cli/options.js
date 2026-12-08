/*! SPDX-License-Identifier: MIT | Copyright (c) 2026 Van Nguyen | github.com/vannt-dev/convert-md-to-pdf */
/**
 * Command line helpers for options whose value could be mistaken for an input file.
 */
const fs = require('fs');
const { InvalidArgumentError } = require('commander');

const PAGE_NUMBER_STYLES = ['full', 'simple'];
const A11Y_MODES = ['report', 'strict'];
const INPUT_FILE = /\.(md|markdown|txt)$/i;

/**
 * Flags that take an optional value: the values read as theirs, and the value given when none
 * follows. Only a known value is read, so in `--page-numbers README.md` or `--a11y README.md`
 * the file stays an input.
 */
const OPTIONAL_VALUES = {
  '--page-numbers': { values: PAGE_NUMBER_STYLES, fallback: 'full' },
  '--a11y': { values: A11Y_MODES, fallback: 'report' }
};

/**
 * Writes the flags with an optional value as `--flag=value`, so that commander never takes an
 * input file for their value.
 * @param {string[]} argv process.argv
 * @returns {string[]}
 */
function normalizeOptionalValueArgs(argv) {
  const out = [];
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--') {
      out.push(...argv.slice(i));
      break;
    }
    const flag = OPTIONAL_VALUES[arg];
    if (flag) {
      const next = argv[i + 1];
      if (next !== undefined && flag.values.includes(next.toLowerCase())) {
        out.push(`${arg}=${next.toLowerCase()}`);
        i++;
      } else {
        out.push(`${arg}=${flag.fallback}`);
      }
      continue;
    }
    out.push(arg);
  }
  return out;
}

/**
 * `--page-numbers` takes an optional style (see normalizeOptionalValueArgs).
 * @param {string[]} argv process.argv
 * @returns {string[]}
 */
const normalizePageNumbersArgs = normalizeOptionalValueArgs;

/**
 * Value check for `--header <text>` and `--footer <text>`. An empty string turns them off.
 * A value that names an existing Markdown file is refused: it is almost always an input file
 * that followed the flag, as in `md2pdf --header README.md`.
 * @param {string} value
 * @returns {string}
 */
function parseMarginText(value) {
  if (INPUT_FILE.test(value) && fs.existsSync(value) && fs.statSync(value).isFile()) {
    throw new InvalidArgumentError(
      `"${value}" is an input file, not header/footer text. Give the text right after the flag, ` +
        `e.g. --header "{title}" ${value}`
    );
  }
  return value;
}

module.exports = {
  A11Y_MODES,
  PAGE_NUMBER_STYLES,
  normalizeOptionalValueArgs,
  normalizePageNumbersArgs,
  parseMarginText
};
