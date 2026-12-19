/**
 * Shared Scripture verse-range parsing and passage resolution helpers
 * used across the Wiki pages and Reader views.
 */

export function parseVerseRange(rangeStr, maxVerses = 200) {
  if (!rangeStr) return [];
  const versesSet = new Set();
  const parts = String(rangeStr).split(',');

  parts.forEach((part) => {
    const cleanPart = part.trim();
    if (!cleanPart) return;

    if (cleanPart.includes('-')) {
      const [startStr, endStr] = cleanPart.split('-');
      const start = parseInt(startStr, 10);
      const end = parseInt(endStr, 10);
      if (!Number.isNaN(start) && !Number.isNaN(end)) {
        const min = Math.min(start, end);
        const max = Math.max(start, end);
        for (let i = min; i <= Math.min(max, maxVerses); i++) {
          versesSet.add(String(i));
        }
      }
    } else {
      const val = parseInt(cleanPart, 10);
      if (!Number.isNaN(val)) {
        versesSet.add(String(val));
      }
    }
  });

  return Array.from(versesSet);
}

export function formatVerseRange(versesArray) {
  if (!versesArray || versesArray.length === 0) return '';
  const sorted = [...versesArray]
    .map((v) => parseInt(v, 10))
    .filter((v) => !Number.isNaN(v))
    .sort((a, b) => a - b);

  if (sorted.length === 0) return '';

  const ranges = [];
  let start = sorted[0];
  let end = sorted[0];

  for (let i = 1; i < sorted.length; i++) {
    if (sorted[i] === end + 1) {
      end = sorted[i];
    } else if (sorted[i] !== end) {
      ranges.push(start === end ? `${start}` : `${start}-${end}`);
      start = sorted[i];
      end = sorted[i];
    }
  }
  ranges.push(start === end ? `${start}` : `${start}-${end}`);
  return ranges.join(', ');
}

export function cleanScriptureText(rawText) {
  if (!rawText) return '';
  return String(rawText)
    .replace(/^\*/, '')
    .replace(/\[HEADING\].*?\[\/HEADING\]/g, ' ')
    .replace(/\[\/?POETRY_INDENT\]/g, ' ')
    .replace(/\[\/?POETRY\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function resolvePassageVerses(bookId, chapter, verseRangeStr, customChapters, bookCache) {
  if (!bookId || !chapter) return { versesList: [], translation: null };

  const chKey = String(chapter);
  const customChapterVerses = customChapters?.[`${bookId}_${chKey}`];
  const drChapterVerses = bookCache?.[bookId]?.[chKey];
  const activeVerseMap = customChapterVerses || drChapterVerses;
  const translation = customChapterVerses
    ? 'RSV-CE Copy'
    : drChapterVerses
      ? 'Douay-Rheims'
      : null;

  if (!activeVerseMap) {
    return { versesList: [], translation: null };
  }

  const targetVerses = parseVerseRange(verseRangeStr);
  const versesList = targetVerses
    .map((vNum) => {
      const raw = activeVerseMap[String(vNum)];
      if (!raw) return null;
      return {
        num: String(vNum),
        text: cleanScriptureText(raw)
      };
    })
    .filter(Boolean);

  return { versesList, translation };
}
