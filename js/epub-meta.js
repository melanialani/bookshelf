// Reads EPUB metadata (title, authors, description, tags, series, cover thumbnail)
// without opening the whole book.

import { readZipIndex, readEntry, supportsRawDeflate } from './zip.js';

const THUMB_MAX_WIDTH = 160;
const THUMB_MAX_HEIGHT = 240;
const DESCRIPTION_MAX_LENGTH = 4000;
const utf8 = new TextDecoder('utf-8');

const escapeRegex = (value) => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

async function openArchive(file) {
  if (supportsRawDeflate) {
    const entries = await readZipIndex(file);
    const lowerCaseNames = new Map([...entries.keys()].map((name) => [name.toLowerCase(), name]));
    const find = (name) => entries.get(name) || entries.get(lowerCaseNames.get(name.toLowerCase()));
    return {
      async bytes(name) {
        const entry = find(name);
        return entry ? readEntry(file, entry) : null;
      },
    };
  }
  // Fallback for browsers without DecompressionStream('deflate-raw').
  const zip = await window.JSZip.loadAsync(file);
  return {
    async bytes(name) {
      const entry = zip.file(name) || zip.file(new RegExp(`^${escapeRegex(name)}$`, 'i'))[0];
      return entry ? entry.async('uint8array') : null;
    },
  };
}

function parseXml(bytes) {
  return new DOMParser().parseFromString(utf8.decode(bytes), 'application/xml');
}

const byLocalName = (root, name) => [...root.getElementsByTagName('*')].filter((node) => node.localName === name);

function resolvePath(baseDir, href) {
  const url = new URL(href, `https://epub.local/${baseDir}`);
  return decodeURIComponent(url.pathname.slice(1));
}

function htmlToText(value) {
  if (!value) return '';
  const doc = new DOMParser().parseFromString(value, 'text/html');
  doc.querySelectorAll('br, p, div, li').forEach((node) => node.append('\n'));
  return doc.body.textContent
    .replace(/[ \t]+/g, ' ')
    .replace(/\n\s*\n+/g, '\n\n')
    .trim()
    .slice(0, DESCRIPTION_MAX_LENGTH);
}

function attr(element, name) {
  if (!element) return null;
  return element.getAttribute(name) ?? element.getAttribute(`opf:${name}`)
    ?? [...element.attributes].find((item) => item.localName === name)?.value ?? null;
}

async function makeThumbnail(blob) {
  try {
    const bitmap = await createImageBitmap(blob);
    const scale = Math.min(1, THUMB_MAX_WIDTH / bitmap.width, THUMB_MAX_HEIGHT / bitmap.height);
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    canvas.getContext('2d').drawImage(bitmap, 0, 0, width, height);
    bitmap.close?.();
    return await new Promise((resolve) => canvas.toBlob(resolve, 'image/webp', 0.72));
  } catch {
    return null;
  }
}

export async function readEpubMetadata(file, { withCover = true } = {}) {
  const archive = await openArchive(file);
  const containerBytes = await archive.bytes('META-INF/container.xml');
  if (!containerBytes) throw new Error('Missing META-INF/container.xml');

  const opfPath = attr(byLocalName(parseXml(containerBytes), 'rootfile')[0], 'full-path');
  if (!opfPath) throw new Error('EPUB has no package (OPF) file');
  const opfBytes = await archive.bytes(opfPath);
  if (!opfBytes) throw new Error(`Missing ${opfPath}`);

  const opf = parseXml(opfBytes);
  const opfDir = opfPath.includes('/') ? opfPath.slice(0, opfPath.lastIndexOf('/') + 1) : '';
  const metadata = byLocalName(opf, 'metadata')[0] || opf.documentElement;
  const metas = byLocalName(metadata, 'meta');
  const metaByName = (name) => attr(metas.find((meta) => attr(meta, 'name') === name), 'content');
  const refines = (id, property) => (id
    ? metas.find((meta) => attr(meta, 'refines') === `#${id}` && attr(meta, 'property') === property)?.textContent.trim()
    : null);
  const texts = (name) => byLocalName(metadata, name).map((node) => node.textContent.trim()).filter(Boolean);

  const title = texts('title')[0] || file.name.replace(/\.epub$/i, '');

  const creators = byLocalName(metadata, 'creator').filter((node) => {
    const role = attr(node, 'role') || refines(node.getAttribute('id'), 'role');
    return !role || role === 'aut';
  });
  const authors = [...new Set(creators.map((node) => node.textContent.trim()).filter(Boolean))];
  const firstCreator = creators[0];
  const authorSort = attr(firstCreator, 'file-as') || refines(firstCreator?.getAttribute('id'), 'file-as') || authors[0] || '';

  let series = metaByName('calibre:series');
  let seriesIndex = parseFloat(metaByName('calibre:series_index'));
  if (!series) {
    const collection = metas.find((meta) => attr(meta, 'property') === 'belongs-to-collection');
    if (collection) {
      series = collection.textContent.trim();
      seriesIndex = parseFloat(refines(collection.getAttribute('id'), 'group-position'));
    }
  }

  const uniqueId = opf.documentElement.getAttribute('unique-identifier');
  const identifiers = byLocalName(metadata, 'identifier');
  const identifier = (identifiers.find((node) => node.getAttribute('id') === uniqueId) || identifiers[0])?.textContent.trim() || '';

  const tags = [...new Set(texts('subject'))];

  let coverBlob = null;
  if (withCover) {
    const items = byLocalName(opf, 'item').map((item) => ({
      id: item.getAttribute('id') || '',
      href: item.getAttribute('href') || '',
      mediaType: item.getAttribute('media-type') || '',
      properties: item.getAttribute('properties') || '',
    }));
    const coverId = metaByName('cover');
    const coverItem = items.find((item) => item.properties.split(/\s+/).includes('cover-image'))
      || items.find((item) => item.id === coverId && item.mediaType.startsWith('image/'))
      || items.find((item) => item.mediaType.startsWith('image/') && /cover/i.test(`${item.id} ${item.href}`));
    if (coverItem) {
      const bytes = await archive.bytes(resolvePath(opfDir, coverItem.href));
      if (bytes) coverBlob = await makeThumbnail(new Blob([bytes], { type: coverItem.mediaType }));
    }
  }

  return {
    title,
    authors,
    authorSort,
    description: htmlToText(texts('description')[0]),
    tags,
    series: series || null,
    seriesIndex: Number.isFinite(seriesIndex) ? seriesIndex : null,
    language: texts('language')[0] || '',
    publisher: texts('publisher')[0] || '',
    published: texts('date')[0] || '',
    identifier,
    coverBlob,
  };
}

// 53-bit string hash (cyrb53) used for stable book IDs.
function hashString(value) {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < value.length; i += 1) {
    const code = value.charCodeAt(i);
    h1 = Math.imul(h1 ^ code, 2654435761);
    h2 = Math.imul(h2 ^ code, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return 4294967296 * (2097151 & h2) + (h1 >>> 0);
}

export function computeBookId(meta, fileSize) {
  return `b${hashString(`${meta.identifier}|${meta.title}|${meta.authors.join(',')}|${fileSize}`).toString(36)}`;
}
