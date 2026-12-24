const assert = require('assert');
const AdmZip = require('adm-zip');
const { createZip } = require('../src/core/zip');
const { parseXml, scanXml } = require('../src/core/xmlread');

// A Word template built by hand, for the --reference-docx tests, and a check of a whole .docx
// package. As in a template saved by a Word that is not in English, the style ids are not the
// English names; the style names are.

const W = 'xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"';
const R = 'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const HEAD = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\r\n';
const TYPE = 'application/vnd.openxmlformats-officedocument.wordprocessingml';

const relationships = list =>
  `${HEAD}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list
    .map(([id, type, target, external]) => `<Relationship Id="${id}" Type="${type.includes(':') ? type : `${REL}/${type}`}" Target="${target}"${external ? ' TargetMode="External"' : ''}/>`)
    .join('')}</Relationships>`;

const style = (type, id, name, inner = '', attributes = '') =>
  `<w:style w:type="${type}" ${attributes}w:styleId="${id}"><w:name w:val="${name}"/>${inner}</w:style>`;

const logo = Buffer.from('the logo of the template');
const bullet = Buffer.from('the bullet of the template');

/** The parts of the template; a test changes or removes (null) some of them. */
function templateParts(changes = {}) {
  const parts = {
    '[Content_Types].xml':
      `${HEAD}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">` +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/><Default Extension="PNG" ContentType="image/png"/>' +
      `<Override PartName="/word/document.xml" ContentType="${TYPE}.template.main+xml"/>` +
      `<Override PartName="/word/styles.xml" ContentType="${TYPE}.styles+xml"/>` +
      `<Override PartName="/word/numbering.xml" ContentType="${TYPE}.numbering+xml"/>` +
      `<Override PartName="/word/settings.xml" ContentType="${TYPE}.settings+xml"/>` +
      `<Override PartName="/word/header1.xml" ContentType="${TYPE}.header+xml"/>` +
      `<Override PartName="/word/header2.xml" ContentType="${TYPE}.header+xml"/>` +
      `<Override PartName="/word/footer1.xml" ContentType="${TYPE}.footer+xml"/>` +
      '<Override PartName="/word/theme/theme1.xml" ContentType="application/vnd.openxmlformats-officedocument.theme+xml"/>' +
      '<Override PartName="/docProps/custom.xml" ContentType="application/vnd.openxmlformats-officedocument.custom-properties+xml"/>' +
      '<Override PartName="/docProps/app.xml" ContentType="application/vnd.openxmlformats-officedocument.extended-properties+xml"/>' +
      '</Types>',
    '_rels/.rels': relationships([
      ['rId1', 'officeDocument', 'word/document.xml'],
      ['rId2', 'custom-properties', 'docProps/custom.xml'],
      ['rId3', 'extended-properties', 'docProps/app.xml']
    ]),
    'docProps/custom.xml': `${HEAD}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/custom-properties"/>`,
    'docProps/app.xml':
      `${HEAD}<Properties xmlns="http://schemas.openxmlformats.org/officeDocument/2006/extended-properties">` +
      '<Template>Secret.dotm</Template><Company>ACME &amp; Sons</Company></Properties>',
    'word/_rels/document.xml.rels': relationships([
      ['rId1', 'styles', 'styles.xml'],
      ['rId2', 'numbering', 'numbering.xml'],
      ['rId3', 'settings', 'settings.xml'],
      ['rId4', 'theme', 'theme/theme1.xml'],
      ['rId5', 'header', 'header1.xml'],
      ['rId6', 'header', '/word/header2.xml'],
      ['rId7', 'footer', 'footer1.xml'],
      ['rId8', 'printerSettings', 'printerSettings1.bin'],
      ['rId9', 'image', 'media/body.png'],
      ['rId10', 'http://schemas.microsoft.com/office/2006/relationships/vbaProject', 'vbaProject.bin']
    ]),
    'word/printerSettings1.bin': 'printer',
    'word/vbaProject.bin': 'macros',
    'word/media/body.png': 'a picture in the body',
    // Two sections: the last one takes its default header and footer over from the one before.
    'word/document.xml':
      `${HEAD}<w:document ${W} ${R}><w:body><w:p><w:pPr><w:sectPr>` +
      '<w:headerReference w:type="default" r:id="rId5"/><w:footerReference w:type="default" r:id="rId7"/>' +
      '<w:pgSz w:w="5000" w:h="5000"/></w:sectPr></w:pPr></w:p>' +
      '<w:p><w:r><w:t>Text of the template</w:t></w:r></w:p>' +
      '<w:sectPr w:rsidR="00AA"><w:headerReference w:type="first" r:id="rId6"/><w:type w:val="continuous"/>' +
      '<w:pgSz w:w="10000" w:h="15000" w:code="9"/>' +
      '<w:pgMar w:top="1500" w:right="1000" w:bottom="1400" w:left="1600" w:header="600" w:footer="500" w:gutter="100"/>' +
      '<w:pgNumType w:start="5"/><w:cols w:space="708"/><w:titlePg/><w:docGrid w:linePitch="360"/>' +
      '<w:printerSettings r:id="rId8"/></w:sectPr></w:body></w:document>',
    'word/styles.xml':
      `${HEAD}<w:styles ${W}><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:asciiTheme="minorHAnsi"/></w:rPr></w:rPrDefault></w:docDefaults>` +
      style('paragraph', 'Standard', 'Normal', '', 'w:default="1" ') +
      style('paragraph', 'berschrift1', 'heading 1', '<w:basedOn w:val="Standard"/><w:pPr><w:numPr><w:numId w:val="5"/></w:numPr></w:pPr>') +
      style('paragraph', 'berschrift2', 'Heading 2', '<w:basedOn w:val="berschrift1"/>') +
      style('paragraph', 'Titel', 'Title') +
      style('paragraph', 'Untertitel', 'Subtitle') +
      style('paragraph', 'Datum', 'Date') +
      style('paragraph', 'Zitat', 'Quote', '<w:basedOn w:val="Standard"/><w:pPr><w:ind w:left="864" w:right="864"/></w:pPr>') +
      style('paragraph', 'ACMEListing', 'ACME Listing', '<w:aliases w:val="Listing,Code Block"/>') +
      style('character', 'ACME&amp;Code', 'Inline Code') +
      style('paragraph', 'Aufzhlungszeichen', 'List Bullet', '<w:pPr><w:numPr><w:numId w:val="7"/></w:numPr></w:pPr>') +
      style('paragraph', 'Listennummer', 'List Number', '<w:pPr><w:numPr><w:numId w:val="3"/></w:numPr><w:ind w:left="500" w:hanging="400"/></w:pPr>') +
      style('paragraph', 'Verzeichnis1', 'toc 1') +
      // Has the id of a style of ours, but is another one.
      style('paragraph', 'Heading3', 'Side Note') +
      style('character', 'Link', 'Hyperlink') +
      style('table', 'NormaleTabelle', 'Normal Table', '', 'w:default="1" ') +
      style('table', 'ACMETabelle', 'ACME Table', '<w:basedOn w:val="NormaleTabelle"/><w:tblStylePr w:type="firstRow"><w:rPr><w:b/></w:rPr></w:tblStylePr>') +
      '</w:styles>',
    'word/numbering.xml':
      `${HEAD}<w:numbering ${W} ${R} xmlns:v="urn:schemas-microsoft-com:vml">` +
      '<w:numPicBullet w:numPicBulletId="0"><w:pict><v:shape><v:imagedata r:id="rId1"/></v:shape></w:pict></w:numPicBullet>' +
      '<w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/><w:pStyle w:val="berschrift1"/></w:lvl></w:abstractNum>' +
      '<w:abstractNum w:abstractNumId="4"><w:lvl w:ilvl="0"><w:numFmt w:val="bullet"/><w:lvlPicBulletId w:val="0"/><w:pPr><w:ind w:left="357" w:hanging="357"/></w:pPr></w:lvl>' +
      '<w:lvl w:ilvl="1"><w:numFmt w:val="bullet"/><w:pPr><w:ind w:start="714" w:hanging="357"/></w:pPr></w:lvl></w:abstractNum>' +
      '<w:abstractNum w:abstractNumId="2"><w:lvl w:ilvl="0"><w:numFmt w:val="decimal"/></w:lvl></w:abstractNum>' +
      '<w:num w:numId="5"><w:abstractNumId w:val="0"/></w:num><w:num w:numId="7"><w:abstractNumId w:val="4"/></w:num>' +
      '<w:num w:numId="3"><w:abstractNumId w:val="2"/></w:num><w:numIdMacAtCleanup w:val="1"/></w:numbering>',
    'word/_rels/numbering.xml.rels': relationships([['rId1', 'image', 'media/bullet.png']]),
    'word/media/bullet.png': bullet,
    'word/settings.xml':
      `${HEAD}<w:settings ${W} ${R}><w:zoom w:percent="100"/><w:attachedTemplate r:id="rId1"/><w:documentProtection w:edit="forms" w:enforcement="1"/>` +
      '<w:defaultTabStop w:val="709"/><w:defaultTableStyle w:val="ACMETabelle"/><w:evenAndOddHeaders/>' +
      '<w:compat><w:compatSetting w:name="compatibilityMode" w:uri="http://schemas.microsoft.com/office/word" w:val="15"/></w:compat>' +
      '<w:clrSchemeMapping w:bg1="light1" w:t1="dark1"/></w:settings>',
    'word/_rels/settings.xml.rels': relationships([['rId1', 'attachedTemplate', 'https://example.com/evil.dotm', true]]),
    'word/theme/theme1.xml': `${HEAD}<a:theme xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" name="ACME"/>`,
    'word/header1.xml':
      `${HEAD}<w:hdr ${W} ${R} xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">` +
      '<w:p><w:bookmarkStart w:id="1" w:name="mark"/><w:bookmarkEnd w:id="1"/><w:r><w:drawing><wp:inline><wp:docPr id="1" name="Logo"/><a:blip r:embed="rId1"/></wp:inline></w:drawing></w:r>' +
      '<w:fldSimple w:instr=" DOCPROPERTY Number "><w:r><w:t>D-1</w:t></w:r></w:fldSimple></w:p></w:hdr>',
    // Has the name our first picture would get.
    'word/_rels/header1.xml.rels': relationships([['rId1', 'image', 'media/image1.png']]),
    'word/media/image1.png': logo,
    'word/header2.xml': `${HEAD}<w:hdr ${W}><w:p/></w:hdr>`,
    'word/footer1.xml':
      `${HEAD}<w:ftr ${W} ${R}><w:p><w:hyperlink r:id="rId1"><w:r><w:t>acme.example</w:t></w:r></w:hyperlink>` +
      '<w:fldSimple w:instr=" PAGE "><w:r><w:t>1</w:t></w:r></w:fldSimple></w:p></w:ftr>',
    'word/_rels/footer1.xml.rels': relationships([['rId1', 'hyperlink', 'https://acme.example/', true]])
  };
  for (const [name, value] of Object.entries(changes)) {
    if (value === null) delete parts[name];
    else parts[name] = typeof value === 'function' ? value(parts[name]) : value;
  }
  return parts;
}

