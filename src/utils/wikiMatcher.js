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
