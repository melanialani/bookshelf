// Test fixtures: generated EPUB files and database reset.

import * as db from '../js/db.js';
import { state } from '../js/state.js';

export async function resetDatabase() {
  await db.deleteDatabase();
  await state.load();
}

async function coverPng() {
  const canvas = document.createElement('canvas');
  canvas.width = 300;
  canvas.height = 450;
  const context = canvas.getContext('2d');
  context.fillStyle = '#336699';
  context.fillRect(0, 0, 300, 450);
  return new Promise((resolve) => canvas.toBlob(resolve, 'image/png'));
}

/**
 * Builds an EPUB File. Options let tests produce valid and broken variants.
 */
export async function makeEpub({
  title = 'Test Book',
  author = 'Jane Doe',
  identifier = `urn:uuid:${Math.random().toString(36).slice(2)}`,
  description = 'A test description.',
  tags = [],
  series = null,
  seriesIndex = null,
  chapters = 3,
  chapterText = (index) => `Chapter ${index} text. The quick brown fox jumps over the lazy dog.`,
  cover = 'epub3', // 'epub3' | 'epub2' | null
  omitContainer = false,
  omitTitle = false,
  fileName = `${title.replace(/[^a-z0-9]+/gi, '-')}.epub`,
} = {}) {
  const zip = new window.JSZip();
  zip.file('mimetype', 'application/epub+zip', { compression: 'STORE' });
  if (!omitContainer) {
    zip.file('META-INF/container.xml', '<?xml version="1.0"?><container version="1.0" xmlns="urn:oasis:names:tc:opendocument:xmlns:container"><rootfiles><rootfile full-path="OEBPS/content.opf" media-type="application/oebps-package+xml"/></rootfiles></container>');
  }
  let manifest = '';
  let spine = '';
  let nav = '';
  for (let i = 1; i <= chapters; i += 1) {
    zip.file(`OEBPS/ch${i}.xhtml`, `<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml"><head><title>Chapter ${i}</title></head><body><h1>Chapter ${i}</h1><p>${chapterText(i)}</p></body></html>`);
    manifest += `<item id="ch${i}" href="ch${i}.xhtml" media-type="application/xhtml+xml"/>`;
    spine += `<itemref idref="ch${i}"/>`;
    nav += `<li><a href="ch${i}.xhtml">Chapter ${i}</a></li>`;
  }
  zip.file('OEBPS/nav.xhtml', `<?xml version="1.0" encoding="utf-8"?><html xmlns="http://www.w3.org/1999/xhtml" xmlns:epub="http://www.idpf.org/2007/ops"><head><title>Nav</title></head><body><nav epub:type="toc"><ol>${nav}</ol></nav></body></html>`);

  let coverMeta = '';
  if (cover) {
    zip.file('OEBPS/img/front.png', await coverPng());
    if (cover === 'epub3') manifest += '<item id="img1" href="img/front.png" media-type="image/png" properties="cover-image"/>';
    else {
      manifest += '<item id="img1" href="img/front.png" media-type="image/png"/>';
      coverMeta = '<meta name="cover" content="img1"/>';
    }
  }
  const metadata = [
    `<dc:identifier id="uid">${identifier}</dc:identifier>`,
    omitTitle ? '' : `<dc:title>${title}</dc:title>`,
    author ? `<dc:creator opf:file-as="${author.split(' ').reverse().join(', ')}">${author}</dc:creator>` : '',
    '<dc:language>en</dc:language>',
    description ? `<dc:description>&lt;p&gt;${description}&lt;/p&gt;</dc:description>` : '',
    ...tags.map((tag) => `<dc:subject>${tag}</dc:subject>`),
    series ? `<meta name="calibre:series" content="${series}"/><meta name="calibre:series_index" content="${seriesIndex}"/>` : '',
    coverMeta,
  ].join('');
  zip.file('OEBPS/content.opf', `<?xml version="1.0" encoding="utf-8"?><package xmlns="http://www.idpf.org/2007/opf" version="3.0" unique-identifier="uid"><metadata xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:opf="http://www.idpf.org/2007/opf">${metadata}</metadata><manifest><item id="nav" href="nav.xhtml" media-type="application/xhtml+xml" properties="nav"/>${manifest}</manifest><spine>${spine}</spine></package>`);

  const blob = await zip.generateAsync({ type: 'blob', compression: 'DEFLATE', mimeType: 'application/epub+zip' });
  return new File([blob], fileName, { type: 'application/epub+zip' });
}

export const notAnEpub = (name = 'broken.epub') => new File(['this is plain text, not a zip'], name);
