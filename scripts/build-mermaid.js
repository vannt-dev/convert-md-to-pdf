const path = require('path');

// extension/lib/mermaid.min.js: Mermaid 13 with its math and icons plugins and the Font Awesome
// solid icons (scripts/mermaid-entry.js), bundled by esbuild into one classic script. Mermaid 13
// draws $$TeX$$ in labels and fa: icons only through those plugins; its own mermaid.min.js has
// neither. The same input gives the same bytes, so a test rebuilds it and compares.
const OPTIONS = {
  entryPoints: [path.join(__dirname, 'mermaid-entry.js')],
  absWorkingDir: path.join(__dirname, '..'),
  bundle: true,
  minify: true,
  format: 'iife',
  platform: 'browser',
  target: 'chrome110',
  charset: 'utf8',
  // Licence comments stay, gathered at the end of the file.
  legalComments: 'eof',
  write: false
};

/** @returns {Buffer} the bundled script */
function buildMermaid() {
  const result = require('esbuild').buildSync(OPTIONS);
  return Buffer.from(result.outputFiles[0].contents);
}

module.exports = { buildMermaid };
