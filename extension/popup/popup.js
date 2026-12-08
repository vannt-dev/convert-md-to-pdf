/*! SPDX-License-Identifier: MIT | Copyright (c) 2026 Van Nguyen | github.com/vannt-dev/convert-md-to-pdf */
document.addEventListener('DOMContentLoaded', () => {
  // Elements
  const tabBtns = document.querySelectorAll('.tab-btn');
  const tabContents = document.querySelectorAll('.tab-content');
  const dropZone = document.getElementById('drop-zone');
  const fileInput = document.getElementById('file-input');
  const fileInfo = document.getElementById('file-info');
  const fileName = document.getElementById('file-name');
  const btnClearFile = document.getElementById('btn-clear-file');
  const markdownInput = document.getElementById('markdown-input');
  const draftStatus = document.getElementById('draft-status');
  const btnGrabPage = document.getElementById('btn-grab-page');
  const historyList = document.getElementById('history-list');
  const themeSelect = document.getElementById('theme-select');
  const fontSelect = document.getElementById('font-select');
  const pageSizeSelect = document.getElementById('page-size');
  const chkToc = document.getElementById('chk-toc');
  const chkCover = document.getElementById('chk-cover');
  const chkMermaid = document.getElementById('chk-mermaid');
  const chkMarkmap = document.getElementById('chk-markmap');
  const chkKatex = document.getElementById('chk-katex');
  const chkObsidian = document.getElementById('chk-obsidian');
  const customCssInput = document.getElementById('custom-css-input');
  const pageNumbersSelect = document.getElementById('page-numbers');
  const headerInput = document.getElementById('header-input');
  const footerInput = document.getElementById('footer-input');
  const btnConvert = document.getElementById('btn-convert');
  const btnBib = document.getElementById('btn-bib');
  const bibInput = document.getElementById('bib-input');
  const bibInfo = document.getElementById('bib-info');
  const bibName = document.getElementById('bib-name');
  const btnClearBib = document.getElementById('btn-clear-bib');

  let loadedFileContent = null;
  let loadedFileName = 'Document';
  let saveDraftTimeout = null;
  // The BibTeX file of the citations: picked here, or dropped together with the .md.
  let loadedBibliography = null;
  let loadedBibliographyName = '';
  // History keeps up to ten documents in storage.local: a larger .bib is not kept with them.
  const HISTORY_BIB_LIMIT = 200 * 1024;

  // Load saved preferences & draft
  chrome.storage.sync.get(['theme', 'font', 'pageSize', 'toc', 'cover', 'mermaid', 'markmap', 'katex', 'obsidian', 'customCss', 'pageNumbers', 'header', 'footer'], (items) => {
    if (items.theme) themeSelect.value = items.theme;
    if (items.font && fontSelect) fontSelect.value = items.font;
    if (items.pageSize) pageSizeSelect.value = items.pageSize;
    if (items.toc !== undefined) chkToc.checked = items.toc;
    if (items.cover !== undefined && chkCover) chkCover.checked = items.cover;
    if (items.mermaid !== undefined) chkMermaid.checked = items.mermaid;
    if (items.markmap !== undefined && chkMarkmap) chkMarkmap.checked = items.markmap;
    if (items.katex !== undefined) chkKatex.checked = items.katex;
    if (items.obsidian !== undefined && chkObsidian) chkObsidian.checked = items.obsidian;
    if (items.customCss) customCssInput.value = items.customCss;
    if (items.pageNumbers && pageNumbersSelect) pageNumbersSelect.value = items.pageNumbers;
    if (items.header && headerInput) headerInput.value = items.header;
    if (items.footer && footerInput) footerInput.value = items.footer;
  });

  // Restore Draft Markdown
  chrome.storage.local.get(['draftMarkdown', 'conversionHistory'], (data) => {
    if (data.draftMarkdown) {
      markdownInput.value = data.draftMarkdown;
      draftStatus.textContent = 'Draft restored';
    }
    renderHistory(data.conversionHistory || []);
  });

  // Draft Auto-Save on typing
  markdownInput.addEventListener('input', () => {
    draftStatus.textContent = 'Saving draft...';
    clearTimeout(saveDraftTimeout);
    saveDraftTimeout = setTimeout(() => {
      chrome.storage.local.set({ draftMarkdown: markdownInput.value }, () => {
        draftStatus.textContent = 'Draft saved';
      });
    }, 500);
  });

  // Tab switching
  tabBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      tabBtns.forEach(b => b.classList.remove('active'));
      tabContents.forEach(c => c.classList.remove('active'));

      btn.classList.add('active');
      const targetTab = btn.getAttribute('data-tab');
      document.getElementById(`tab-${targetTab}`).classList.add('active');
    });
  });

  // Drag & Drop File handling
  dropZone.addEventListener('click', () => fileInput.click());

  dropZone.addEventListener('dragover', (e) => {
    e.preventDefault();
    dropZone.style.borderColor = '#38bdf8';
  });

  dropZone.addEventListener('dragleave', () => {
    dropZone.style.borderColor = '#334155';
  });

  dropZone.addEventListener('drop', (e) => {
    e.preventDefault();
    dropZone.style.borderColor = '#334155';
    if (e.dataTransfer.files.length > 0) {
      handleFiles(e.dataTransfer.files);
    }
  });

  fileInput.addEventListener('change', (e) => {
    if (e.target.files.length > 0) {
      handleFiles(e.target.files);
    }
  });

  btnClearFile.addEventListener('click', () => {
    loadedFileContent = null;
    loadedFileName = 'Document';
    fileInput.value = '';
    fileInfo.style.display = 'none';
    dropZone.style.display = 'block';
  });

  // Bibliography picker
  btnBib.addEventListener('click', () => bibInput.click());
  bibInput.addEventListener('change', (e) => {
    if (e.target.files.length > 0) loadBibliography(e.target.files[0]);
  });
  btnClearBib.addEventListener('click', () => {
    loadedBibliography = null;
    loadedBibliographyName = '';
    bibInput.value = '';
    bibInfo.style.display = 'none';
    btnBib.style.display = 'block';
  });

  function loadBibliography(file) {
    const reader = new FileReader();
    reader.onload = (event) => {
      loadedBibliography = event.target.result;
      loadedBibliographyName = file.name;
      bibName.textContent = `📚 ${file.name}`;
      btnBib.style.display = 'none';
      bibInfo.style.display = 'flex';
    };
    reader.readAsText(file);
  }

  function handleFiles(selected) {
    if (!selected || selected.length === 0) return;
    // A .bib dropped or picked with the Markdown is its bibliography.
    const bib = Array.from(selected).find((file) => /\.bib$/i.test(file.name));
    if (bib) loadBibliography(bib);
    const files = Array.from(selected).filter((file) => !/\.bib$/i.test(file.name));
    if (files.length === 0) return;

    if (files.length === 1) {
      const file = files[0];
      const reader = new FileReader();
      reader.onload = (event) => {
        loadedFileContent = event.target.result;
        loadedFileName = file.name.replace(/\.[^/.]+$/, "");
        fileName.textContent = file.name;
        dropZone.style.display = 'none';
        fileInfo.style.display = 'flex';
      };
      reader.readAsText(file);
    } else {
      const fileArray = Array.from(files);
      const readPromises = fileArray.map(file => {
        return new Promise((resolve) => {
          const reader = new FileReader();
          reader.onload = (e) => resolve({ name: file.name, text: e.target.result });
          reader.readAsText(file);
        });
      });

      Promise.all(readPromises).then(results => {
        loadedFileContent = results.map(r => `# ${r.name.replace(/\.[^/.]+$/, "")}\n\n${r.text}`).join('\n\n<!-- pagebreak -->\n\n');
        loadedFileName = `Batch_${results.length}_Documents`;
        fileName.textContent = `📦 ${results.length} files loaded`;
        dropZone.style.display = 'none';
        fileInfo.style.display = 'flex';
      });
    }
  }

  // Grab Current Page Content
  btnGrabPage.addEventListener('click', async () => {
    try {
      const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
      if (!tab) return;

      chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: () => document.body.innerText
      }, (results) => {
        if (results && results[0] && results[0].result) {
          markdownInput.value = results[0].result;
          loadedFileName = tab.title ? tab.title.replace(/[^\w\s-]/gi, '') : 'Page_Export';
          // Save draft
          chrome.storage.local.set({ draftMarkdown: markdownInput.value });
          // Switch to paste tab
          tabBtns[1].click();
        }
      });
    } catch (err) {
      alert('Could not grab page content: ' + err.message);
    }
  });

  // Render History List
  function renderHistory(historyItems) {
    if (!historyItems || historyItems.length === 0) {
      historyList.innerHTML = '<p class="history-empty">No recent conversions found.</p>';
      return;
    }

    historyList.innerHTML = '';
    historyItems.forEach((item, index) => {
      const dateStr = new Date(item.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const div = document.createElement('div');
      div.className = 'history-item';
      div.innerHTML = `
        <div>
          <div class="history-title">${escapeHtml(item.title)}</div>
          <div class="history-meta">${dateStr} • Theme: ${item.options.theme}</div>
        </div>
        <button class="btn-clear" title="Re-open preview">▶</button>
      `;
      div.addEventListener('click', () => {
        openPreview(item.markdown, item.title, item.options, item.bibliography || null, item.bibliographyName || '');
      });
      historyList.appendChild(div);
    });
  }

  function saveHistoryItem(item) {
    chrome.storage.local.get(['conversionHistory'], (data) => {
      let history = data.conversionHistory || [];
      // Remove duplicate if same title exists
      history = history.filter(h => h.title !== item.title);
      // Prepend new item
      history.unshift(item);
      // Limit to 10 items
      if (history.length > 10) history = history.slice(0, 10);

      chrome.storage.local.set({ conversionHistory: history });
    });
  }

  // Convert & Open Preview
  btnConvert.addEventListener('click', () => {
    let activeTab = document.querySelector('.tab-btn.active').getAttribute('data-tab');
    let markdownText = '';
    let title = loadedFileName;

    if (activeTab === 'upload' && loadedFileContent) {
      markdownText = loadedFileContent;
    } else if (activeTab === 'paste' || activeTab === 'page') {
      markdownText = markdownInput.value.trim();
    } else if (loadedFileContent) {
      markdownText = loadedFileContent;
    } else if (markdownInput.value.trim()) {
      markdownText = markdownInput.value.trim();
    }

    if (!markdownText) {
      alert('Please select a file, paste Markdown text, or grab a page first.');
      return;
    }

    const conversionOptions = {
      theme: themeSelect.value,
      font: fontSelect ? fontSelect.value : 'Inter',
      pageSize: pageSizeSelect.value,
      toc: chkToc.checked,
      cover: chkCover ? chkCover.checked : false,
      mermaid: chkMermaid.checked,
      markmap: chkMarkmap ? chkMarkmap.checked : true,
      katex: chkKatex.checked,
      obsidian: chkObsidian ? chkObsidian.checked : true,
      customCss: customCssInput.value,
      pageNumbers: pageNumbersSelect ? pageNumbersSelect.value : '',
      header: headerInput ? headerInput.value : '',
      footer: footerInput ? footerInput.value : ''
    };

    // Save preferences
    chrome.storage.sync.set(conversionOptions);

    // Save history item
    saveHistoryItem({
      title,
      markdown: markdownText,
      options: conversionOptions,
      bibliography: loadedBibliography && loadedBibliography.length <= HISTORY_BIB_LIMIT ? loadedBibliography : null,
      bibliographyName: loadedBibliography && loadedBibliography.length <= HISTORY_BIB_LIMIT ? loadedBibliographyName : '',
      timestamp: Date.now()
    });

    openPreview(markdownText, title, conversionOptions, loadedBibliography, loadedBibliographyName);
  });

  // The bibliography goes to storage.local with the Markdown, never to the synced preferences.
  function openPreview(markdown, title, options, bibliography, bibliographyName) {
    chrome.storage.local.set({
      pendingMarkdown: markdown,
      pendingTitle: title,
      pendingOptions: options,
      pendingBibliography: bibliography || '',
      pendingBibliographyName: bibliographyName || ''
    }, () => {
      chrome.tabs.create({
        url: chrome.runtime.getURL('preview/preview.html')
      });
    });
  }

  function escapeHtml(str) {
    return (str || '').replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }
});
