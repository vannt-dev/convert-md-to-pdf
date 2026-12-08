/*! SPDX-License-Identifier: MIT | Copyright (c) 2026 Van Nguyen | github.com/vannt-dev/convert-md-to-pdf */
document.addEventListener('DOMContentLoaded', () => {
  const contentEl = document.getElementById('content');
  const themeSelect = document.getElementById('preview-theme');
  const fontSelect = document.getElementById('preview-font');
  const pageSizeSelect = document.getElementById('preview-size');
  const btnPrint = document.getElementById('btn-trigger-print');
  const themeStyleEl = document.getElementById('theme-style');

  chrome.storage.local.get(['pendingMarkdown', 'pendingTitle', 'pendingOptions', 'pendingBibliography', 'pendingBibliographyName'], (data) => {
    if (!data.pendingMarkdown) {
      contentEl.innerHTML = '<p style="padding:20px; color:#64748b;">No pending document found. Please open from extension popup.</p>';
      return;
    }

    const markdownText = data.pendingMarkdown;
    const title = data.pendingTitle || 'Document';
    const options = data.pendingOptions || {};
    // Citations ([@key]) from the .bib picked in the popup (lib/citations.js, as in the CLI): what is
    // shown, printed and exported. The accessibility check reads the Markdown as written.
    const documentMarkdown = citeDocument(markdownText, data.pendingBibliography, data.pendingBibliographyName);
    // The front matter sets the document up and is not shown (lib/frontmatter.js, as in the CLI):
    // its title (else the file's name) and its language (else en) go to the page, and so to the
    // printed PDF and the HTML download. The Word export reads it from the Markdown itself.
    const frontMatter = typeof MdPdfFrontMatter !== 'undefined'
      ? MdPdfFrontMatter.parseFrontMatter(documentMarkdown)
      : { data: {}, content: documentMarkdown };
    const bodyMarkdown = frontMatter.content;
    const language = String(frontMatter.data.lang || frontMatter.data.language || 'en');

    document.title = String(frontMatter.data.title || title);
    document.documentElement.lang = language;

    if (options.theme) themeSelect.value = options.theme;
    if (options.font && fontSelect) fontSelect.value = options.font;
    if (options.pageSize) pageSizeSelect.value = options.pageSize;

    // Apply theme CSS & render
    renderDocument(bodyMarkdown, options);

    // Event listeners
    themeSelect.addEventListener('change', () => {
      options.theme = themeSelect.value;
      renderDocument(bodyMarkdown, options);
    });

    if (fontSelect) {
      fontSelect.addEventListener('change', () => {
        options.font = fontSelect.value;
        renderDocument(bodyMarkdown, options);
      });
    }

    pageSizeSelect.addEventListener('change', () => {
      options.pageSize = pageSizeSelect.value;
      renderDocument(bodyMarkdown, options);
    });

    const btnDownloadHtml = document.getElementById('btn-download-html');
    if (btnDownloadHtml) {
      btnDownloadHtml.addEventListener('click', () => {
        const fullHtml = '<!DOCTYPE html>\n<html lang="' + escapeHtml(language) + '">\n<head>\n<meta charset="UTF-8">\n<title>' +
          escapeHtml(document.title) + '</title>\n<style>\n' +
          themeStyleEl.textContent + 
          '\n</style>\n</head>\n<body>\n' + 
          contentEl.innerHTML + 
          '\n</body>\n</html>';
        downloadFile(new Blob([fullHtml], { type: 'text/html;charset=utf-8' }), title, 'html');
      });
    }

    // Word is written from the Markdown by the CLI's own writer (lib/docx-export.js), not from the
    // preview: real headings, lists and tables. Diagrams and mind maps become pictures and formulas
    // Word equations, drawn here with the bundled Mermaid, markmap-view and KaTeX (lib/media.js);
    // the theme stays behind.
    const btnDownloadDocx = document.getElementById('btn-download-docx');
    if (btnDownloadDocx) {
      btnDownloadDocx.addEventListener('click', async () => {
        btnDownloadDocx.disabled = true;
        try {
          const images = await collectImages();
          const exportOptions = {
            font: options.font,
            pageSize: options.pageSize,
            toc: !!options.toc,
            cover: !!options.cover,
            mermaid: options.mermaid !== false && typeof mermaid !== 'undefined',
            markmap: options.markmap !== false && typeof markmap !== 'undefined',
            katex: options.katex !== false && typeof katex !== 'undefined',
            obsidian: options.obsidian !== false
          };
          const jobs = MdPdfDocx.mediaJobs(documentMarkdown, exportOptions);
          const drawn = await MdPdfMedia.renderMedia(jobs, {
            mermaid: typeof mermaid !== 'undefined' ? mermaid : null,
            markmap: typeof markmap !== 'undefined' ? markmap : null,
            katex: typeof katex !== 'undefined' ? katex : null
          });
          const bytes = await MdPdfDocx.exportDocx(documentMarkdown, {
            ...exportOptions,
            media: MdPdfDocx.mediaLookup(jobs, drawn),
            readImage: (src) => images.get(src) || images.get(encodeURI(src).replace(/%25/g, '%')) || null
          });
          const type = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
          downloadFile(new Blob([bytes], { type }), title, 'docx');
        } catch (err) {
          console.error('Word export error:', err);
          alert('Could not write the Word document: ' + err.message);
        } finally {
          btnDownloadDocx.disabled = false;
        }
      });
    }

    btnPrint.addEventListener('click', () => {
      window.print();
    });

    // Accessibility check: the CLI's --a11y rules (lib/a11y.js), on the Markdown and the custom CSS.
    const btnA11y = document.getElementById('btn-a11y');
    const a11yPanel = document.getElementById('a11y-panel');
    if (btnA11y && a11yPanel && typeof MdPdfA11y !== 'undefined') {
      btnA11y.addEventListener('click', () => {
        const findings = [
          ...MdPdfA11y.checkMarkdown(markdownText, { marked }).map((finding) => ({ ...finding, where: 'Line' })),
          ...MdPdfA11y.checkCss(options.customCss || '').map((finding) => ({ ...finding, where: 'Custom CSS line' }))
        ];
        showA11yFindings(findings);
      });
      document.getElementById('btn-a11y-close').addEventListener('click', () => {
        a11yPanel.hidden = true;
      });
    }
  });

  // The Markdown with its citations, from the BibTeX text picked in the popup. Problems are listed
  // above the document; a document that names a .bib nobody picked says so.
  function citeDocument(markdown, bibtex, bibName) {
    if (typeof MdPdfCitations === 'undefined') return markdown;
    let notes = [];
    let result = markdown;
    if (bibtex) {
      const cited = MdPdfCitations.applyCitations(markdown, { bibtex, file: bibName || 'bibliography' });
      result = cited.markdown;
      notes = cited.warnings;
    } else {
      const named = MdPdfCitations.citationSettings(markdown).bibliography;
      if (named.length) {
        notes = [`This document names ${named.join(', ')} as its bibliography: pick that file under "Bibliography" in the popup to number its citations.`];
      }
    }
    if (notes.length) {
      document.getElementById('cite-summary').textContent = `📚 Citations: ${notes.length} note${notes.length === 1 ? '' : 's'}`;
      document.getElementById('cite-list').replaceChildren(...notes.map((note) => {
        const item = document.createElement('li');
        item.textContent = note;
        return item;
      }));
      document.getElementById('cite-panel').hidden = false;
      document.getElementById('btn-cite-close').addEventListener('click', () => {
        document.getElementById('cite-panel').hidden = true;
      });
    }
    return result;
  }

  function showA11yFindings(findings) {
    const panel = document.getElementById('a11y-panel');
    const list = document.getElementById('a11y-list');
    document.getElementById('a11y-summary').textContent = findings.length
      ? `♿ ${findings.length} accessibility problem${findings.length === 1 ? '' : 's'} in the source`
      : '♿ No accessibility problems found';
    list.replaceChildren(...findings.map((finding) => {
      const item = document.createElement('li');
      const rule = document.createElement('span');
      rule.className = 'a11y-rule';
      rule.textContent = `[${finding.rule}]`;
      const hint = document.createElement('span');
      hint.className = 'a11y-hint';
      hint.textContent = ` Fix: ${finding.hint}`;
      item.append(`${finding.where} ${finding.line}: `, rule, ` ${finding.message}.`, hint);
      return item;
    }));
    panel.hidden = false;
  }

  function downloadFile(blob, title, extension) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${title.replace(/[^\w\s-]/gi, '') || 'document'}.${extension}`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  }

  // The pictures the preview shows, for the Word export, keyed by their address. Nothing is
  // downloaded for it: a data: picture is decoded, and one the page has loaded from the extension
  // itself is copied off a canvas. A web picture cannot be (the browser keeps the canvas closed
  // to another site's picture), so like any picture left out it is named with its address.
  async function collectImages() {
    const images = new Map();
    for (const img of contentEl.querySelectorAll('img')) {
      const src = img.getAttribute('src');
      if (!src || images.has(src)) continue;
      try {
        await img.decode();
      } catch (_) {
        continue; // Not loaded: a relative path, or an address that does not answer.
      }
      const size = { width: img.naturalWidth, height: img.naturalHeight };
      if (!size.width || !size.height) continue;
      const inline = /^data:image\/(png|jpeg|gif);base64,/i.exec(src);
      if (inline) {
        const binary = atob(src.slice(inline[0].length));
        const data = Uint8Array.from(binary, (char) => char.charCodeAt(0));
        const type = inline[1].toLowerCase();
        images.set(src, { data, extension: type === 'jpeg' ? 'jpg' : type, size });
        continue;
      }
      try {
        const canvas = document.createElement('canvas');
        canvas.width = size.width;
        canvas.height = size.height;
        canvas.getContext('2d').drawImage(img, 0, 0);
        const blob = await new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
        if (blob) images.set(src, { data: new Uint8Array(await blob.arrayBuffer()), extension: 'png', size });
      } catch (_) {
        // Another site's picture: the canvas cannot be read.
      }
    }
    return images;
  }

  function renderDocument(markdownText, options) {
    // Apply CSS theme styles
    themeStyleEl.textContent = getThemeStyles(options.theme || 'modern', options.pageSize || 'A4', options.customCss || '', options.font || '');

    // Page numbers and running header/footer, printed in the page margins
    if (typeof MdPdfPageMarks !== 'undefined') {
      const pageMarks = MdPdfPageMarks.pageMarksCss(
        {
          header: options.header,
          footer: options.footer,
          pageNumbers: options.pageNumbers,
          watermark: options.watermark,
          font: options.font
        },
        { title: document.title }
      );
      // Before the custom CSS, so that it can restyle them.
      if (pageMarks) themeStyleEl.textContent = pageMarks + '\n' + themeStyleEl.textContent;
    }

    // Preprocess footnotes, LaTeX & Symbols
    // The formulas are taken out first, so that neither the preprocessor nor Markdown changes
    // the TeX; they come back once the HTML is made (as in the CLI's src/core/parser.js).
    const math = options.katex !== false && typeof katex !== 'undefined' ? MdPdfMath.protectMath(markdownText) : null;
    // Obsidian syntax (lib/obsidian.js, as in the CLI): on unless turned off in the popup.
    const obsidian = options.obsidian !== false && typeof MdPdfObsidian !== 'undefined';
    let mathless = math ? math.text : markdownText;
    if (obsidian) mathless = MdPdfObsidian.applyCallouts(mathless);
    const processedMd = preprocessMarkdown(MdPdfFootnotes.applyFootnotes(mathless), !!math);

    // Generate TOC if requested
    let tocHtml = '';
    let headingsMap = new Map();
    if (options.toc) {
      const tocResult = generateToc(processedMd);
      tocHtml = tocResult.tocHtml;
      headingsMap = tocResult.headingsMap;
    }

    // Configure marked the way the CLI does (src/core/parser.js); both use the same marked version.
    // A new instance each time, so the options of an earlier rendering are not kept.
    const markdown = new marked.Marked({ gfm: true, breaks: true });
    const renderer = new marked.Renderer();
    const originalCodeRenderer = renderer.code.bind(renderer);

    renderer.code = function(token) {
      const text = token.text || '';
      const lang = token.lang || '';

      if (lang === 'mermaid' && options.mermaid !== false) {
        return `<div class="mermaid-container"><pre class="mermaid">${escapeHtml(text)}</pre></div>`;
      }

      // Mind maps (lib/markmap.js, as in the CLI's src/core/parser.js)
      if (options.markmap !== false && typeof MdPdfMarkmap !== 'undefined' && lang.trim().split(/\s+/)[0] === 'markmap') {
        return MdPdfMarkmap.markmapBlock(text, marked);
      }
      
      if (text.includes('┌') && text.includes('└')) {
        return `<div class="ui-mockup-container"><pre class="ui-mockup"><code>${escapeHtml(text)}</code></pre></div>`;
      }

      // Only fences that name a language are coloured: guessing one gets short snippets wrong.
      const language = lang.trim().split(/\s+/)[0];
      if (typeof hljs !== 'undefined' && language && hljs.getLanguage(language)) {
        const highlighted = hljs.highlight(text, { language, ignoreIllegals: true }).value;
        return `<pre><code class="hljs language-${escapeHtml(language)}">${highlighted}</code></pre>\n`;
      }

      return originalCodeRenderer.call(this, token);
    };

    renderer.heading = function({ tokens, depth, text }) {
      const slug = headingsMap.get(text.trim()) || `heading-${depth}`;
      return `<h${depth} id="${slug}">${this.parser.parseInline(tokens)}</h${depth}>`;
    };

    markdown.use({ renderer });
    // Notes and files cannot be looked up from here: `[[#Heading]]` leads to a heading of this
    // document, a picture embed loads its name as a relative address, other links show their name.
    if (obsidian) {
      markdown.use(MdPdfObsidian.markedExtension({
        headingId: MdPdfObsidian.headingIdsOnDemand(headingsMap, () => generateToc(processedMd).headingsMap)
      }));
    }

    // Parse HTML
    let bodyHtml = markdown.parse(processedMd);

    // Insert TOC
    if (tocHtml) {
      if (bodyHtml.includes('</h1>')) {
        bodyHtml = bodyHtml.replace('</h1>', '</h1>\n' + tocHtml);
      } else {
        bodyHtml = tocHtml + bodyHtml;
      }
    }

    // Wrap sections for page break
    bodyHtml = bodyHtml.replace(/<h3>(.*?)<\/h3>\s*(<div class="ui-mockup-container">|<table|<div class="mermaid-container">|<div class="markmap-container">|<ul|<ol)/g,
      '<div class="section-group"><h3>$1</h3>$2');
    bodyHtml = bodyHtml.replace(/(<\/table>|<\/div>|<\/ul>|<\/ol>)\s*(?=<h[1-4]>|<hr|\$)/g, '$1</div>');

    if (math) bodyHtml = math.restore(bodyHtml);

    contentEl.innerHTML = bodyHtml;

    // Render KaTeX Math if enabled
    if (options.katex !== false && typeof katex !== 'undefined') {
      MdPdfMath.renderMath(contentEl, katex);
    }

    // Draw the mind maps (lib/markmap.js), in light text on the themes whose page is dark
    if (options.markmap !== false && typeof markmap !== 'undefined' && typeof MdPdfMarkmap !== 'undefined') {
      MdPdfMarkmap.renderMarkmaps(contentEl, { markmap, dark: options.theme === 'dark' || options.theme === 'cyberpunk' });
    }

    // Render Mermaid Diagrams if enabled
    if (options.mermaid !== false && typeof mermaid !== 'undefined') {
      // Themes whose diagram box is dark (as in the CLI's src/core/templates.js)
      const darkDiagrams = options.theme === 'dark' || options.theme === 'cyberpunk';
      try {
        mermaid.initialize({
          startOnLoad: false,
          look: 'classic',
          theme: darkDiagrams ? 'dark' : 'base',
          // These colours are for a light diagram box; the dark one brings its own.
          themeVariables: darkDiagrams ? { fontSize: '13px' } : {
            primaryColor: '#e0f2fe',
            primaryBorderColor: '#0284c7',
            primaryTextColor: '#0f172a',
            lineColor: '#0284c7',
            textColor: '#1e293b',
            actorBkg: '#e0f2fe',
            actorBorder: '#0284c7',
            actorTextColor: '#0f172a',
            fontSize: '13px'
          },
          // The same spacing as the CLI (src/core/templates.js)
          sequence: {
            useMaxWidth: true,
            wrap: true,
            boxMargin: 10,
            noteMargin: 10,
            messageMargin: 35
          }
        });
        mermaid.run({ nodes: contentEl.querySelectorAll('.mermaid') });
      } catch (err) {
        console.error('Mermaid render error:', err);
      }
    }
  }

  // mathProtected: the formulas were already taken out, so a `$$` still in the text is code.
  function preprocessMarkdown(mdContent, mathProtected) {
    if (!mdContent) return '';
    const processed = mdContent
      .replace(/^>[ \t]*\[!NOTE\][ \t]*(?:\r?\n>[ \t]?)?/gm, '> **ℹ️ NOTE:** ')
      .replace(/^>[ \t]*\[!TIP\][ \t]*(?:\r?\n>[ \t]?)?/gm, '> **💡 TIP:** ')
      .replace(/^>[ \t]*\[!WARNING\][ \t]*(?:\r?\n>[ \t]?)?/gm, '> **⚠️ WARNING:** ')
      .replace(/^>[ \t]*\[!IMPORTANT\][ \t]*(?:\r?\n>[ \t]?)?/gm, '> **❗ IMPORTANT:** ')
      .replace(/^>[ \t]*\[!CAUTION\][ \t]*(?:\r?\n>[ \t]?)?/gm, '> **🚫 CAUTION:** ')
      .replace(/<!--\s*page-?break\s*-->/gi, '<div class="page-break"></div>')
      .replace(/\\pagebreak/gi, '<div class="page-break"></div>')
      .replace(/\\longrightarrow/g, '⟶')
      .replace(/\\rightarrow/g, '→')
      .replace(/\$→\$/g, '→')
      .replace(/\$\\rightarrow\$/g, '→')
      .replace(/\$\\longrightarrow\$/g, '⟶')
      .replace(/\$\\ge\$/g, '≥')
      .replace(/\$\\le\$/g, '≤')
      .replace(/\$x\/y\$/g, 'x/y')
      .replace(/\$x < y\$/g, 'x < y')
      .replace(/\$x = y\$/g, 'x = y')
      .replace(/\$\$\s*\\text\{([^}]+)\}\s*=\s*\\text\{([^}]+)\}\s*-\s*\\text\{([^}]+)\}\s*\$\$/g, 
        '<div class="formula-box"><strong>$1</strong> = <span>$2</span> &minus; <span>$3</span></div>');
    if (mathProtected) return processed;
    return processed.replace(/\$\$\s*([\s\S]+?)\s*\$\$/g, '<div class="formula-box">$1</div>');
  }

  function generateToc(mdContent) {
    if (!mdContent) return { tocHtml: '', headingsMap: new Map() };
    const lines = mdContent.split('\n');
    const headings = [];
    const headingsMap = new Map();
    const slugCounts = {};

    // Lines inside a fenced code block (a ```markmap mind map is all headings) are not headings.
    let fence = null;
    lines.forEach(line => {
      const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line);
      if (marker && (!fence || (marker[1][0] === fence[0] && marker[1].length >= fence.length && !line.trim().slice(marker[1].length).trim()))) {
        fence = fence ? null : marker[1];
        return;
      }
      const match = fence ? null : line.match(/^(#{1,3})\s+(.+)$/);
      if (match) {
        const level = match[1].length;
        let title = match[2].trim();
        title = title.replace(/\[([^\]]+)\]\([^)]+\)/g, '$1').replace(/`([^`]+)`/g, '$1').replace(/\*+/g, '');

        let slug = title.toLowerCase().replace(/[^\w\u00C0-\u024F\u1EA0-\u1EF9]+/g, '-').replace(/^-+|-+$/g, '');
        if (!slug) slug = `heading-${headings.length + 1}`;

        if (slugCounts[slug]) {
          slugCounts[slug]++;
          slug = `${slug}-${slugCounts[slug]}`;
        } else {
          slugCounts[slug] = 1;
        }

        headings.push({ level, title, slug });
        headingsMap.set(match[2].trim(), slug);
      }
    });

    if (headings.length === 0) return { tocHtml: '', headingsMap };

    let tocHtml = `<div class="toc-container">
      <div class="toc-title">📋 Table of Contents</div>
      <ul class="toc-list">\n`;

    headings.forEach(h => {
      const indentClass = `toc-item-h${h.level}`;
      tocHtml += `        <li class="${indentClass}">
          <a href="#${h.slug}">
            <span class="toc-item-title">${escapeHtml(h.title)}</span>
            <span class="toc-item-dots"></span>
          </a>
        </li>\n`;
    });

    tocHtml += `      </ul>\n    </div>\n`;

    return { tocHtml, headingsMap };
  }

  function escapeHtml(str) {
    return (str || '')
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");
  }

  function getThemeStyles(theme, pageSize, customCss = '', font = '') {
    const pageCss = `@page { size: ${pageSize} portrait; margin: 14mm 12mm 16mm 12mm; }`;
    let fontOverride = '';
    if (font) {
      if (font === 'Lora' || font === 'Merriweather') {
        fontOverride = `body { font-family: '${font}', Georgia, serif !important; }\n`;
      } else if (font === 'JetBrains Mono' || font === 'Fira Code') {
        fontOverride = `body { font-family: '${font}', monospace !important; }\n`;
      } else {
        fontOverride = `body { font-family: '${font}', sans-serif !important; }\n`;
      }
    }

    const coverCss = `
      .cover-page { min-height: 85vh; display: flex; flex-direction: column; justify-content: center; align-items: center; text-align: center; padding: 40px 20px; break-after: page; page-break-after: always; }
      .cover-page-inner { max-width: 650px; width: 100%; border: 2px solid #2563eb; padding: 40px 30px; border-radius: 8px; background: #ffffff; box-shadow: 0 10px 25px rgba(0,0,0,0.05); }
      .cover-badge { display: inline-block; font-size: 11px; font-weight: 700; letter-spacing: 1.5px; color: #2563eb; background: #eff6ff; padding: 4px 12px; border-radius: 20px; margin-bottom: 20px; }
      .cover-title { font-size: 28px !important; font-weight: 800 !important; color: #0f172a !important; line-height: 1.3 !important; margin-bottom: 12px !important; border: none !important; padding: 0 !important; text-transform: none !important; }
      .cover-subtitle { font-size: 16px !important; font-weight: 500 !important; color: #475569 !important; margin-bottom: 24px !important; border: none !important; background: none !important; padding: 0 !important; }
      .cover-divider { height: 3px; width: 80px; background: linear-gradient(90deg, #2563eb, #38bdf8); margin: 0 auto 24px auto; border-radius: 2px; }
      .cover-meta-container { display: flex; flex-direction: column; gap: 8px; font-size: 13px; color: #64748b; align-items: center; }
      .cover-meta-item { display: flex; gap: 8px; }
      .cover-meta-label { font-weight: 600; color: #334155; }
    `;

    const tocCss = `
      .toc-container { background: #f8fafc; border: 1px solid #e2e8f0; border-left: 4px solid #2563eb; border-radius: 6px; padding: 14px 18px; margin: 16px 0 24px 0; break-inside: avoid-page; }
      .toc-title { font-size: 15px; font-weight: 700; color: #1e3a8a; margin-bottom: 10px; border-bottom: 1px solid #cbd5e1; padding-bottom: 6px; }
      .toc-list { list-style: none; padding-left: 0; margin: 0; }
      .toc-list li { margin-bottom: 6px; font-size: 13px; }
      .toc-list a { display: flex; align-items: baseline; color: #2563eb; text-decoration: none; }
      .toc-item-title { flex-shrink: 0; max-width: 80%; }
      .toc-item-dots { flex-grow: 1; border-bottom: 1px dotted #94a3b8; margin: 0 8px; align-self: center; }
      .toc-list a:hover { text-decoration: underline; }
      .toc-item-h1 { font-weight: 600; padding-left: 0; }
      .toc-item-h2 { padding-left: 16px; }
      .toc-item-h3 { padding-left: 32px; font-size: 12px; color: #64748b; }
    `;

    let styles = '';
    if (theme === 'dark') {
      styles = `
        body { background: #0f172a; color: #e2e8f0; font-family: 'Inter', sans-serif; font-size: 13px; }
        #document-container { background: #0f172a; color: #e2e8f0; }
        h1 { color: #f8fafc; border-bottom: 3px solid #38bdf8; padding-bottom: 8px; break-after: avoid-page; }
        h2 { color: #38bdf8; background: #1e293b; border-left: 5px solid #38bdf8; padding: 6px 12px; border-radius: 0 4px 4px 0; break-after: avoid-page; }
        h3 { color: #7dd3fc; border-bottom: 1px solid #334155; padding-bottom: 4px; break-after: avoid-page; }
        blockquote { background: #1e293b; border-left: 4px solid #38bdf8; color: #cbd5e1; padding: 10px 16px; border-radius: 4px; }
        table { width: 100%; border-collapse: collapse; margin: 12px 0; }
        tr { break-inside: avoid-page; }
        th { background: #1e293b; color: #38bdf8; padding: 8px; border: 1px solid #334155; }
        td { padding: 7px; border: 1px solid #334155; }
        code { font-family: 'JetBrains Mono', monospace; font-size: 11.5px; background: #1e293b; color: #f8fafc; padding: 2px 5px; border-radius: 3px; }
        pre { font-family: 'JetBrains Mono', monospace; font-size: 10.5px; background: #020617; color: #f8fafc; padding: 12px; border-radius: 6px; break-inside: avoid-page; }
        .formula-box { background: #1e293b; border: 1px solid #38bdf8; padding: 10px; text-align: center; color: #38bdf8; border-radius: 4px; }
        .ui-mockup { background-color: #1e1e2e; color: #a6adc8; border: 1px solid #313244; border-left: 4px solid #89b4fa; }
        .mermaid-container { display: block; text-align: center; margin: 14px 0; background: #1e293b; padding: 12px; border-radius: 6px; overflow-x: auto; break-inside: avoid-page; }
        .mermaid { display: block; text-align: center; width: 100%; }
        .mermaid svg { height: auto !important; margin: 0 auto; display: inline-block; }
      `;
    } else if (theme === 'academic') {
      styles = `
        body { font-family: 'Merriweather', Georgia, serif; font-size: 12px; line-height: 1.7; color: #111827; }
        h1 { font-size: 20px; color: #111827; border-bottom: 2px solid #111827; padding-bottom: 6px; break-after: avoid-page; text-align: center; }
        h2 { font-size: 15px; color: #1f2937; border-bottom: 1px solid #d1d5db; padding-bottom: 4px; margin-top: 20px; break-after: avoid-page; }
        h3 { font-size: 13.5px; color: #374151; font-style: italic; break-after: avoid-page; }
        blockquote { font-style: italic; border-left: 3px solid #6b7280; padding-left: 14px; margin: 12px 0; color: #4b5563; }
        table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 11.5px; }
        tr { break-inside: avoid-page; }
        th { background: #f3f4f6; color: #111827; padding: 6px; border: 1px solid #9ca3af; font-weight: 700; }
        td { padding: 6px; border: 1px solid #d1d5db; }
        code { font-family: 'JetBrains Mono', monospace; font-size: 11px; background: #f3f4f6; padding: 2px 4px; }
        pre { font-family: 'JetBrains Mono', monospace; font-size: 10px; background: #f9fafb; border: 1px solid #e5e7eb; padding: 10px; break-inside: avoid-page; }
        .formula-box { background: #f9fafb; border: 1px solid #d1d5db; padding: 8px 14px; text-align: center; font-style: italic; }
        .mermaid-container { display: block; text-align: center; margin: 14px 0; background: #ffffff; padding: 8px; border: 1px solid #e5e7eb; overflow-x: auto; break-inside: avoid-page; }
        .mermaid { display: block; text-align: center; width: 100%; }
        .mermaid svg { height: auto !important; margin: 0 auto; display: inline-block; }
      `;
    } else if (theme === 'github') {
      styles = `
        body { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif; font-size: 13px; line-height: 1.6; color: #1f2328; }
        h1 { font-size: 22px; font-weight: 600; color: #1f2328; border-bottom: 1px solid #d0d7de; padding-bottom: 8px; break-after: avoid-page; }
        h2 { font-size: 17px; font-weight: 600; color: #1f2328; border-bottom: 1px solid #d0d7de; padding-bottom: 6px; margin-top: 20px; break-after: avoid-page; }
        h3 { font-size: 14.5px; font-weight: 600; color: #1f2328; break-after: avoid-page; }
        blockquote { border-left: 4px solid #d0d7de; color: #656d76; padding: 8px 16px; margin: 12px 0; }
        table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 12px; }
        tr { break-inside: avoid-page; }
        th { background: #f6f8fa; color: #1f2328; font-weight: 600; padding: 8px; border: 1px solid #d0d7de; }
        td { padding: 7px; border: 1px solid #d0d7de; }
        tbody tr:nth-child(even) { background: #f6f8fa; }
        code { font-family: 'Fira Code', monospace; font-size: 11.5px; background: rgba(175,184,193,0.2); color: #1f2328; padding: 2px 5px; border-radius: 4px; }
        pre { font-family: 'Fira Code', monospace; font-size: 10.5px; background: #f6f8fa; color: #1f2328; padding: 12px; border-radius: 6px; border: 1px solid #d0d7de; overflow-x: auto; break-inside: avoid-page; }
        .formula-box { background: #f6f8fa; border: 1px solid #d0d7de; padding: 10px; text-align: center; border-radius: 6px; }
        .mermaid-container { display: block; text-align: center; margin: 14px 0; background: #ffffff; padding: 8px; border: 1px solid #d0d7de; border-radius: 6px; overflow-x: auto; break-inside: avoid-page; }
        .mermaid { display: block; text-align: center; width: 100%; }
        .mermaid svg { height: auto !important; margin: 0 auto; display: inline-block; }
      `;
    } else if (theme === 'ebook') {
      styles = `
        body { font-family: 'Lora', Georgia, serif; font-size: 13.5px; line-height: 1.75; color: #2d3748; background: #fdfbf7; }
        #document-container { background: #fdfbf7; color: #2d3748; }
        h1 { font-size: 23px; font-weight: 700; color: #1a202c; text-align: center; margin-bottom: 20px; border-bottom: 2px solid #cbd5e0; padding-bottom: 8px; break-after: avoid-page; }
        h2 { font-size: 17px; font-weight: 600; color: #2b6cb0; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; margin-top: 22px; break-after: avoid-page; }
        h3 { font-size: 14.5px; font-weight: 600; color: #2c5282; font-style: italic; break-after: avoid-page; }
        blockquote { font-style: italic; border-left: 3px solid #3182ce; background: #edf2f7; padding: 12px 18px; margin: 14px 0; border-radius: 0 4px 4px 0; }
        table { width: 100%; border-collapse: collapse; margin: 14px 0; font-size: 12px; }
        tr { break-inside: avoid-page; }
        th { background: #ebf8ff; color: #2b6cb0; padding: 8px; border: 1px solid #bee3f8; }
        td { padding: 7px; border: 1px solid #e2e8f0; }
        code { font-family: 'JetBrains Mono', monospace; font-size: 11.5px; background: #edf2f7; color: #2d3748; padding: 2px 5px; border-radius: 3px; }
        pre { font-family: 'JetBrains Mono', monospace; font-size: 10.5px; background: #2d3748; color: #f7fafc; padding: 12px; border-radius: 6px; overflow-x: auto; break-inside: avoid-page; }
        .formula-box { background: #ebf8ff; border: 1px solid #bee3f8; padding: 10px; text-align: center; color: #2b6cb0; border-radius: 6px; }
        .mermaid-container { display: block; text-align: center; margin: 14px 0; background: #ffffff; padding: 10px; border: 1px solid #e2e8f0; border-radius: 6px; overflow-x: auto; break-inside: avoid-page; }
        .mermaid { display: block; text-align: center; width: 100%; }
        .mermaid svg { height: auto !important; margin: 0 auto; display: inline-block; }
      `;
    } else if (theme === 'cyberpunk') {
      styles = `
        body { font-family: 'Fira Code', 'JetBrains Mono', monospace; font-size: 12.5px; line-height: 1.6; color: #00f0ff; background-color: #0d1117; }
        #document-container { background: #0d1117; color: #00f0ff; }
        h1 { font-size: 21px; color: #ff007f; text-shadow: 0 0 5px rgba(255,0,127,0.5); border-bottom: 2px solid #ff007f; padding-bottom: 6px; break-after: avoid-page; text-transform: uppercase; }
        h2 { font-size: 16px; color: #00f0ff; background: #161b22; border-left: 4px solid #00f0ff; padding: 6px 12px; break-after: avoid-page; }
        h3 { font-size: 14px; color: #ffe600; border-bottom: 1px solid #30363d; padding-bottom: 4px; break-after: avoid-page; }
        blockquote { background: #161b22; border-left: 4px solid #ff007f; color: #8b949e; padding: 10px 16px; }
        table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 11.5px; }
        tr { break-inside: avoid-page; }
        th { background: #161b22; color: #00f0ff; padding: 8px; border: 1px solid #30363d; }
        td { padding: 7px; border: 1px solid #30363d; color: #c9d1d9; }
        tbody tr:nth-child(even) { background: #161b22; }
        code { font-family: 'Fira Code', monospace; font-size: 11px; background: #161b22; color: #ff007f; padding: 2px 6px; border: 1px solid #30363d; }
        pre { font-family: 'Fira Code', monospace; font-size: 10px; background: #010409; color: #00f0ff; padding: 12px; border-radius: 4px; border: 1px solid #30363d; overflow-x: auto; break-inside: avoid-page; }
        .formula-box { background: #161b22; border: 1px solid #00f0ff; padding: 10px; text-align: center; color: #00f0ff; }
        .mermaid-container { display: block; text-align: center; margin: 14px 0; background: #161b22; padding: 10px; border: 1px solid #ff007f; border-radius: 4px; overflow-x: auto; break-inside: avoid-page; }
        .mermaid { display: block; text-align: center; width: 100%; }
        .mermaid svg { height: auto !important; margin: 0 auto; display: inline-block; }
      `;
    } else if (theme === 'minimal') {
      styles = `
        body { font-family: -apple-system, sans-serif; font-size: 13px; line-height: 1.5; color: #000; }
        h1 { font-size: 20px; border-bottom: 2px solid #000; padding-bottom: 4px; break-after: avoid-page; }
        h2 { font-size: 15px; margin-top: 18px; break-after: avoid-page; }
        h3 { font-size: 13.5px; break-after: avoid-page; }
        blockquote { border-left: 3px solid #000; padding-left: 12px; margin: 10px 0; }
        table { width: 100%; border-collapse: collapse; margin: 12px 0; }
        tr { break-inside: avoid-page; }
        th, td { border: 1px solid #000; padding: 6px; }
        th { background: #f2f2f2; }
        code { font-family: monospace; font-size: 11px; background: #f2f2f2; padding: 2px 4px; }
        pre { font-family: monospace; font-size: 10.5px; background: #f9f9f9; border: 1px solid #ccc; padding: 10px; break-inside: avoid-page; }
        .formula-box { border: 1px solid #000; padding: 8px; text-align: center; margin: 10px 0; }
        .mermaid-container { display: block; text-align: center; margin: 12px 0; border: 1px solid #ccc; padding: 8px; overflow-x: auto; break-inside: avoid-page; }
        .mermaid { display: block; text-align: center; width: 100%; }
        .mermaid svg { height: auto !important; margin: 0 auto; display: inline-block; }
      `;
    } else {
      styles = `
        body { font-family: 'Inter', 'Noto Sans JP', sans-serif; font-size: 13px; line-height: 1.55; color: #1e293b; }
        h1 { font-size: 21px; font-weight: 700; color: #0f172a; border-bottom: 3px solid #2563eb; padding-bottom: 8px; text-transform: uppercase; break-after: avoid-page; }
        h2 { font-size: 16px; font-weight: 700; color: #1e3a8a; background: #eff6ff; border-left: 5px solid #2563eb; padding: 6px 12px; border-radius: 0 4px 4px 0; break-after: avoid-page; }
        h3 { font-size: 14.5px; font-weight: 600; color: #1e40af; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; break-after: avoid-page; }
        h4 { font-size: 13.5px; font-weight: 600; color: #334155; break-after: avoid-page; }
        .formula-box { background: #f0f9ff; border: 1px solid #bae6fd; border-left: 4px solid #0284c7; padding: 10px 16px; border-radius: 4px; margin: 12px 0; font-size: 13.5px; color: #0369a1; text-align: center; }
        .formula-box > span { font-weight: 500; background: #ffffff; padding: 2px 8px; border-radius: 3px; border: 1px solid #e0f2fe; }
        blockquote { margin: 12px 0; padding: 10px 16px; background-color: #f8fafc; border-left: 4px solid #3b82f6; border-radius: 4px; color: #334155; }
        table { width: 100%; border-collapse: collapse; margin: 12px 0; font-size: 12px; }
        tr { break-inside: avoid-page; }
        th { background-color: #1e293b; color: #ffffff; padding: 7px 9px; border: 1px solid #334155; }
        td { padding: 6px 9px; border: 1px solid #cbd5e1; }
        tbody tr:nth-child(even) { background-color: #f8fafc; }
        code { font-family: 'JetBrains Mono', monospace; font-size: 11.5px; background-color: #f1f5f9; color: #0f172a; padding: 1px 5px; border-radius: 3px; border: 1px solid #e2e8f0; }
        pre { font-family: 'JetBrains Mono', monospace; font-size: 10.5px; background-color: #0f172a; color: #f8fafc; padding: 10px 12px; border-radius: 6px; overflow-x: auto; break-inside: avoid-page; }
        pre code { background: none; color: inherit; border: none; padding: 0; }
        .ui-mockup-container { margin: 12px 0; break-inside: avoid-page; }
        .ui-mockup { background-color: #1e1e2e; color: #a6adc8; border: 1px solid #313244; border-left: 4px solid #89b4fa; }
        .ui-mockup code { color: #cdd6f4; }
        .mermaid-container { display: block; text-align: center; margin: 14px 0; background-color: #ffffff; padding: 12px; border: 1px solid #e2e8f0; border-radius: 6px; overflow-x: auto; break-inside: avoid-page; }
        .mermaid { display: block; text-align: center; width: 100%; }
        .mermaid svg { height: auto !important; margin: 0 auto; display: inline-block; }
      `;
    }

    // Syntax highlighting token colours, picked by the code block background of the theme.
    // Keep in sync with src/core/themes/highlight.js.
    const lightCodeBlocks = ['academic', 'github', 'minimal'].includes(theme);
    const tokenCss = lightCodeBlocks ? `
      pre code { background: none; padding: 0; border: none; }
      .hljs-comment, .hljs-quote, .hljs-meta { color: #6e7781; font-style: italic; }
      .hljs-keyword, .hljs-selector-tag, .hljs-doctag, .hljs-template-tag { color: #cf222e; }
      .hljs-string, .hljs-regexp, .hljs-char.escape_ { color: #0a3069; }
      .hljs-number, .hljs-literal, .hljs-attr, .hljs-attribute, .hljs-variable, .hljs-template-variable, .hljs-symbol, .hljs-bullet { color: #0550ae; }
      .hljs-title, .hljs-section, .hljs-selector-id, .hljs-selector-class { color: #8250df; }
      .hljs-type, .hljs-built_in, .hljs-params { color: #953800; }
      .hljs-name, .hljs-tag { color: #116329; }
      .hljs-addition { color: #116329; background-color: #dafbe1; }
      .hljs-deletion { color: #82071e; background-color: #ffebe9; }
      .hljs-emphasis { font-style: italic; }
      .hljs-strong { font-weight: 700; }
    ` : `
      pre code { background: none; padding: 0; border: none; }
      .hljs-comment, .hljs-quote, .hljs-meta { color: #8b949e; font-style: italic; }
      .hljs-keyword, .hljs-selector-tag, .hljs-doctag, .hljs-template-tag { color: #ff7b72; }
      .hljs-string, .hljs-regexp, .hljs-char.escape_ { color: #a5d6ff; }
      .hljs-number, .hljs-literal, .hljs-attr, .hljs-attribute, .hljs-variable, .hljs-template-variable, .hljs-symbol, .hljs-bullet { color: #79c0ff; }
      .hljs-title, .hljs-section, .hljs-selector-id, .hljs-selector-class { color: #d2a8ff; }
      .hljs-type, .hljs-built_in, .hljs-params { color: #ffa657; }
      .hljs-name, .hljs-tag { color: #7ee787; }
      .hljs-addition { color: #aff5b4; background-color: #033a16; }
      .hljs-deletion { color: #ffdcd7; background-color: #67060c; }
      .hljs-emphasis { font-style: italic; }
      .hljs-strong { font-weight: 700; }
    `;

    // Keep in sync with the footnote, citation and Obsidian rules in src/core/templates.js.
    const footnoteCss = `
      .footnote-ref { font-size: 0.75em; line-height: 0; }
      .footnote-ref a, .footnote-backref { text-decoration: none; }
      .footnotes { margin-top: 28px; padding-top: 10px; border-top: 1px solid currentColor; font-size: 0.85em; break-inside: avoid-page; }
      .footnotes ol { margin: 0; padding-left: 1.6em; }
      .footnotes li { margin: 3px 0; }
      .citation a { text-decoration: none; }
      .references .csl-entry { margin: 0 0 0.6em; padding-left: 2em; text-indent: -2em; break-inside: avoid; }
      mark { background: #fff3a3; color: #1f2328; padding: 0 0.15em; border-radius: 2px; }
      .wikilink-unresolved { opacity: 0.65; border-bottom: 1px dashed currentColor; }
    `;

    // Diagrams are drawn inside <pre class="mermaid">: keep the code-block look off them.
    const mermaidResetCss = '\npre.mermaid[data-processed] { background: transparent; color: inherit; padding: 0; border: 0; border-radius: 0; margin: 0; white-space: normal; }\n' +
      // Mind maps: pictures the size of the map, shrunk to the page width (as src/core/themes/index.js)
      '.markmap-container { display: block; text-align: center; margin: 14px 0; overflow-x: auto; break-inside: avoid-page; }\n' +
      '.markmap-container > svg { display: inline-block; max-width: 100%; height: auto; }\n';

    return pageCss + '\n' + coverCss + '\n' + fontOverride + styles + tokenCss + mermaidResetCss + footnoteCss + '\n' + tocCss + '\n' + customCss;
  }
});
