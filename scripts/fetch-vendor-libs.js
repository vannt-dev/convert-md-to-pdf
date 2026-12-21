const fs = require('fs');
const path = require('path');

// The extension ships the browser builds of its libraries, copied from node_modules so the
// versions are the ones in package.json (devDependencies, pinned) and nothing is downloaded.
// Tests check that the copies match node_modules and that the CLI loads the same versions.
const root = path.join(__dirname, '..');
const libDir = path.join(root, 'extension', 'lib');
const fontDir = path.join(libDir, 'fonts');
const modules = path.join(root, 'node_modules');

// [source in node_modules, file name in extension/lib]
// marked 16 moved its browser build from marked.min.js to lib/marked.umd.js.
const FILES = [
  ['marked/lib/marked.umd.js', 'marked.min.js'],
  ['katex/dist/katex.min.js', 'katex.min.js'],
  ['katex/dist/katex.min.css', 'katex.min.css'],
  // mermaid.min.js is not a copy: it is built with the math and icons plugins, see below.
  // Mind maps (```markmap): markmap-view's browser build, which needs d3 loaded before it.
  ['d3/dist/d3.min.js', 'd3.min.js'],
  ['markmap-view/dist/browser/index.js', 'markmap-view.js'],
  ['@highlightjs/cdn-assets/highlight.min.js', 'highlight.min.js']
];

function version(name) {
  return JSON.parse(fs.readFileSync(path.join(modules, name, 'package.json'), 'utf8')).version;
}

const missing = FILES.map(([src]) => src).filter((src) => !fs.existsSync(path.join(modules, src)));
if (missing.length) {
  console.error(`✖ Not found in node_modules: ${missing.join(', ')}. Run npm install first.`);
  process.exit(1);
}

fs.mkdirSync(libDir, { recursive: true });
for (const [src, dest] of FILES) {
  fs.copyFileSync(path.join(modules, src), path.join(libDir, dest));
  const name = src.startsWith('@') ? src.split('/').slice(0, 2).join('/') : src.split('/')[0];
  console.log(`✔ ${dest} (${name} v${version(name)})`);
}

// Mermaid with its math and icons plugins and the Font Awesome solid icons, in one script.
fs.writeFileSync(path.join(libDir, 'mermaid.min.js'), require('./build-mermaid').buildMermaid());
console.log(`✔ mermaid.min.js (mermaid v${version('mermaid')}, @mermaid-js/plugin-math v${version('@mermaid-js/plugin-math')}, @mermaid-js/plugin-icons v${version('@mermaid-js/plugin-icons')}, @iconify-json/fa6-solid v${version('@iconify-json/fa6-solid')})`);
// Their licences and notices: Mermaid is MIT, the math plugin bundles MathJax (Apache-2.0), the
// Font Awesome icons are CC BY 4.0.
const licenceDir = path.join(libDir, 'licenses');
fs.mkdirSync(licenceDir, { recursive: true });
for (const [src, dest] of [
  ['mermaid/LICENSE', 'mermaid.LICENSE.txt'],
  ['mermaid/THIRD_PARTY_NOTICES', 'mermaid.THIRD_PARTY_NOTICES.txt'],
  ['@mermaid-js/plugin-math/THIRD_PARTY_NOTICES', 'mermaid-plugin-math.THIRD_PARTY_NOTICES.txt']
]) {
  fs.copyFileSync(path.join(modules, src), path.join(licenceDir, dest));
}
const fa = JSON.parse(fs.readFileSync(path.join(modules, '@iconify-json/fa6-solid/info.json'), 'utf8'));
fs.writeFileSync(path.join(licenceDir, 'font-awesome-solid.LICENSE.txt'), [
  `${fa.name} icons, version ${fa.version}, by ${fa.author.name} (${fa.author.url}).`,
  `Licence: ${fa.license.title} (${fa.license.url}).`,
  'Taken from the @iconify-json/fa6-solid package and drawn by Mermaid as SVG shapes, in',
  'diagram labels such as fa:fa-car. No changes were made to the icons.',
  ''
].join('\n'));
console.log('✔ licenses/ (Mermaid, MathJax notices, Font Awesome icons)');

// KaTeX's CSS loads its fonts from fonts/ next to it. Chrome takes the first format it
// supports, so the woff2 files are enough.
fs.rmSync(fontDir, { recursive: true, force: true });
fs.mkdirSync(fontDir);
const fonts = fs.readdirSync(path.join(modules, 'katex/dist/fonts')).filter((f) => f.endsWith('.woff2'));
for (const font of fonts) {
  fs.copyFileSync(path.join(modules, 'katex/dist/fonts', font), path.join(fontDir, font));
}
console.log(`✔ fonts/ (${fonts.length} KaTeX woff2 fonts)`);

for (const shared of ['frontmatter.js', 'footnotes.js', 'citations.js', 'pagemarks.js', 'math.js', 'media.js', 'obsidian.js', 'markmap.js', 'a11y.js']) {
  fs.copyFileSync(path.join(root, 'src/core', shared), path.join(libDir, shared));
}
console.log('✔ frontmatter.js, footnotes.js, citations.js, pagemarks.js, math.js, media.js, obsidian.js, markmap.js, a11y.js (from src/core)');

// The Word export: the CLI's writer and the core modules it needs, in one script.
fs.writeFileSync(path.join(libDir, 'docx-export.js'), require('./bundle-docx').bundleDocx());
console.log('✔ docx-export.js (Word writer from src/core, scripts/bundle-docx.js)');
