import React from 'react';
import { tokenizeHashtags } from '../utils/wikiMatcher';
import { getCategoryMeta } from '../data/wikiCategories';

/**
 * Renders inline text with clickable #hyphenated-slug wiki pills.
 * Reused in WikiMarkdown, Reader reflections, and ReflectionsAndBookmarks.
 */
export function HashtagText({ text, entityBySlug, onTagClick }) {
  const tokens = tokenizeHashtags(text);
  if (tokens.length === 0) return null;

  return tokens.map((tok, idx) => {
    if (tok.type === 'text') {
      return <React.Fragment key={idx}>{tok.value}</React.Fragment>;
    }

    const matched = entityBySlug?.get(tok.slug) || null;
    const catMeta = matched ? getCategoryMeta(matched.category) : null;
    const accent = catMeta?.color || '#94A3B8';

    return (
      <button
        key={idx}
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onTagClick?.(matched, tok.slug);
        }}
        title={
          matched
            ? `${matched.name} (${catMeta.label})${matched.summary ? ` — ${matched.summary}` : ''}`
            : `Create wiki entry for #${tok.slug}`
        }
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: '3px',
          padding: '1px 7px',
          margin: '0 2px',
          borderRadius: '10px',
          fontSize: '0.9em',
          fontFamily: 'var(--font-sans)',
          fontWeight: 600,
          lineHeight: 1.4,
          cursor: 'pointer',
          verticalAlign: 'baseline',
          background: matched ? `${accent}1F` : 'rgba(148, 163, 184, 0.12)',
          color: matched ? accent : 'var(--text-slate)',
          border: matched
            ? `1px solid ${accent}55`
            : '1px dashed rgba(148, 163, 184, 0.4)',
          transition: 'background 0.15s ease, border-color 0.15s ease'
        }}
      >
        {matched ? `${catMeta.icon} #${matched.slug}` : `#${tok.slug}`}
      </button>
    );
  });
}

/**
 * Parse inline markdown (**bold**, *italic*, `code`) + #tags safely into React nodes.
 */
