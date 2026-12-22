import React from 'react';
import { tokenizeVerseWithEntities } from '../utils/wikiMatcher';
import { getCategoryMeta } from '../data/wikiCategories';

/**
 * Renders a Scripture text segment with subtle, clickable auto-linked wiki spans.
 * Clicking an auto-linked entity stops propagation so it opens WikiQuickPeek
 * without toggling verse selection.
 */
export default function WikiVerseText({ text, matcher, enabled = true, onEntityClick }) {
  if (!text) return null;
  if (!enabled || !matcher) {
    return <>{text}</>;
  }

  const tokens = tokenizeVerseWithEntities(text, matcher);

  return tokens.map((tok, idx) => {
    if (tok.type === 'text') {
      return <React.Fragment key={idx}>{tok.value}</React.Fragment>;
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
