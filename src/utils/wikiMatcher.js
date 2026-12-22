/**
 * Utilities for normalizing hyphenated wiki #tags/slugs, extracting #tags
 * from Reflections and Wiki notes, and matching auto-linked entities inside
 * Scripture verses.
 */

export function slugifyWikiTag(input) {
  if (!input) return '';
  return String(input)
    .trim()
    .replace(/^#+/, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 120);
}

export function parseAliasesInput(raw) {
  if (!raw) return [];
  const items = Array.isArray(raw) ? raw : String(raw).split(/[\n,]+/);
  const seen = new Set();
  const cleaned = [];

  for (const item of items) {
    const trimmed = String(item || '').trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    cleaned.push(trimmed.slice(0, 120));
    if (cleaned.length >= 30) break;
  }

  return cleaned;
}

/**
 * Extract unique normalized lowercase hyphenated hashtags from text.
 * Requires tags to start with a letter so verse references like "#1" are ignored.
 */
export function extractHashtags(text) {
  if (!text) return [];
  const regex = /(^|[\s([{"'])#([a-zA-Z][a-zA-Z0-9-]*)/g;
  const slugs = new Set();
  let match;

  while ((match = regex.exec(String(text))) !== null) {
    const slug = slugifyWikiTag(match[2]);
    if (slug) {
      slugs.add(slug);
      if (slugs.size >= 50) break;
    }
  }

  return Array.from(slugs);
}

/**
 * Split plain text into alternating text and hashtag tokens for safe React rendering.
 */
export function tokenizeHashtags(text) {
  if (!text) return [];
  const str = String(text);
  const regex = /(^|[\s([{"'])#([a-zA-Z][a-zA-Z0-9-]*)/g;
  const tokens = [];
  let lastIndex = 0;
  let match;

  while ((match = regex.exec(str)) !== null) {
    const prefix = match[1];
    const rawTag = match[2];
    const hashStart = match.index + prefix.length;

    if (hashStart > lastIndex) {
      tokens.push({ type: 'text', value: str.slice(lastIndex, hashStart) });
    }

    const slug = slugifyWikiTag(rawTag);
    tokens.push({
      type: 'tag',
      slug,
      raw: `#${rawTag}`
    });

    lastIndex = hashStart + 1 + rawTag.length;
  }

  if (lastIndex < str.length) {
    tokens.push({ type: 'text', value: str.slice(lastIndex) });
  }

  return tokens;
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Build a compiled whole-word, longest-match-first matcher across all
 * entities that have `autoLink === true`.
 */
export function buildEntityMatcher(entities) {
  if (!Array.isArray(entities) || entities.length === 0) {
    return null;
  }

  // Track primary names first so exact primary names win over aliases on collisions
  const lookup = new Map();

  for (const entity of entities) {
    if (!entity || !entity.autoLink) continue;
    const primary = String(entity.name || '').trim();
    if (primary.length >= 2) {
      const key = primary.toLowerCase();
      if (!lookup.has(key)) {
        lookup.set(key, entity);
      }
    }
  }

  for (const entity of entities) {
    if (!entity || !entity.autoLink) continue;
    const aliases = Array.isArray(entity.aliases) ? entity.aliases : [];
    for (const alias of aliases) {
      const cleanAlias = String(alias || '').trim();
      if (cleanAlias.length < 2) continue;
      const key = cleanAlias.toLowerCase();
      if (!lookup.has(key)) {
        lookup.set(key, entity);
      }
    }
  }

  const terms = Array.from(lookup.keys()).sort((a, b) => b.length - a.length);
  if (terms.length === 0) {
    return null;
  }

  const pattern = terms.map(escapeRegExp).join('|');
  // Word-boundary aware matching (handles apostrophes/possessives cleanly like "Moses's")
  const regex = new RegExp(`(?<![A-Za-z0-9])(${pattern})(?![A-Za-z0-9])`, 'gi');

  return { regex, lookup };
}

/**
 * Tokenize a verse text segment into plain text and matched entity spans.
 */
export function tokenizeVerseWithEntities(text, matcher) {
  if (!text) return [];
  const str = String(text);
  if (!matcher || !matcher.regex || !matcher.lookup) {
    return [{ type: 'text', value: str }];
  }

  const regex = new RegExp(matcher.regex.source, matcher.regex.flags);
  const tokens = [];
  let lastIndex = 0;
  let match;

  while ((match = regex.exec(str)) !== null) {
    const matchedText = match[0];
    const entity = matcher.lookup.get(matchedText.toLowerCase());
    if (!entity) continue;

    if (match.index > lastIndex) {
      tokens.push({ type: 'text', value: str.slice(lastIndex, match.index) });
    }

    tokens.push({
      type: 'entity',
      value: matchedText,
      entity
    });

    lastIndex = match.index + matchedText.length;
  }

  if (lastIndex < str.length) {
    tokens.push({ type: 'text', value: str.slice(lastIndex) });
  }

  return tokens;
}

/**
 * Find the character range [start, end] for a manually tagged phrase inside a verse.
 * Matches case-insensitively so `occurrenceIndex` stays consistent with Reader selection
 * counting even when sentence-start capitalization differs.
 */
export function findPhraseRangeInText(text, phrase, occurrenceIndex = 0) {
  if (!text || !phrase) return null;
  const haystack = String(text).toLowerCase();
  const needle = String(phrase).trim().toLowerCase();
  if (!needle) return null;

  const matches = [];
  let pos = 0;
  while (pos <= haystack.length - needle.length) {
    const found = haystack.indexOf(needle, pos);
    if (found === -1) break;
    matches.push({ start: found, end: found + needle.length });
    pos = found + needle.length;
  }

  if (matches.length === 0) return null;

  const idx = Number.isInteger(occurrenceIndex) && occurrenceIndex >= 0 ? occurrenceIndex : 0;
  return matches[idx] || matches[0];
}

/**
 * Tokenize a verse into manually tagged phrase highlights (highest priority)
 * and auto-linked wiki entity spans on the remaining plain-text segments.
 * Prevents nested interactive buttons and merges multiple entities tagged to
 * the exact same phrase span.
 */
export function tokenizeVerseWithPhrasesAndEntities(
  text,
  phraseLinks = [],
  matcher = null,
  autoLinkEnabled = true
) {
  if (!text) return [];
  const str = String(text);

  // 1. Resolve all phrase spans and group links sharing identical [start, end]
  const spanMap = new Map();
  if (Array.isArray(phraseLinks)) {
    for (const entry of phraseLinks) {
      if (!entry?.link?.phrase || !entry?.entity) continue;
      const range = findPhraseRangeInText(str, entry.link.phrase, entry.link.occurrenceIndex || 0);
      if (!range) continue;

      const key = `${range.start}:${range.end}`;
      if (!spanMap.has(key)) {
        spanMap.set(key, {
          start: range.start,
          end: range.end,
          links: [entry]
        });
      } else {
        const group = spanMap.get(key);
        if (!group.links.some((existing) => existing.link.id === entry.link.id)) {
          group.links.push(entry);
        }
      }
    }
  }

  // Sort by start ascending, then longest span first, dropping partial overlaps
  const sortedSpans = Array.from(spanMap.values()).sort((a, b) => {
    if (a.start !== b.start) return a.start - b.start;
    return (b.end - b.start) - (a.end - a.start);
  });

  const resolvedSpans = [];
  let cursor = 0;
  for (const span of sortedSpans) {
    if (span.start < cursor) continue;
    resolvedSpans.push(span);
    cursor = span.end;
  }

  // 2. Interleave phrase tokens with auto-linked entity tokens on plain gaps
  const tokens = [];
  let pos = 0;

  const pushGap = (gapText) => {
    if (!gapText) return;
    if (autoLinkEnabled && matcher) {
      tokens.push(...tokenizeVerseWithEntities(gapText, matcher));
    } else {
      tokens.push({ type: 'text', value: gapText });
    }
  };

  for (const span of resolvedSpans) {
    if (span.start > pos) {
      pushGap(str.slice(pos, span.start));
    }
    tokens.push({
      type: 'phrase',
      value: str.slice(span.start, span.end),
      links: span.links
    });
    pos = span.end;
  }

  if (pos < str.length) {
    pushGap(str.slice(pos));
  }

  return tokens;
}

/**
 * Inspect text before the caret to determine if the user is currently typing a #tag.
 * Returns { query, startIndex, endIndex } or null.
 */
export function getActiveHashtagQuery(text, cursorPos) {
  if (typeof text !== 'string' || typeof cursorPos !== 'number' || cursorPos < 1) {
    return null;
  }
  const beforeCursor = text.slice(0, cursorPos);
  const match = beforeCursor.match(/(^|[\s([{"'])#([a-zA-Z0-9-]*)$/);
  if (!match) return null;

  const prefixLen = match[1].length;
  const startIndex = match.index + prefixLen;
  return {
    query: match[2],
    startIndex,
    endIndex: cursorPos
  };
}