function renderInlineMarkdown(line, entityBySlug, onTagClick, keyPrefix = 'in') {
  if (!line) return null;
  const inlineRegex = /(\*\*[^*]+\*\*|\*[^*\n]+\*|`[^`]+`)/g;
  const parts = String(line).split(inlineRegex);

  return parts.map((part, idx) => {
    const key = `${keyPrefix}-${idx}`;
    if (!part) return null;

    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={key} style={{ color: 'var(--text-ivory)', fontWeight: 700 }}>
          <HashtagText
            text={part.slice(2, -2)}
            entityBySlug={entityBySlug}
            onTagClick={onTagClick}
          />
        </strong>
      );
    }

    if (part.startsWith('*') && part.endsWith('*') && part.length > 2) {
      return (
        <em key={key} style={{ color: '#E2DCD2', fontStyle: 'italic' }}>
          <HashtagText
            text={part.slice(1, -1)}
            entityBySlug={entityBySlug}
            onTagClick={onTagClick}
          />
        </em>
      );
    }

    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={key}
          style={{
            background: 'rgba(229, 193, 88, 0.1)',
            color: 'var(--color-sacred-gold)',
            padding: '1px 6px',
            borderRadius: '4px',
            fontSize: '0.9em',
            fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace'
          }}
        >
          {part.slice(1, -1)}
        </code>
      );
    }

    return (
      <HashtagText
        key={key}
        text={part}
        entityBySlug={entityBySlug}
        onTagClick={onTagClick}
      />
    );
  });
}

/**
 * Zero-dependency, XSS-safe light Markdown renderer for Wiki profile notes.
 * Supports headings (#, ##, ###), blockquotes (>), unordered/ordered lists,
 * bold, italic, inline code, and clickable #slug wiki links.
 */
export default function WikiMarkdown({ content, entityBySlug, onTagClick }) {
  if (!content || !String(content).trim()) {
    return (
      <p style={{ color: 'var(--text-dim)', fontStyle: 'italic', fontSize: '14px' }}>
        No study notes written yet. Click Edit to add reflections, typology, or #tag cross-links.
      </p>
    );
  }

  const lines = String(content).replace(/\r\n/g, '\n').split('\n');
  const blocks = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Headings (#, ##, ###)
    const headingMatch = trimmed.match(/^(#{1,3})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const headingText = headingMatch[2];
      const fontSize = level === 1 ? '22px' : level === 2 ? '18px' : '15px';
      const HeadingTag = level === 1 ? 'h2' : level === 2 ? 'h3' : 'h4';
      blocks.push(
        <HeadingTag
          key={`h-${i}`}
          style={{
            fontFamily: 'var(--font-serif)',
            fontSize,
            color: 'var(--color-sacred-gold)',
            marginTop: blocks.length === 0 ? '0' : '18px',
            marginBottom: '8px',
            fontWeight: 600
          }}
        >
          {renderInlineMarkdown(headingText, entityBySlug, onTagClick, `h-${i}`)}
        </HeadingTag>
      );
      i += 1;
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,})$/.test(trimmed)) {
      blocks.push(
        <hr
          key={`hr-${i}`}
          style={{
            border: 'none',
            borderTop: '1px solid rgba(229, 193, 88, 0.16)',
            margin: '16px 0'
          }}
        />
      );
      i += 1;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines = [];
      const startIdx = i;
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push(
        <blockquote
          key={`bq-${startIdx}`}
          style={{
            borderLeft: '3px solid var(--color-sacred-gold)',
            padding: '8px 14px',
            margin: '12px 0',
            background: 'rgba(229, 193, 88, 0.05)',
            borderRadius: '0 6px 6px 0',
            color: '#E2DCD2',
            fontFamily: 'var(--font-serif)',
            fontStyle: 'italic',
            lineHeight: 1.7
          }}
        >
          {quoteLines.map((qLine, qIdx) => (
            <p key={qIdx} style={{ margin: qIdx === 0 ? 0 : '6px 0 0 0' }}>
              {renderInlineMarkdown(qLine, entityBySlug, onTagClick, `bq-${startIdx}-${qIdx}`)}
            </p>
          ))}
        </blockquote>
      );
      continue;
    }

    // Unordered list
    if (/^[-*]\s+/.test(trimmed)) {
      const listItems = [];
      const startIdx = i;
      while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
        listItems.push(lines[i].trim().replace(/^[-*]\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ul
          key={`ul-${startIdx}`}
          style={{
            paddingLeft: '22px',
            margin: '10px 0',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
            color: 'var(--text-ivory)',
            lineHeight: 1.65
          }}
        >
          {listItems.map((item, idx) => (
            <li key={idx}>
              {renderInlineMarkdown(item, entityBySlug, onTagClick, `ul-${startIdx}-${idx}`)}
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Ordered list
    if (/^\d+\.\s+/.test(trimmed)) {
      const listItems = [];
      const startIdx = i;
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        listItems.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push(
        <ol
          key={`ol-${startIdx}`}
          style={{
            paddingLeft: '22px',
            margin: '10px 0',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px',
            color: 'var(--text-ivory)',
            lineHeight: 1.65
          }}
        >
          {listItems.map((item, idx) => (
            <li key={idx}>
              {renderInlineMarkdown(item, entityBySlug, onTagClick, `ol-${startIdx}-${idx}`)}
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Paragraph (collect consecutive plain lines)
    const paraLines = [];
    const startIdx = i;
    while (
      i < lines.length &&
      lines[i].trim() !== '' &&
      !/^(#{1,3}\s+|>\s?|[-*]\s+|\d+\.\s+|-{3,}|\*{3,})/.test(lines[i].trim())
    ) {
      paraLines.push(lines[i]);
      i += 1;
    }

    blocks.push(
      <p
        key={`p-${startIdx}`}
        style={{
          margin: blocks.length === 0 ? '0 0 12px 0' : '10px 0',
          color: 'var(--text-ivory)',
          fontSize: '14.5px',
          lineHeight: 1.7
        }}
      >
        {paraLines.map((pLine, pIdx) => (
          <React.Fragment key={pIdx}>
            {pIdx > 0 && <br />}
            {renderInlineMarkdown(pLine, entityBySlug, onTagClick, `p-${startIdx}-${pIdx}`)}
          </React.Fragment>
        ))}
      </p>
    );
  }

  return <div>{blocks}</div>;
}
