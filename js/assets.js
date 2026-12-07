// Uploaded fonts and background images, stored in IndexedDB (store "assets").

import * as db from './db.js';
import { uid } from './state.js';

export const FONT_TYPES = '.ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2';
export const IMAGE_TYPES = 'image/png,image/jpeg,image/webp,image/gif';
const MAX_ASSET_BYTES = 8 * 1024 * 1024;
const FONT_EXTENSIONS = /\.(ttf|otf|woff2?)$/i;

const urlCache = new Map();

// Returns an error message, or null when the file is acceptable.
export function validateAssetFile(file, kind) {
  if (!file) return 'No file selected.';
  if (file.size > MAX_ASSET_BYTES) return 'The file is larger than 8 MB.';
  if (kind === 'font' && !FONT_EXTENSIONS.test(file.name)) return 'Pick a font file (.ttf, .otf, .woff, or .woff2).';
  if (kind === 'image' && !file.type.startsWith('image/')) return 'Pick an image file (PNG, JPG, WebP, or GIF).';
  return null;
}

export async function saveAsset(file, kind) {
  const error = validateAssetFile(file, kind);
  if (error) throw new Error(error);
  const asset = {
    id: uid(), kind, name: file.name.replace(/\.[^.]+$/, ''), type: file.type, blob: file, createdAt: Date.now(),
  };
  await db.put('assets', asset);
  return asset;
}

export async function listAssets(kind) {
  return (await db.getAll('assets')).filter((asset) => !kind || asset.kind === kind);
}

export async function getAssetUrl(id) {
  if (!id) return null;
  if (urlCache.has(id)) return urlCache.get(id);
  const asset = await db.get('assets', id);
  if (!asset?.blob) return null;
  const url = URL.createObjectURL(asset.blob);
  urlCache.set(id, url);
  return url;
}

export async function deleteAsset(id) {
  const url = urlCache.get(id);
  if (url) URL.revokeObjectURL(url);
  urlCache.delete(id);
  await db.remove('assets', id);
}

// ---------- Backup encoding ----------

export function blobToDataUrl(blob) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export async function dataUrlToBlob(dataUrl) {
  return (await fetch(dataUrl)).blob();
}

export async function encodeAssets(assets) {
  return Promise.all(assets.map(async ({ blob, ...asset }) => ({ ...asset, data: await blobToDataUrl(blob) })));
}

export async function decodeAssets(encoded = []) {
  return Promise.all(encoded.map(async ({ data, ...asset }) => ({ ...asset, blob: await dataUrlToBlob(data) })));
}
