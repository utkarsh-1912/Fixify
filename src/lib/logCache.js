// The main page mirrors loaded logs into localStorage (~5 MB), and the other log tools read that
// mirror. Large logs are shortened to fit, so every shortened copy must be recognisable as one:
// otherwise a tool reports results for part of a log as if they covered all of it.

export const FILES_KEY = 'fixify-logs-files';
export const PASTED_KEY = 'fixify-logs-pastedText';
const SESSION_KEY = 'fixify_workspace_session';

export const MAX_CONTENT_CHARS = 1_000_000;
export const COMPACT_CONTENT_CHARS = 500_000;
export const MAX_PARSED_LINES = 2000;

const FILE_MARKER = '... [File Content Truncated in Local Cache to Save Storage Space]';
const TEXT_MARKER = '... [Log Text Truncated in Local Cache to Save Storage Space]';

const shorten = (text, max, marker) => (text.length > max ? `${text.slice(0, max)}\n\n${marker}` : text);
// The marker is always the last thing in a shortened copy, so a log that merely mentions it is not matched.
const endsWithMarker = (text, marker) => typeof text === 'string' && text.trimEnd().endsWith(marker);

export const toCachedText = (text) => shorten(text, MAX_CONTENT_CHARS, TEXT_MARKER);

function toEntry(file, delimiter, maxChars, maxLines) {
  const content = file.content || '';
  const lines = file.parsedLines || [];
  const contentTruncated = !!file.contentTruncated || content.length > maxChars || endsWithMarker(content, FILE_MARKER);
  return {
    name: file.name,
    content: shorten(content, maxChars, FILE_MARKER),
    parsedDelimiter: file.parsedDelimiter || delimiter,
    parsedLines: lines.slice(0, maxLines),
    isTruncatedInCache: contentTruncated || lines.length > maxLines,
    contentTruncated,
  };
}

// safeStorage.js absorbs quota errors and drops the key, so success is checked by reading back.
function tryWrite(storage, key, value) {
  try {
    storage.setItem(key, value);
    return storage.getItem(key) === value;
  } catch {
    return false;
  }
}

/** Saves the files, falling back to shorter copies. Returns 'full', 'compact' or 'none'. */
export function saveLogFiles(storage, files, delimiter) {
  const attempt = (chars, lines) =>
    tryWrite(storage, FILES_KEY, JSON.stringify(files.map((f) => toEntry(f, delimiter, chars, lines))));
  if (attempt(MAX_CONTENT_CHARS, MAX_PARSED_LINES)) return 'full';
  if (attempt(COMPACT_CONTENT_CHARS, 0)) return 'compact';
  // Many files at once: keep at least the names, which is what the full copies are looked up by.
  if (attempt(0, 0)) return 'compact';
  return 'none';
}

/** The stored text without the notice that a shortened copy ends with. */
export const stripMarker = (text) => (text || '').replace(/\n\n\.\.\. \[[^\]]* Truncated in Local Cache to Save Storage Space\]\s*$/, '');

export const isShortenedEntry = (file) => !!file && (!!file.contentTruncated || endsWithMarker(file.content, FILE_MARKER));

/** Pass storage to also recognise text shortened by an older version of workspace sharing, which left no marker. */
export function isShortenedText(text, storage) {
  if (!text) return false;
  if (endsWithMarker(text, TEXT_MARKER)) return true;
  if (!storage) return false;
  try {
    const session = JSON.parse(storage.getItem(SESSION_KEY));
    return !!session?.truncated && session.rawText === text;
  } catch {
    return false;
  }
}
