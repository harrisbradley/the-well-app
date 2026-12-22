import React from 'react';
import { tokenizeVerseWithPhrasesAndEntities } from '../utils/wikiMatcher';
import { getCategoryMeta } from '../data/wikiCategories';

/**
 * Renders a Scripture text segment with both:
 * 1. Manually tagged phrase highlights (.wiki-phrase-link)
 * 2. Auto-linked wiki entity spans (.wiki-auto-link)
 *
 * Clicking either stops propagation so it opens WikiQuickPeek without toggling
 * verse selection.
 */
export default function WikiVerseText({
  text,
  matcher,
  phraseLinks = [],
  enabled = true,
  onEntityClick,
  onPhraseClick
}) {
  if (!text) return null;
  const hasPhrases = Array.isArray(phraseLinks) && phraseLinks.length > 0;
  if (!enabled || (!matcher && !hasPhrases)) {
    return <>{text}</>;
  }

  const tokens = tokenizeVerseWithPhrasesAndEntities(
    text,
    hasPhrases ? phraseLinks : [],
    matcher,
    true
  );

  return tokens.map((tok, idx) => {
    if (tok.type === 'text') {
      return <React.Fragment key={idx}>{tok.value}</React.Fragment>;
    }

    if (tok.type === 'phrase') {
      const primary = tok.links[0]?.entity;
      const catMeta = getCategoryMeta(primary?.category);
      const tagSummary = tok.links
        .map((item) => `${getCategoryMeta(item.entity.category).icon} #${item.entity.slug}`)
        .join(', ');

      return (
        <button
          key={idx}
          type="button"
          className="wiki-phrase-link"
          style={{ '--wiki-accent': catMeta.color }}
          title={`Tagged phrase → ${tagSummary} (Click to peek)`}
          onClick={(e) => {
            e.stopPropagation();
            if (onPhraseClick) {
              onPhraseClick(tok.links, tok.value);
            } else if (primary) {
              onEntityClick?.(primary);
            }
          }}
        >
          {tok.value}
        </button>
      );
    }

    const catMeta = getCategoryMeta(tok.entity.category);

    return (
      <button
        key={idx}
        type="button"
        className="wiki-auto-link"
        style={{ '--wiki-accent': catMeta.color }}
        title={`${catMeta.icon} ${tok.entity.name} (#${tok.entity.slug}) — Click to peek`}
        onClick={(e) => {
          e.stopPropagation();
          onEntityClick?.(tok.entity);
        }}
      >
        {tok.value}
      </button>
    );
  });
}