/** The template as the bytes of a file. */
function templateBytes(changes) {
  return createZip(Object.entries(templateParts(changes)).map(([name, data]) => ({ name, data })));
}

/**
 * Checks that a .docx holds together: every part is well formed and has a content type, every
 * relationship leads to a part, and every id that is used (r:id, style, list, abstract list)
 * exists. Word calls a file "unreadable" for most of these.
 * @param {Buffer | string} file
 * @returns {AdmZip}
 */
function checkDocxPackage(file) {
  const zip = new AdmZip(file);
  const names = zip.getEntries().map(entry => entry.entryName);
  assert.strictEqual(new Set(names.map(name => name.toLowerCase())).size, names.length, `a name is used twice: ${names}`);
  const trees = new Map();
  const xml = name => {
    if (!trees.has(name)) trees.set(name, parseXml(zip.readAsText(name)));
    return trees.get(name);
  };
  const all = (node, name, found = []) => {
    if (node.name === name) found.push(node);
    node.children.forEach(child => all(child, name, found));
    return found;
  };

  const types = xml('[Content_Types].xml');
  const defaults = new Map(all(types, 'Default').map(({ attributes }) => [attributes.Extension.toLowerCase(), attributes.ContentType]));
  const overrides = new Map(all(types, 'Override').map(({ attributes }) => [attributes.PartName, attributes.ContentType]));
  assert.strictEqual(overrides.size, all(types, 'Override').length, 'one Override for each part');
  for (const part of overrides.keys()) assert.ok(names.includes(part.slice(1)), `${part} has a content type but is not there`);

  const reached = new Set();
  for (const name of names) {
    if (name === '[Content_Types].xml') continue;
    const type = overrides.get(`/${name}`) || defaults.get(name.split('.').pop().toLowerCase());
    assert.ok(type, `${name} has a content type`);
    const rels = /^(.*?)_rels\/([^/]*)\.rels$/.exec(name);
    if (rels) {
      const ids = new Set();
      for (const { attributes } of all(xml(name), 'Relationship')) {
        assert.ok(!ids.has(attributes.Id), `${name}: ${attributes.Id} once`);
        ids.add(attributes.Id);
        if (attributes.TargetMode === 'External') continue;
        const target = attributes.Target.startsWith('/') ? attributes.Target.slice(1) : rels[1] + attributes.Target;
        assert.ok(names.includes(target), `${name}: ${target} is there`);
        reached.add(target);
      }
      if (rels[2]) assert.ok(names.includes(rels[1] + rels[2]), `${name} is of a part that is there`);
      continue;
    }
    if (!/xml$/.test(type)) continue;
    const relsName = name.replace(/([^/]*)$/, '_rels/$1.rels');
    const ids = names.includes(relsName) ? all(xml(relsName), 'Relationship').map(({ attributes }) => attributes.Id) : [];
    scanXml(zip.readAsText(name), ({ name: element, attributes }) => {
      for (const [key, value] of Object.entries(attributes)) {
        if (key.startsWith('r:')) assert.ok(ids.includes(value), `${name}: <${element} ${key}="${value}"> has a relationship`);
      }
    });
  }
  for (const name of names) {
    if (!/\.rels$|^\[Content_Types\]/.test(name)) assert.ok(reached.has(name), `${name} is reached from the document`);
  }

  // The styles: used ones exist, ids and names once each, and are of the right type.
  const styles = all(xml('word/styles.xml'), 'w:style');
  const styleTypes = new Map(styles.map(({ attributes }) => [attributes['w:styleId'], attributes['w:type']]));
  assert.strictEqual(styleTypes.size, styles.length, 'style ids are used once');
  const styleNames = styles.map(node => node.children.find(child => child.name === 'w:name').attributes['w:val'].toLowerCase());
  assert.strictEqual(new Set(styleNames).size, styles.length, 'style names are used once');
  const stories = names.filter(name => /^word\/(?:document|header\d*|footer\d*|styles|numbering)\.xml$/.test(name));
  const uses = { 'w:pStyle': 'paragraph', 'w:rStyle': 'character', 'w:tblStyle': 'table', 'w:basedOn': null, 'w:defaultTableStyle': 'table' };
  const numbering = xml('word/numbering.xml');
  const abstracts = numbering.children.filter(node => node.name === 'w:abstractNum').map(node => node.attributes['w:abstractNumId']);
  const nums = numbering.children.filter(node => node.name === 'w:num').map(node => node.attributes['w:numId']);
  for (const name of [...stories, ...names.filter(part => part === 'word/settings.xml')]) {
    for (const [use, type] of Object.entries(uses)) {
      for (const { attributes } of all(xml(name), use)) {
        const found = styleTypes.get(attributes['w:val']);
        assert.ok(found, `${name}: ${use} ${attributes['w:val']} exists`);
        if (type) assert.strictEqual(found, type, `${name}: ${use} ${attributes['w:val']}`);
      }
    }
    for (const node of all(xml(name), 'w:numId')) {
      // List 0 is no list.
      assert.ok(['0', ...nums].includes(node.attributes['w:val']), `${name}: list ${node.attributes['w:val']} exists`);
    }
  }
  assert.strictEqual(new Set(abstracts).size, abstracts.length, 'abstract list ids are used once');
  assert.strictEqual(new Set(nums).size, nums.length, 'list ids are used once');
  for (const node of all(numbering, 'w:num')) {
    assert.ok(abstracts.includes(node.children[0].attributes['w:val']), 'a list has its abstract list');
  }
  const order = numbering.children.map(node => ['w:numPicBullet', 'w:abstractNum', 'w:num', 'w:numIdMacAtCleanup'].indexOf(node.name));
  assert.deepStrictEqual(order, [...order].sort(), 'the lists are in the order Word asks for');
  return zip;
}

module.exports = { bullet, checkDocxPackage, logo, relationships, templateBytes, templateParts };
