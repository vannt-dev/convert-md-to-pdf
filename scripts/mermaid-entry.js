// Entry for extension/lib/mermaid.min.js (scripts/build-mermaid.js bundles it with esbuild).
// Mermaid 13 draws $$TeX$$ in labels and fa: icons only through plugins, so the browser build
// is Mermaid with those plugins and the Font Awesome solid icons, as one classic script that
// sets the global `mermaid`, like Mermaid 12's mermaid.min.js did.
import base from 'mermaid';
import { math } from '@mermaid-js/plugin-math';
import { icons } from '@mermaid-js/plugin-icons';
import fa from '@iconify-json/fa6-solid/icons.json';

// Mermaid 12's fa: labels used Font Awesome's solid icons; fas: and far: name the same pack here.
base.registerIconPacks(['fa', 'fas'].map((name) => ({ name, loader: () => fa })));
const ready = base.registerPlugins([math, icons], { lazyLoad: false });

// Calls that draw wait for the plugins first, so a page can call mermaid.run() at once.
const wait = (fn) => async (...args) => {
  await ready;
  return fn(...args);
};
const mermaid = {
  ...base,
  render: wait(base.render),
  run: wait(base.run),
  init: wait(base.init),
  parse: wait(base.parse),
  ready: () => ready
};

globalThis.mermaid = mermaid;
