import React, { useState, useRef, useMemo, useId } from 'react';
import { getActiveHashtagQuery } from '../utils/wikiMatcher';
import { getCategoryMeta } from '../data/wikiCategories';

/**
 * Drop-in textarea with live `#tag` wiki autocomplete dropdown.
 * Supports keyboard navigation (ArrowUp/ArrowDown/Enter/Tab/Escape)
 * and mouse/touch selection while preserving parent onKeyDown shortcuts.
 */
export default function WikiHashtagTextarea({
  value,
  onChange,
  entities = [],
  onKeyDown,
  menuPosition = 'above', // 'above' | 'below'
  id,
  className = 'input-field',
  placeholder,
  style,
  ...rest
}) {
  const textareaRef = useRef(null);
  const listboxId = useId();
  const [activeQuery, setActiveQuery] = useState(null);
  const [highlightedIndex, setHighlightedIndex] = useState(0);

  const suggestions = useMemo(() => {
    if (!activeQuery || !Array.isArray(entities) || entities.length === 0) {
      return [];
    }
    const q = activeQuery.query.trim().toLowerCase();

    const scored = [];
    for (const entity of entities) {
      const slug = (entity.slug || '').toLowerCase();
      const name = (entity.name || '').toLowerCase();
      const aliases = Array.isArray(entity.aliases)
        ? entity.aliases.map((a) => a.toLowerCase())
        : [];

      if (!q) {
        scored.push({ entity, rank: 2 });
        continue;
      }

      if (slug.startsWith(q) || name.startsWith(q)) {
        scored.push({ entity, rank: 0 });
      } else if (
        slug.includes(q) ||
        name.includes(q) ||
        aliases.some((a) => a.includes(q))
      ) {
        scored.push({ entity, rank: 1 });
      }
    }

    scored.sort((a, b) => {
      if (a.rank !== b.rank) return a.rank - b.rank;
      return (a.entity.name || '').localeCompare(b.entity.name || '');
    });

    return scored.slice(0, 6).map((s) => s.entity);
  }, [activeQuery, entities]);

  const isMenuOpen = Boolean(activeQuery && suggestions.length > 0);
  const safeHighlightIndex =
    suggestions.length > 0 ? Math.min(highlightedIndex, suggestions.length - 1) : 0;

  const updateQueryFromEl = (el, nextText) => {
    const pos = el?.selectionStart ?? nextText.length;
    const found = getActiveHashtagQuery(nextText, pos);
    setActiveQuery(found);
    setHighlightedIndex(0);
  };

  const handleChange = (e) => {
    onChange?.(e);
    updateQueryFromEl(e.target, e.target.value);
  };

  const handleSelectOrClick = (e) => {
    updateQueryFromEl(e.target, e.target.value);
  };

  const insertSuggestion = (entity) => {
    if (!activeQuery || !entity?.slug) return;
    const currentText = String(value || '');
    const before = currentText.slice(0, activeQuery.startIndex);
    const after = currentText.slice(activeQuery.endIndex);
    const insertion = `#${entity.slug} `;
    const nextValue = `${before}${insertion}${after}`;
    const nextCaret = before.length + insertion.length;

    onChange?.({ target: { value: nextValue } });
    setActiveQuery(null);
    setHighlightedIndex(0);

    requestAnimationFrame(() => {
      if (textareaRef.current) {
        textareaRef.current.focus();
        textareaRef.current.setSelectionRange(nextCaret, nextCaret);
      }
    });
  };

  const handleKeyDownInternal = (e) => {
    if (isMenuOpen) {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        setHighlightedIndex((prev) => (prev + 1) % suggestions.length);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        setHighlightedIndex((prev) => (prev - 1 + suggestions.length) % suggestions.length);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        // Let Ctrl/Cmd+Enter still pass through to submit form if desired
        if (!(e.ctrlKey || e.metaKey)) {
          e.preventDefault();
          insertSuggestion(suggestions[safeHighlightIndex]);
          return;
        }
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        setActiveQuery(null);
        return;
      }
    }

    onKeyDown?.(e);
  };

  return (
    <div style={{ position: 'relative', width: '100%' }}>
      <textarea
        ref={textareaRef}
        id={id}
        className={className}
        value={value}
        onChange={handleChange}
        onClick={handleSelectOrClick}
        onKeyUp={(e) => {
          if (['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) {
            handleSelectOrClick(e);
          }
        }}
        onKeyDown={handleKeyDownInternal}
        onBlur={() => {
          // Small delay lets option clicks settle cleanly
          setTimeout(() => setActiveQuery(null), 120);
        }}
        placeholder={placeholder}
        style={style}
        aria-autocomplete="list"
        aria-expanded={isMenuOpen}
        aria-controls={isMenuOpen ? listboxId : undefined}
        aria-activedescendant={
          isMenuOpen ? `${listboxId}-opt-${safeHighlightIndex}` : undefined
        }
        {...rest}
      />

      {isMenuOpen && (
        <ul
          id={listboxId}
          role="listbox"
          aria-label="Wiki tag suggestions"
          style={{
            position: 'absolute',
            left: 0,
            right: 0,
            ...(menuPosition === 'below'
              ? { top: 'calc(100% + 4px)' }
              : { bottom: 'calc(100% + 4px)' }),
            zIndex: 40,
            listStyle: 'none',
            margin: 0,
            padding: '4px',
            borderRadius: '8px',
            background: '#12171E',
            border: '1px solid rgba(229, 193, 88, 0.35)',
            boxShadow: '0 12px 32px rgba(0, 0, 0, 0.72)',
            maxHeight: '220px',
            overflowY: 'auto'
          }}
        >
          {suggestions.map((entity, idx) => {
            const cat = getCategoryMeta(entity.category);
            const active = idx === safeHighlightIndex;
            return (
              <li
                key={entity.id}
                id={`${listboxId}-opt-${idx}`}
                role="option"
                aria-selected={active}
                onMouseDown={(e) => {
                  e.preventDefault();
                  insertSuggestion(entity);
                }}
                onMouseEnter={() => setHighlightedIndex(idx)}
                style={{
                  padding: '7px 10px',
                  borderRadius: '6px',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '8px',
                  background: active ? `${cat.color}22` : 'transparent',
                  border: active ? `1px solid ${cat.color}55` : '1px solid transparent'
                }}
              >
                <div style={{ minWidth: 0, display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <span>{cat.icon}</span>
                  <span
                    style={{
                      fontSize: '12.5px',
                      fontWeight: 600,
                      color: 'var(--text-ivory)',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis'
                    }}
                  >
                    {entity.name}
                  </span>
                </div>
                <code
                  style={{
                    fontSize: '11px',
                    color: cat.color,
                    flexShrink: 0
                  }}
                >
                  #{entity.slug}
                </code>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
