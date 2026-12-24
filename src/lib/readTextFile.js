export const MAX_FILE_MB = 100;

/** Reads a text file (UTF-8 or UTF-16). Throws an Error with a message fit to show. */
export async function readTextFile(file) {
  if (file.size > MAX_FILE_MB * 1024 * 1024) {
    throw new Error(`"${file.name}" is ${(file.size / (1024 * 1024)).toFixed(0)} MB; the limit is ${MAX_FILE_MB} MB.`);
  }
  let bytes;
  try {
    bytes = new Uint8Array(await file.arrayBuffer());
  } catch (e) {
    throw new Error(`Could not read "${file.name}": ${e.message}.`);
  }
  const utf16 = { '255,254': 'utf-16le', '254,255': 'utf-16be' }[bytes.slice(0, 2).join()];
  if (!utf16 && bytes.subarray(0, 8000).includes(0)) throw new Error(`Could not read "${file.name}": it is not a text file.`);
  return new TextDecoder(utf16).decode(bytes);
}
