# 📄 convert-md-to-pdf

> Repeatable document builds from Markdown: one command turns the `.md` files in a repo into **PDF**, **Word (`.docx`)**, **EPUB** or **static HTML**, on your own machine or in a CI job. Theme, cover page, table of contents, page numbers, running header/footer and watermark are set in a project `.mdpdfrc` file, in each file's YAML front matter or on the command line, so every build of a document uses the same settings, and any error ends the run with exit code 1 so the job fails. PDF uses an installed Chrome, Edge or Chromium (or the one given with `--browser`); HTML needs no browser, and Word and EPUB use one only to draw Mermaid diagrams and formulas.

The second way in is a **Browser Extension (Manifest V3)**: drop `.md` files into the popup, paste text, or convert the page you are on, then save it as PDF, static HTML or Word (`.docx`). Both share the 7 preset themes and the font selector (the extension preview loads Inter, Merriweather and JetBrains Mono; Roboto, Lora and Fira Code show only when installed on the computer), and both render **Mermaid diagrams**, **mind maps** (` ```markmap `), **LaTeX math**, **GitHub callout alerts** and **custom CSS**.

[![Chrome Web Store](https://img.shields.io/badge/Chrome_Web_Store-Install_Extension-4285F4?logo=googlechrome&logoColor=white)](https://chromewebstore.google.com/detail/markdown-to-pdf-converter/djikikejkmkklfeklfmddaadilhahamj)
[![Chrome Web Store users](https://img.shields.io/chrome-web-store/users/djikikejkmkklfeklfmddaadilhahamj?label=Chrome%20users)](https://chromewebstore.google.com/detail/markdown-to-pdf-converter/djikikejkmkklfeklfmddaadilhahamj)
[![npm version](https://img.shields.io/npm/v/md-pdf-studio?color=blue)](https://www.npmjs.com/package/md-pdf-studio)
[![npm downloads](https://img.shields.io/npm/d18m/md-pdf-studio)](https://www.npmjs.com/package/md-pdf-studio)
![Browser Extension](https://img.shields.io/badge/Extension-Manifest_V3-green)
![License](https://img.shields.io/badge/license-MIT-green)
[![Official vannt-dev build](https://vannt-dev.github.io/badges/official.svg)](https://vannt-dev.github.io/official.html)

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="https://raw.githubusercontent.com/vannt-dev/convert-md-to-pdf/main/docs/diagrams/overview-dark.svg">
  <img alt="The md-pdf-studio CLI reads Markdown files or stdin with the settings of .mdpdfrc, the front matter and the command-line flags, and writes a PDF printed by Chrome, Edge or Chromium, or static HTML, Word or EPUB without a browser, ending with exit code 1 on any error; the browser extension takes .md files, pasted text or the current page from its popup or context menu into a print preview and saves a PDF, static HTML or Word." src="https://raw.githubusercontent.com/vannt-dev/convert-md-to-pdf/main/docs/diagrams/overview-light.svg">
</picture>

---

Official builds are listed at [vannt-dev.github.io/official.html](https://vannt-dev.github.io/official.html);
anything else is not published by vannt-dev.

## ✨ Features

- 🧩 **Browser Extension (Manifest V3)**:
  - Drag & drop single or **multiple `.md` files** directly into the popup.
  - Auto-saved draft text in popup & conversion history list with 1-click re-open.
  - Convert active web page or GitHub raw Markdown files with 1 click.
  - Context menu integration: Right-click selected Markdown text or any page -> "Convert to PDF".
  - Full-page Print Preview with live theme switching, Font Selector, Auto TOC, Custom CSS, and native PDF/HTML export.
  - **Word (`.docx`) download** from the preview toolbar, written by the CLI's own Word writer (see Word & EPUB Export below): the same headings, lists, tables, code blocks, quotes, footnotes and links. Pictures written into the Markdown as `data:` addresses are embedded; a picture on the web or a relative path is named with its address, as the CLI does for web pictures (nothing is downloaded for the export). Mermaid diagrams and mind maps become pictures and formulas Word equations, drawn in the page with the Mermaid, markmap and KaTeX the extension ships (nothing is downloaded); the theme, page numbers and header/footer are for PDF only.
  - Page numbers and a running header/footer, set in the popup (off by default).
- 📑 **Auto Cover Page Generator**: Generate elegant document report cover pages via YAML Front Matter (`cover: true`) or `--cover` flag. The author and date labels are in English, or in Vietnamese with `lang: vi` in the front matter.
- 🔢 **Page Numbers & Running Header/Footer**: `--page-numbers` prints "Page 3 of 12" at the foot of each page (`--page-numbers simple` prints "3"). `--header "text"` and `--footer "text"` print a line of text at the top and foot of each page, with `{title}`, `{author}`, `{date}`, `{page}` and `{pages}` filled in (`--header "{title}"` prints the document title, `""` prints nothing). Both need their text right after the flag: `md2pdf --header README.md` is refused, because `README.md` is an input file. `--page-numbers` takes `full` or `simple` as its value and nothing else, so `md2pdf --page-numbers README.md` converts `README.md`. With both a footer and page numbers, the footer text sits left and the numbers right. The cover page is printed without them, but counts as page 1. All off by default; front matter keys `header`, `footer` and `pageNumbers` do the same. PDF only (the CLI and the extension); Word and EPUB leave them out.
- 💧 **Watermark**: `--watermark DRAFT` prints the text large, faint and diagonal across the middle of every page, cover included; long text gets smaller so it still fits. Front matter `watermark: Internal` does the same, and `--watermark ""` turns it off for one run. PDF and HTML; Word and EPUB leave it out.
- 📌 **Dotted Leader Line Table of Contents (TOC)**: Auto-generates publication-grade TOC with dotted leader lines (`...`) and clickable anchor links (`--toc`).
- 🎨 **7 Preset Themes**: `modern` (default), `dark`, `academic`, `github`, `ebook`, `cyberpunk`, and `minimal`.
- 🔤 **Open-Source Font Selector**: 100% free under SIL OFL / Apache 2.0 (`Inter`, `Roboto`, `Lora`, `Merriweather`, `JetBrains Mono`, `Fira Code`). The CLI loads all six; the extension preview loads Inter, Merriweather and JetBrains Mono, and uses Roboto, Lora or Fira Code only when it is installed on the computer (otherwise a fallback font).
- ⚡ **Live Watch Mode & HTML Export**: Real-time auto-recompilation on file changes (`-w, --watch`) and direct static HTML export (`-f, --format html`).
- 🚀 **CLI & Batch Conversion**: Convert single files or batch process directories with wildcard patterns.
- 🎨 **Custom CSS Injection**: Inject custom branding CSS stylesheets (`-c, --css custom.css`).
- 📊 **Mermaid Diagrams**: Sequence diagrams (with auto note wrapping), flowcharts, class diagrams, and gantt charts, drawn with Mermaid 13. In a label, `$$TeX$$` is drawn as a formula and `fa:fa-car` as a Font Awesome solid icon (CC BY 4.0), as in mind map `::icon(fa fa-book)`. The CLI loads Mermaid and its math and icons plugins from cdn.jsdelivr.net; the extension ships them in `lib/mermaid.min.js`, with their licences in `lib/licenses/`.
- 🧠 **Mind Maps (markmap)**: a ` ```markmap ` block is drawn as a mind map from its own Markdown — headings and lists, nested as written, the same block [markmap](https://markmap.js.org) and Markdown Preview Enhanced read. Nodes keep **bold**, *italic*, `code`, links and task checkboxes. The map is drawn left to right as a still picture the size of the map (shrunk to the page width when wider), in the PDF, the HTML export, the extension preview and its PDF/HTML, and as a PNG picture in Word and EPUB. A front matter at the top of the block sets `markmap:` options: `colorFreezeLevel`, `initialExpandLevel` (branches deeper than it are left out of the picture), `maxWidth` (where long node text wraps, 320 px by default), `spacingHorizontal`, `spacingVertical`, `paddingX` and `color` (one colour or a list). HTML written in a node is shown as text, a picture as its alternative text, and a link other than web, mail, relative or `#anchor` as its text. The CLI loads markmap-view and d3 from cdn.jsdelivr.net only for a document that has a mind map (without the network the block is shown as its source); the extension ships them. Mermaid's own `mindmap` diagram still works in a ` ```mermaid ` block. `--no-markmap`, `markmap: false` in the front matter or the popup's **Mind maps** box keeps the blocks as code.

  ````markdown
  ```markmap
  # Release
  ## Research
  - User interviews
  - [Competitors](https://example.com)
  ## Build
  - [x] Design
  - [ ] Docs
  ```
  ````
- 🌈 **Syntax Highlighting**: Fenced code blocks that name a language (` ```js `, ` ```python `, ` ```diff `, …) are coloured at build time with highlight.js — no CDN, so it also works offline and in static HTML export. Colours follow the theme's code block background. Works in the CLI and in the extension preview.
- 📐 **LaTeX Math Support**: `$...$` in the text and `$$...$$` blocks are drawn with KaTeX. Prices stay text: no space just inside the dollars and no digit right after the closing one (`$5 and $10` is not math). Code blocks are left alone. The extension ships KaTeX and its fonts, so math works offline there.
- 📝 **Footnotes**: `text[^1]` with `[^1]: the note` anywhere in the file. Notes are numbered in the order they are first referenced, gathered at the end of the document, and linked both ways. Works in the CLI and in the extension preview.
- 📚 **Citations from a BibTeX file (CLI and extension)**: name a `.bib` file in the front matter (`bibliography: refs.bib`, relative to the `.md` file; also `[a.bib, b.bib]`) or with `--bibliography refs.bib` (relative to the current folder), then cite in the text as Pandoc does:

  | You write | Numeric (default) | `citation-style: author-date` |
  | :--- | :--- | :--- |
  | `[@smith2020]` | [1] | (Smith & Doe, 2020) |
  | `[@smith2020, p. 12]` | [1, p. 12] | (Smith & Doe, 2020, p. 12) |
  | `[@smith2020; @lee2018]` | [1, 2] | (Smith & Doe, 2020; Lee et al., 2018) |
  | `[see @lee2018, ch. 2]` | [see 2, ch. 2] | (see Lee et al., 2018, ch. 2) |
  | `@smith2020` in a sentence | Smith and Doe [1] | Smith and Doe (2020) |
  | `@smith2020 [p. 3]` | Smith and Doe [1, p. 3] | Smith and Doe (2020, p. 3) |
  | `[-@smith2020]` | [1] | (2020) |

  Each citation points to its entry (a link in PDF and HTML) in a **References** list added at the end of the document, or where a line `<div id="refs"></div>` or `::: refs` / `:::` stands. The list holds only the works cited: numbered in the order they are first cited, or by author name in author-date style (two works with the same names and year become 2020a and 2020b). Each entry gives the authors, year, title, journal or book title (in italics), volume(issue), pages, publisher, and the DOI or web address as a link. The heading follows `lang` ("References", "Tài liệu tham khảo" for `lang: vi`); `reference-section-title: Sources` in the front matter sets another. A key the bibliography lacks stays as typed and is named once in a warning; a bare `@name` that is no key (a handle, `@import`) is left alone. Code spans, code blocks and e-mail addresses (`a@b.com`) are never read as citations. The BibTeX reader handles braces and quotes, `@string` abbreviations and `#` joins, month names, `and`-separated author lists (`Last, First`, `First Last`, `van der Berg, Jan`, `{World Health Organization}` for an organisation) and LaTeX accents and escapes (`{\"o}` → ö, `\'{e}` → é, `\&` → &, `--` → –); an entry it cannot read is skipped with a warning naming its line. It is a simple, fixed format, not a CSL processor: no `.csl` style files. PDF, HTML, Word and EPUB; watch mode follows the `.bib` file. In the extension, pick the file with **📚 Bibliography (.bib)** in the popup, or drop it together with the `.md` (the extension cannot open files beside the Markdown on its own); the preview lists what it could not read. The history keeps a `.bib` up to 200 KB with its document.
- 📘 **Word & EPUB Export (CLI; Word also in the extension)**: `-f docx` writes a Word document and `-f epub` an EPUB 3 e-book, straight from the Markdown. Headings, lists (nested, numbered from any start, task lists), tables with their alignment, code blocks, quotes, footnotes, links and local images become the real thing in each format — Word styles you can restyle, a chapter per top-level heading and a navigation menu in the EPUB. `--toc`, `--cover`, page size, orientation and margins apply to Word; `--toc` and `--cover` to EPUB. Mermaid diagrams and mind maps become PNG pictures (drawn at twice their size for print, shrunk to fit the page, with the diagram's source as their alternative text), and formulas become equations: native Word equations you can edit, and MathML in the EPUB. They are drawn by the same headless Chrome, Edge or Chromium as the PDF, which loads Mermaid, markmap and KaTeX from cdn.jsdelivr.net, as for the PDF; a document without diagrams, mind maps or formulas starts no browser. When there is no browser or no network, or Mermaid cannot read a diagram, the run still succeeds: a warning names what is kept as its source (a diagram or mind map as code, a formula as typed). `--no-mermaid`, `--no-markmap` and `--no-katex` keep them as source on purpose. Themes and custom CSS are for PDF and HTML only. An image on the web is not downloaded — it is named in Word and becomes a link in the EPUB — and a link to a neighbouring file keeps its text only.
- 🎨 **Word Templates (CLI)**: `-f docx --reference-docx corp.dotx` gives the Word document the look of your own template, a `.docx` or `.dotx` file: its styles, theme and fonts, list markers, page size and margins, headers and footers with their pictures, page numbers and fields. The text of the template is not copied, and neither are its macros, comments or editing protection. Set it once for a repo with `"referenceDocx": "brand/corp.dotx"` in `.mdpdfrc`; watch mode follows the template too.

  Styles are looked up by name, also in a template made with a Word that is not in English (a built-in style keeps its English name in the file):

  | In the Markdown | Style of the template |
  | :--- | :--- |
  | Text | `Body Text` if the template has it, else `Normal` |
  | Headings | `Heading 1` to `Heading 6`, with their numbering if they have one |
  | Lists | `List Bullet` and `List Number` with their markers (`List Bullet 2` ... for deeper levels), else `List Paragraph` |
  | Code blocks, inline code | `Code Block`, `Source Code`, `Code` or `HTML Preformatted`; the character style `Inline Code`, `Verbatim Char`, `Code Char` or `HTML Code` |
  | Quotes and callouts | `Quote` or `Block Text` |
  | Tables | The template's default table style, else `Table` or `Table Grid`; the text in `Table Text`, `Table Contents` or `Compact` |
  | Links, diagrams, `---` | `Hyperlink`, `Figure`, `Horizontal Line` |
  | `--cover` | `Title`, `Subtitle`, `Author`, `Date` |
  | `--toc` | `TOC Heading`, `TOC 1` to `TOC 3` |

  A style the template lacks is filled in with the tool's own, based on the template's `Normal`. A style with another name can get a second one: in Word, rename `ACME Listing` to `ACME Listing,Code Block`. A page size, orientation or margin set by a flag, the front matter or `.mdpdfrc` wins over the template's; `--font` has no effect, as the fonts are the template's. In a template with several sections, the last one gives the page, header and footer. A template that is damaged, has a password, or is an old `.doc` or a "Strict Open XML" file stops the run with exit code 1 and a message that says so. Other formats ignore the option, and the extension does not have it.
- 🔖 **PDF Bookmarks (CLI)**: The PDF gets an outline (bookmarks) built from its headings, nested by level, so a PDF viewer's sidebar can jump to any section. On by default; `--no-outline` or `outline: false` in the front matter leaves it out. The extension prints through the browser's print dialog, which does not add bookmarks.
- 📎 **File Includes (CLI)**: A line that holds only `@import "chapters/intro.md"` is replaced by that file, relative to the file the line is in. A Markdown file is inserted as Markdown (without its front matter) and may import further files; any other file — `@import "src/app.js"` — is inserted as a code block labelled with its extension. Lines inside a code block are left alone, a missing file or files that import each other stop the conversion with the file and line, and watch mode follows the imported files. `--no-include` turns it off.
- 🔒 **Strict Mode (CLI)**: `--strict` refuses a document with broken references instead of writing a file with holes in it: a picture that cannot be loaded (a missing or unreadable file, by relative path, absolute path or `file:///` address; for PDF also a web picture that does not answer), a link to a local file that does not exist, a link to an `#anchor` no heading has, and a footnote reference without a note. Every problem is listed with its file and line, also in imported files; that file is not written, the other inputs are still checked and converted, and the run ends with exit code 1. Works for PDF, HTML, Word and EPUB; `"strict": true` in `.mdpdfrc` turns it on for a repo. Code blocks and formulas are not searched. The anchors are those of the output: in PDF and HTML headings get them from `--toc`.
- ♿ **Accessibility Check (CLI and extension)**: `--a11y` lists, while converting, what in the source makes the PDF hard to use with a screen reader, each with its file and line (also in imported files), a rule id and a short fix:
  - `image-alt`: a picture without alt text, `![](chart.png)` or `<img>` without `alt` (`alt=""` is read as a decorative picture and is fine; Obsidian `![[picture.png]]` embeds are not checked);
  - `heading-order`: a heading that skips a level on the way down (`#` then `###`); a front matter title counts as the level 1 above all;
  - `document-title`: no `title` in the front matter and no level-1 heading;
  - `document-lang`: no `lang` (or `language`) in the front matter, so the PDF says `en` and a screen reader may read, say, Vietnamese text with an English voice; add `lang: vi` (or your language);
  - `link-text`: a link whose text is a bare address (`<https://…>`, a pasted URL), says nothing on its own (`here`, `click here`, `read more`) or is empty;
  - `table-header`: a table without a header row (all header cells empty, or an HTML `<table>` without `<th>`);
  - `text-contrast`: a rule in the custom CSS (`--css`) that sets both `color` and a plain background colour with less than 3:1 contrast between them (only the two values in the same rule are compared).

  The file is written either way and the run ends with exit code 0; `--a11y=strict` ends it with exit code 1 when anything is found, for CI. Code blocks and code spans are not searched. The PDF already gets its title (front matter `title`, else the first `# heading`) and its language (front matter `lang`, default `en`, which `document-lang` reports) as document metadata, and its text is tagged. The findings are printed as text; there is no JSON output. In the extension, the **♿ Accessibility** button of the preview runs the same rules on the Markdown and the custom CSS and lists the findings by line.
- 💡 **GitHub Callout Box Alerts**: Support for `> [!NOTE]`, `> [!TIP]`, `> [!WARNING]`, `> [!IMPORTANT]`, and `> [!CAUTION]`.
- 🟣 **Obsidian Markdown**: notes written in Obsidian convert as they look there. On by default; `--no-obsidian`, `"obsidian": false` in `.mdpdfrc`, `obsidian: false` in the front matter or the **Obsidian** box in the extension popup turn it off. Code spans and code blocks keep the syntax as written.
  - `==highlight==` is highlighted (yellow in PDF, HTML and Word; `<mark>` in EPUB).
  - Wikilinks `[[Note]]`, `[[Note#Heading]]`, `[[Note|alias]]` and `[[#Heading]]` become links. The CLI looks for `Note.md` beside the file, then in the vault (the folder above that holds `.obsidian`), anywhere by name as Obsidian does. A note that is part of the same output (through `![[Note]]` or `@import`) is linked to its heading; another note is linked to its `.md` file; a note that cannot be found shows its name (or alias) in a muted style. Linking to a heading gives the headings their anchors in PDF and HTML, as `--toc` does. In Word and EPUB a link to another file keeps its text only.
  - Embeds: `![[picture.png]]`, `![[picture.png|300]]` (width in pixels) and `![[picture.png|caption]]` show the picture, found like a note (beside the file, then in the vault, e.g. an attachments folder). A line that holds only `![[Other note]]` or `![[Other note#Heading]]` is replaced by that note or that section of it (CLI), up to three levels deep; a note that would embed itself again, one nested deeper or one that cannot be found stays a link. Watch mode follows the embedded notes.
  - Callouts `> [!note] Title`, `> [!warning]- Folded` and the other Obsidian types get their icon and title. GitHub's alerts in capitals (`> [!NOTE]`, `> [!TIP]`, `> [!WARNING]`, `> [!IMPORTANT]`, `> [!CAUTION]`) look as before.
  - The extension has no files to look in: `[[#Heading]]` links within the document, a picture embed shows when the page can load it, and other wikilinks show their name.
- 💻 **ASCII UI Mockups**: Styled dark-theme boxes for terminal output & ASCII wireframe mockups.

---

## 🌐 Extension Installation & Usage

### 🛒 Direct Install from Chrome Web Store (Recommended)
You can install the official published extension directly with 1-click:
👉 **[Install Markdown to PDF Converter on Chrome Web Store](https://chromewebstore.google.com/detail/markdown-to-pdf-converter/djikikejkmkklfeklfmddaadilhahamj)**

### 🛠️ Developer Unpacked Installation (Local Build):
1. Clone or download this repository:
   ```bash
   git clone https://github.com/vannt-dev/convert-md-to-pdf.git
   ```
2. Open your browser and navigate to `chrome://extensions` (or `edge://extensions`).
3. Enable **Developer mode** (toggle in the top-right corner).
4. Click **Load unpacked**.
5. Select the **`extension`** directory inside this repository (or unzip `dist/extension-latest.zip`, built by `npm run build:extension`, and select the unzipped folder).
6. The **Markdown to PDF Converter** icon will appear in your browser toolbar!

---

## 💻 CLI Installation & Usage

### Global Installation via npm / npx
The CLI is published on npm as [`md-pdf-studio`](https://www.npmjs.com/package/md-pdf-studio):
```bash
npm install -g md-pdf-studio
```
or run directly with `npx`:
```bash
npx md-pdf-studio input.md
```
A global install provides the `md-pdf-studio` command and the `md2pdf` and `convert-md-to-pdf` aliases.
PDF output uses a locally installed Google Chrome, Microsoft Edge or Chromium.

> The npm package named `convert-md-to-pdf` is an unrelated project; install `md-pdf-studio` for this tool.

### CLI Examples:
```bash
# Convert a Markdown file with Cover Page, Auto TOC & Cyberpunk Theme
npx md-pdf-studio input.md --cover --toc -t cyberpunk --font "Fira Code" -o output.pdf

# Watch file and auto-recompile on save
npx md-pdf-studio input.md -w -f html

# Batch convert multiple files to an output directory
npx md-pdf-studio file1.md file2.md -o output_dir/

# Convert entire directory of .md files
npx md-pdf-studio ./docs/ -o ./dist/

# Word document with a cover page and a table of contents
npx md-pdf-studio report.md -f docx --cover --toc

# Word document in the style of a company template
npx md-pdf-studio report.md -f docx --reference-docx corp.dotx

# EPUB e-book, one chapter per top-level heading
npx md-pdf-studio book.md -f epub -o book.epub

# Markdown from stdin ("-"): the output file must be named with -o
cat notes.md | npx md-pdf-studio - -o notes.pdf

# Citations: [@key] in the text, the works cited listed as References (or bibliography: refs.bib in the front matter)
npx md-pdf-studio paper.md --bibliography refs.bib

# List accessibility problems; with =strict the run fails (exit code 1) when there are any
npx md-pdf-studio report.md --a11y
npx md-pdf-studio docs/ -o dist/ --a11y=strict
```

With `-` as the input, the Markdown is read from stdin. It has no file name, so `-o <file>` must name the output file, and `-` must be the only input (no `--watch`). Relative paths in it (pictures, `@import`) are resolved from the current folder, as if the Markdown were a file there.

A book kept as one file per chapter is one document with includes:

```markdown
---
title: Handbook
toc: true
---
# Handbook

@import "chapters/01-intro.md"
@import "chapters/02-setup.md"

## Example config

@import "examples/config.yml"
```

---

## 🛠️ CLI Options

| Flag | Alias | Description | Default |
| :--- | :--- | :--- | :--- |
| `-o, --output <path>`| | Output file path or target directory | Auto-derived |
| `-f, --format <format>`| | Output format: `pdf`, `html`, `docx`, `epub` | `pdf` |
| `-w, --watch` | | Live watch input file and auto-recompile on change | `false` |
| `-t, --theme <theme>` | | Theme: `modern`, `dark`, `academic`, `github`, `ebook`, `cyberpunk`, `minimal` | `modern` |
| `--font <font>` | | Font family: `Inter`, `Roboto`, `Lora`, `Merriweather`, `JetBrains Mono`, `Fira Code` | `Inter` |
| `--cover` | | Auto-generate document report Cover Page | `false` |
| `--toc` | | Auto-generate Table of Contents with Dotted Leader Lines | `false` |
| `--page-numbers [style]` | | Page numbers at the foot of each page: `full` ("Page 3 of 12") or `simple` ("3"); any other next argument stays an input | off (`full` when given alone) |
| `--header <text>` | | Running header; `{title}`, `{author}`, `{date}`, `{page}`, `{pages}` are filled in; `""` for none | off |
| `--footer <text>` | | Running footer, same placeholders; `""` for none | off |
| `--watermark <text>` | | Faint diagonal text across every page, e.g. `DRAFT`; `""` for none | off |
| `-p, --page-size <size>`| | Paper size: `A4`, `Letter`, `A3`, `Legal` | `A4` |
| `-l, --landscape` | | Use landscape page orientation | `false` |
| `-m, --margin <margin>`| | Custom page margin (e.g. `14mm 12mm 16mm 12mm`) | `14mm 12mm 16mm 12mm` |
| `-c, --css <path>` | | Custom CSS stylesheet file path to inject | |
| `-k, --keep-html` | | Keep temporary HTML file after conversion | `false` |
| `--no-mermaid` | | Disable Mermaid diagram rendering | `false` |
| `--no-markmap` | | Keep ` ```markmap ` blocks as code instead of drawing mind maps | `false` |
| `--no-katex` | | Disable KaTeX math formula rendering | `false` |
| `--no-highlight` | | Disable syntax highlighting of code blocks | `false` |
| `--no-include` | | Leave `@import "file"` lines as they are instead of inserting the file | `false` |
| `--no-obsidian` | | Read Obsidian syntax (`==highlight==`, `[[wikilinks]]`, `![[embeds]]`, callouts) as plain Markdown | `false` |
| `--no-outline` | | Leave out the PDF bookmarks (outline) made from the headings | `false` |
| `--strict` | | Fail, writing nothing, when a picture, a linked local file, an `#anchor` or a footnote is missing | `false` |
| `--bibliography <file>` | | BibTeX file for `[@key]` citations; a References list of the works cited is added (relative to the current folder) | front matter `bibliography` |
| `--reference-docx <file>` | | Word template (`.docx` or `.dotx`) whose styles, page setup, header and footer the Word output takes; with `-f docx` | |
| `--a11y [strict]` | | List what makes the output hard to use with a screen reader (alt text, heading order, title, language, link text, table headers, CSS contrast); `--a11y=strict` also exits 1 when anything is found | off |
| `-b, --browser <path>` | | Chrome, Edge or Chromium executable to print the PDF with | Found automatically |
| `--config <path>` | | Project config file to read (see below) | `.mdpdfrc` or `.mdpdfrc.json`, if found |
| `--no-config` | | Read no project config file | |

### Project config (`.mdpdfrc`)

A repo can keep its build settings in a `.mdpdfrc` (or `.mdpdfrc.json`) file, so every run, on a laptop or in CI, uses the same ones without repeating the flags. The file is plain JSON; its keys are the long option names in camelCase:

```json
{
  "format": "pdf",
  "output": "dist",
  "theme": "github",
  "toc": true,
  "pageNumbers": "simple",
  "footer": "{title}",
  "watermark": "DRAFT"
}
```

Keys: `output`, `format`, `theme`, `font`, `cover`, `pageSize`, `landscape`, `margin`, `toc`, `pageNumbers`, `header`, `footer`, `watermark`, `css`, `keepHtml`, `mermaid`, `markmap`, `katex`, `highlight`, `include`, `obsidian`, `outline`, `strict`, `bibliography`, `referenceDocx`, `browser`. Paths (`output`, `css`, `bibliography`, `referenceDocx`, `browser`) are relative to the config file's folder.

- **Where it is found:** in the current folder, else in the nearest parent folder, stopping at the repository root (the folder that holds `.git`). In one folder `.mdpdfrc` is used before `.mdpdfrc.json`. `--config <path>` reads another file instead; `--no-config` reads none.
- **Which setting wins:** command-line flags, then the file's front matter, then `.mdpdfrc`, then the built-in defaults. So `.mdpdfrc` sets the repo's defaults, one document can change them in its front matter, and a flag changes them for one run.
- **Mistakes:** an unknown key is ignored with a warning. A file that is not valid JSON, or a value of the wrong kind (`"toc": "yes"`), stops the run with exit code 1.

---

## 📄 Front Matter Options

You can specify conversion settings directly inside your `.md` files using YAML Front Matter. A flag given on the command line wins over the front matter, and the front matter wins over `.mdpdfrc` (see [Project config](#project-config-mdpdfrc)):

```yaml
---
title: "Quarterly Financial Report"
subtitle: "Q3 Fiscal Summary"
author: "Engineering Team"
date: "2026-08-11"
cover: true
toc: true
theme: github
font: Inter
pageSize: A4
landscape: false
highlight: true
# Obsidian syntax (==highlight==, [[wikilinks]], ![[embeds]], callouts); default true
obsidian: true
# document language (default en): cover labels and the page's lang
lang: en
# running header and footer; header: true also means the title
header: "{title}"
footer: "Engineering Team"
# full ("Page 3 of 12"), simple ("3") or false
pageNumbers: full
# faint diagonal text on every page
watermark: DRAFT
# citations: the BibTeX file (relative to this file), numeric or author-date, the list's heading
bibliography: refs.bib
citation-style: numeric
reference-section-title: References
---
# Document Executive Summary
...
```

---

## 🌿 Branching & Automated Release Workflow

### 🔀 Branching Strategy
- **`main`**: The default branch. Changes arrive through pull requests from short-lived feature branches, and pushing a version tag `v*` from `main` triggers a release.

### 🚀 Automated Release Pipeline
Whenever a version tag `v*` is pushed, GitHub Actions ([`.github/workflows/release.yml`](.github/workflows/release.yml)) builds from that tag and automatically:
1. Checks that the tag matches the version in `package.json` and `extension/manifest.json`, then runs the full unit test suite (`npm test`).
2. Bundles cross-platform extension zip artifacts (`dist/extension-vX.Y.Z.zip`).
3. Auto-generates release notes from commit history.
4. Publishes a new official **[GitHub Release](https://github.com/vannt-dev/convert-md-to-pdf/releases)** with downloadable ZIP binaries attached!
5. Publishes [`md-pdf-studio`](https://www.npmjs.com/package/md-pdf-studio) to npm with provenance, through npm trusted publishing (no token secret). A version already on npm is skipped.

To release an existing tag again (for example after a failed run), run the workflow manually with `tag_name`.

### 💡 1-Click CLI Release Command
You can also bump version and trigger a release with a single CLI command:
```bash
npm run release <version|patch|minor|major>
# Example: npm run release 1.2.0
```

Please review our [Git Commit & Push Workflow Guide (GIT_WORKFLOW.md)](GIT_WORKFLOW.md) for conventional commit guidelines and pre-commit checks.

---

## 📁 Project Architecture

```
convert-md-to-pdf/
├── bin/
│   └── cli.js               # CLI executable with watch & format options
├── src/
│   ├── cli/                 # Command line helpers: option checks, .mdpdfrc config file
│   ├── core/                # Shared modular conversion engine
│   │   ├── themes/          # Modular Theme CSS collection
│   │   │   ├── index.js     # Theme registry & font override builder
│   │   │   ├── cover.js     # Cover page CSS
│   │   │   ├── highlight.js # Code syntax highlighting colours
│   │   │   ├── modern.js    # Modern blue theme
│   │   │   ├── dark.js      # Dark slate theme
│   │   │   ├── academic.js  # Academic serif theme
│   │   │   ├── github.js    # GitHub light theme
│   │   │   ├── ebook.js     # E-Book paper theme
│   │   │   ├── cyberpunk.js # Cyberpunk neon dark theme
│   │   │   └── minimal.js   # Minimal monochrome theme
│   │   ├── frontmatter.js   # YAML front matter parser
│   │   ├── include.js       # @import "file" expansion
│   │   ├── footnotes.js     # Footnotes (shared with the extension)
│   │   ├── math.js          # LaTeX math ($...$, $$...$$) for KaTeX (shared with the extension)
│   │   ├── media.js         # Draws Mermaid diagrams and mind maps (PNG) and formulas (MathML) in a page, for Word & EPUB (shared with the extension)
│   │   ├── markmap.js       # ```markmap mind maps: Markdown to markmap's tree, drawn as a still SVG (shared with the extension)
│   │   ├── omml.js          # KaTeX MathML to Word equations (OMML) and clean MathML for EPUB
│   │   ├── references.js    # Broken image, link, anchor & footnote checks (--strict)
│   │   ├── a11y.js          # Accessibility rules (--a11y) on Markdown and CSS (shared with the extension)
│   │   ├── accessibility.js # --a11y findings placed at their file and line
│   │   ├── docmodel.js      # Format-neutral document model (blocks of flat runs)
│   │   ├── docx.js          # Word (.docx) writer
│   │   ├── docx-reference.js # Word template of --reference-docx: styles, lists, page, header & footer
│   │   ├── docx-browser.js  # Word export in the extension (bundled by scripts/bundle-docx.js)
│   │   ├── epub.js          # EPUB 3 writer
│   │   ├── images.js        # Local image reading & sizes
│   │   ├── zip.js           # ZIP container writer for docx/epub
│   │   ├── unzip.js         # ZIP reader for the Word template, with size limits
│   │   ├── xmlread.js       # XML reader for the parts of the Word template
│   │   ├── cover.js         # Cover page generator
│   │   ├── toc.js           # Dotted leader line TOC generator
│   │   ├── sanitizer.js     # HTML sanitizer & escaping
│   │   ├── preprocess.js    # Markdown preprocessor (callouts, page breaks)
│   │   ├── utils.js         # Preprocessors & helper re-exports
│   │   ├── parser.js        # Pipeline parser (Markdown -> HTML)
│   │   ├── templates.js     # HTML document template builder
│   │   ├── pagemarks.js     # Page numbers & running header/footer CSS (shared with the extension)
│   │   └── index.js         # Main library API entrypoint
│   └── browser/             # Headless browser rendering engine
│       ├── renderer.js      # Runs installed Chrome/Edge headless (--print-to-pdf) & PDF worker pool
│       └── media.js         # Runs it headless (--dump-dom) to draw the diagrams, mind maps and formulas of Word & EPUB
├── extension/               # Browser Extension (Manifest V3)
│   ├── manifest.json
│   ├── background/          # Service worker & context menus
│   ├── content/             # Content script for raw MD pages
│   ├── popup/               # Extension Popup UI (Batch file, Paste, Page, History)
│   ├── preview/             # Print Preview & PDF/HTML/Word export page
│   ├── lib/                 # Vendor libraries (marked, mermaid, katex, markmap-view, d3) & code shared with the CLI (docx-export.js: the Word writer; media.js: draws diagrams and formulas for it)
│   └── icons/               # Extension icons (16, 48, 128)
├── tests/                   # Standalone test suite (`npm test`)
│   └── index.test.js
├── dist/                    # Built Chrome Extension zip artifacts
├── examples/                # Usage examples & custom CSS templates
├── package.json
├── README.md
├── PRIVACY_POLICY.md
└── GIT_WORKFLOW.md
```

---

## 📝 License

Distributed under the MIT License. See [LICENSE](LICENSE) for details.
