// Minimal random-access ZIP reader. It reads only the central directory and the
// entries we ask for (via File.slice), so scanning thousands of EPUBs stays fast
// and never loads whole books into memory.

const EOCD_SIGNATURE = 0x06054b50;
const CENTRAL_SIGNATURE = 0x02014b50;
const LOCAL_SIGNATURE = 0x04034b50;
const utf8 = new TextDecoder('utf-8');

export const supportsRawDeflate = (() => {
  try {
    // eslint-disable-next-line no-new
    new DecompressionStream('deflate-raw');
    return true;
  } catch {
    return false;
  }
})();

async function readBytes(file, start, end) {
  return new Uint8Array(await file.slice(start, end).arrayBuffer());
}

export async function readZipIndex(file) {
  const tailSize = Math.min(file.size, 0xffff + 22);
  const tail = await readBytes(file, file.size - tailSize, file.size);
  const tailView = new DataView(tail.buffer);

  let eocd = -1;
  for (let i = tail.length - 22; i >= 0; i -= 1) {
    if (tailView.getUint32(i, true) === EOCD_SIGNATURE) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error('Not a valid EPUB (ZIP) file');

  const entryCount = tailView.getUint16(eocd + 10, true);
  const directorySize = tailView.getUint32(eocd + 12, true);
  const directoryOffset = tailView.getUint32(eocd + 16, true);
  if (directoryOffset === 0xffffffff) throw new Error('ZIP64 files are not supported');

  const directory = await readBytes(file, directoryOffset, directoryOffset + directorySize);
  const view = new DataView(directory.buffer);
  const entries = new Map();
  let pointer = 0;

  for (let n = 0; n < entryCount && pointer + 46 <= directory.length; n += 1) {
    if (view.getUint32(pointer, true) !== CENTRAL_SIGNATURE) break;
    const nameLength = view.getUint16(pointer + 28, true);
    const extraLength = view.getUint16(pointer + 30, true);
    const commentLength = view.getUint16(pointer + 32, true);
    const name = utf8.decode(directory.subarray(pointer + 46, pointer + 46 + nameLength));
    entries.set(name, {
      name,
      method: view.getUint16(pointer + 10, true),
      compressedSize: view.getUint32(pointer + 20, true),
      size: view.getUint32(pointer + 24, true),
      offset: view.getUint32(pointer + 42, true),
    });
    pointer += 46 + nameLength + extraLength + commentLength;
  }
  return entries;
}

export async function readEntry(file, entry) {
  const header = await readBytes(file, entry.offset, entry.offset + 30);
  const headerView = new DataView(header.buffer);
  if (headerView.getUint32(0, true) !== LOCAL_SIGNATURE) throw new Error(`Corrupt ZIP entry: ${entry.name}`);
  const dataStart = entry.offset + 30 + headerView.getUint16(26, true) + headerView.getUint16(28, true);
  const blob = file.slice(dataStart, dataStart + entry.compressedSize);

  if (entry.method === 0) return new Uint8Array(await blob.arrayBuffer());
  if (entry.method === 8) {
    const stream = blob.stream().pipeThrough(new DecompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  throw new Error(`Unsupported ZIP compression (method ${entry.method})`);
}
