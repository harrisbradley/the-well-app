import React, { useState, useEffect, useRef, useId, useMemo } from 'react';
import { getCategoryMeta } from '../data/wikiCategories';
import { slugifyWikiTag } from '../utils/wikiMatcher';

/**
 * Modal tag picker allowing the user to attach or detach Wiki entities
 * on the currently selected Scripture verse(s), or quick-create a new entity.
 */
export default function WikiTagPicker({
  open,
  bookName,
  chapter,
  verseRange,
  phrase = null,
  entities,
  activeLinks = [],
  onClose,
  onToggleEntity,
  onRequestCreateNew
}) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const [search, setSearch] = useState('');
  const [linkNote, setLinkNote] = useState('');
  const [busyEntityId, setBusyEntityId] = useState(null);

  useEffect(() => {
    if (!open) return;
    setSearch('');
    setLinkNote('');
    setBusyEntityId(null);
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    const handleClose = () => {
      dialog.returnValue = '';
      onClose?.();
    };
    dialog.addEventListener('close', handleClose);

    let removeFallback = null;
    if (typeof HTMLDialogElement !== 'undefined' && !('closedBy' in HTMLDialogElement.prototype)) {
      let pressedOutside = false;
      const isOutside = (e) => {
        const rect = dialog.getBoundingClientRect();
        return (
          e.clientX < rect.left ||
          e.clientX > rect.right ||
          e.clientY < rect.top ||
          e.clientY > rect.bottom
        );
      };
      const onPointerDown = (e) => {
        pressedOutside = isOutside(e);
      };
      const onPointerUp = (e) => {
        if (pressedOutside && isOutside(e)) {
          dialog.close();
        }
      };
      dialog.addEventListener('pointerdown', onPointerDown);
      dialog.addEventListener('pointerup', onPointerUp);
      removeFallback = () => {
        dialog.removeEventListener('pointerdown', onPointerDown);
        dialog.removeEventListener('pointerup', onPointerUp);
      };
    }

    return () => {
      dialog.removeEventListener('close', handleClose);
      removeFallback?.();
    };
  }, [onClose]);

  const activeLinkByEntityId = useMemo(() => {
    const map = new Map();
    for (const link of activeLinks) {
      map.set(link.entityId, link);
    }
    return map;
  }, [activeLinks]);

  const filteredEntities = useMemo(() => {
    const q = search.trim().toLowerCase().replace(/^#/, '');
    if (!q) return entities;
    return entities.filter((e) => {
      if ((e.name || '').toLowerCase().includes(q)) return true;
      if ((e.slug || '').toLowerCase().includes(q)) return true;
      if (Array.isArray(e.aliases) && e.aliases.some((a) => a.toLowerCase().includes(q))) return true;
      return false;
    });
  }, [entities, search]);

  const handleToggle = async (entity) => {
    setBusyEntityId(entity.id);
    try {
      const existingLink = activeLinkByEntityId.get(entity.id) || null;
      await onToggleEntity(entity, existingLink, linkNote);
      if (!existingLink) {
        setLinkNote('');
      }
    } finally {
      setBusyEntityId(null);
    }
  };

  const trimmedSearch = search.trim().replace(/^#/, '');
  const suggestedSlug = slugifyWikiTag(trimmedSearch);

  return (
    <dialog
      ref={dialogRef}
      className="wiki-dialog"
      closedby="any"
      aria-labelledby={titleId}
    >
      <div style={{ padding: '22px' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            marginBottom: '14px',
            paddingBottom: '12px',
            borderBottom: '1px solid rgba(229, 193, 88, 0.14)'
          }}
        >
          <div>
            <h1
              id={titleId}
              style={{
                fontFamily: 'var(--font-serif)',
                fontSize: '20px',
                color: 'var(--color-sacred-gold)',
                margin: 0
              }}
            >
              {phrase ? 'Tag Scripture Phrase' : 'Tag Scripture Passage'}
            </h1>
            <p style={{ fontSize: '12px', color: 'var(--text-slate)', marginTop: '3px' }}>
              📖 {bookName} {chapter}:{verseRange}
            </p>
            {phrase && (
              <p
                style={{
                  marginTop: '8px',
                  padding: '6px 10px',
                  borderRadius: '6px',
                  background: 'rgba(229, 193, 88, 0.1)',
                  borderLeft: '3px solid var(--color-sacred-gold)',
                  fontFamily: 'var(--font-serif)',
                  fontStyle: 'italic',
                  fontSize: '13.5px',
                  color: '#ECE8E1',
                  lineHeight: 1.45
                }}
              >
                &ldquo;{phrase}&rdquo;
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close tag picker"
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--text-slate)',
              fontSize: '18px',
              cursor: 'pointer',
              padding: '4px 8px'
            }}
          >
            ✕
          </button>
        </div>

        {/* Search + Optional Note */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', marginBottom: '14px' }}>
          <input
            type="search"
            className="input-field"
            placeholder="Search wiki entries or type a new name (e.g. Moses)..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            autoFocus
            style={{ padding: '9px 12px', fontSize: '13px' }}
          />
          <input
            type="text"
            className="input-field"
            placeholder="Optional context note for this link (e.g. 'Calling at the burning bush')..."
            value={linkNote}
            onChange={(e) => setLinkNote(e.target.value)}
            maxLength={1000}
            style={{ padding: '7px 12px', fontSize: '12px' }}
          />
        </div>

        {/* Quick Create CTA */}
        <button
          type="button"
          onClick={() => {
            const initial = trimmedSearch;
            dialogRef.current?.close();
            onRequestCreateNew?.(initial);
          }}
          style={{
            width: '100%',
            padding: '9px 12px',
            marginBottom: '12px',
            borderRadius: '8px',
            border: '1px dashed rgba(229, 193, 88, 0.45)',
            background: 'rgba(229, 193, 88, 0.08)',
            color: 'var(--color-sacred-gold)',
            fontSize: '12px',
            fontWeight: 600,
            cursor: 'pointer',
            textAlign: 'left'
          }}
        >
          {trimmedSearch
            ? `+ Create new Wiki entry "${trimmedSearch}" (#${suggestedSlug || 'entry'}) & tag this ${phrase ? 'phrase' : 'passage'}`
            : `+ Create new Wiki entry & tag this ${phrase ? 'phrase' : 'passage'}`}
        </button>

        {/* Entities Checklist */}
        <div
          style={{
            maxHeight: '280px',
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: '6px'
          }}
        >
          {filteredEntities.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '24px 12px', color: 'var(--text-dim)', fontSize: '13px' }}>
              {entities.length === 0
                ? 'Your Wiki is empty — use the button above to create your first entry!'
                : 'No matching wiki entries found.'}
            </div>
          ) : (
            filteredEntities.map((entity) => {
              const catMeta = getCategoryMeta(entity.category);
              const isLinked = activeLinkByEntityId.has(entity.id);
              const isBusy = busyEntityId === entity.id;

              return (
                <button
                  key={entity.id}
                  type="button"
                  disabled={isBusy}
                  onClick={() => handleToggle(entity)}
                  style={{
                    width: '100%',
                    padding: '10px 12px',
                    borderRadius: '8px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '10px',
                    textAlign: 'left',
                    cursor: 'pointer',
                    background: isLinked ? `${catMeta.color}1C` : 'rgba(255, 255, 255, 0.03)',
                    border: isLinked
                      ? `1px solid ${catMeta.color}88`
                      : '1px solid rgba(255, 255, 255, 0.08)',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                      <span>{catMeta.icon}</span>
                      <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-ivory)' }}>
                        {entity.name}
                      </span>
                      <code style={{ fontSize: '11px', color: catMeta.color }}>#{entity.slug}</code>
                    </div>
                    {entity.summary && (
                      <div
                        style={{
                          fontSize: '11px',
                          color: 'var(--text-slate)',
                          marginTop: '2px',
                          whiteSpace: 'nowrap',
                          overflow: 'hidden',
                          textOverflow: 'ellipsis'
                        }}
                      >
                        {entity.summary}
                      </div>
                    )}
                  </div>
                  <span
                    style={{
                      fontSize: '11px',
                      fontWeight: 700,
                      flexShrink: 0,
                      padding: '3px 8px',
                      borderRadius: '10px',
                      background: isLinked ? catMeta.color : 'rgba(255, 255, 255, 0.06)',
                      color: isLinked ? 'var(--bg-midnight)' : 'var(--text-slate)'
                    }}
                  >
                    {isBusy ? '...' : isLinked ? '✓ Tagged' : '+ Tag'}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '14px' }}>
          <button
            type="button"
            className="btn btn-primary"
            onClick={() => dialogRef.current?.close()}
            style={{ padding: '8px 18px', fontSize: '13px' }}
          >
            Done
          </button>
        </div>
      </div>
    </dialog>
  );
}
