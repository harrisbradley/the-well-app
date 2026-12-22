import React, { useEffect, useRef, useId } from 'react';
import { getCategoryMeta } from '../data/wikiCategories';
import WikiMarkdown from './WikiMarkdown';

/**
 * Quick-Peek modal preview for a clicked Wiki entity inside the Reader.
 * Keeps the user in their current chapter while displaying summary, aliases,
 * notes preview, auto-link toggle, and a direct CTA to the full /wiki/:slug page.
 */
export default function WikiQuickPeek({
  entity,
  linkedVerseCount = 0,
  entityBySlug,
  onClose,
  onOpenFullPage,
  onToggleAutoLink,
  onSelectTag
}) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const isOpen = Boolean(entity);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (isOpen && !dialog.open) {
      dialog.showModal();
    } else if (!isOpen && dialog.open) {
      dialog.close();
    }
  }, [isOpen]);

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

  const catMeta = entity ? getCategoryMeta(entity.category) : null;

  return (
    <dialog
      ref={dialogRef}
      className="wiki-dialog"
      closedby="any"
      aria-labelledby={titleId}
    >
      {entity && (
        <div style={{ padding: '24px' }}>
          {/* Header */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'flex-start',
              gap: '12px',
              paddingBottom: '14px',
              borderBottom: `1px solid ${catMeta.color}30`
            }}
          >
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '6px' }}>
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    textTransform: 'uppercase',
                    letterSpacing: '0.06em',
                    padding: '2px 8px',
                    borderRadius: '10px',
                    background: `${catMeta.color}22`,
                    color: catMeta.color,
                    border: `1px solid ${catMeta.color}55`
                  }}
                >
                  {catMeta.icon} {catMeta.label}
                </span>
                <code
                  style={{
                    fontSize: '12px',
                    color: 'var(--text-slate)',
                    background: 'rgba(255, 255, 255, 0.05)',
                    padding: '2px 7px',
                    borderRadius: '6px'
                  }}
                >
                  #{entity.slug}
                </code>
              </div>

              <h1
                id={titleId}
                style={{
                  fontFamily: 'var(--font-serif)',
                  fontSize: '26px',
                  color: 'var(--text-ivory)',
                  margin: 0,
                  lineHeight: 1.2
                }}
              >
                {entity.name}
              </h1>

              {Array.isArray(entity.aliases) && entity.aliases.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '8px' }}>
                  <span style={{ fontSize: '11px', color: 'var(--text-dim)' }}>Also known as:</span>
                  {entity.aliases.map((alias, idx) => (
                    <span
                      key={idx}
                      style={{
                        fontSize: '11px',
                        color: 'var(--text-slate)',
                        background: 'rgba(255, 255, 255, 0.05)',
                        padding: '1px 7px',
                        borderRadius: '6px',
                        border: '1px solid rgba(255, 255, 255, 0.08)'
                      }}
                    >
                      {alias}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <button
              type="button"
              onClick={() => dialogRef.current?.close()}
              aria-label="Close wiki preview"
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

          {/* Summary */}
          {entity.summary && (
            <p
              style={{
                marginTop: '14px',
                fontSize: '14.5px',
                lineHeight: 1.6,
                color: '#ECE8E1',
                fontStyle: 'italic'
              }}
            >
              {entity.summary}
            </p>
          )}

          {/* Notes Preview */}
          <div
            style={{
              marginTop: '16px',
              padding: '14px',
              borderRadius: '8px',
              background: 'rgba(8, 10, 12, 0.55)',
              border: '1px solid rgba(229, 193, 88, 0.12)',
              maxHeight: '220px',
              overflowY: 'auto'
            }}
          >
            <WikiMarkdown
              content={entity.notes}
              entityBySlug={entityBySlug}
              onTagClick={(matched, slug) => {
                onSelectTag?.(matched, slug);
              }}
            />
          </div>

          {/* Stats & Auto-link Quick Toggle */}
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '12px',
              marginTop: '16px',
              paddingTop: '12px',
              borderTop: '1px solid rgba(229, 193, 88, 0.1)'
            }}
          >
            <span style={{ fontSize: '12px', color: 'var(--text-slate)' }}>
              📖 <strong style={{ color: 'var(--color-sacred-gold)' }}>{linkedVerseCount}</strong> tagged{' '}
              {linkedVerseCount === 1 ? 'passage' : 'passages'}
            </span>

            <label
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '7px',
                fontSize: '12px',
                color: 'var(--text-slate)',
                cursor: 'pointer'
              }}
            >
              <input
                type="checkbox"
                checked={Boolean(entity.autoLink)}
                onChange={() => onToggleAutoLink?.(entity)}
                style={{ accentColor: 'var(--color-sacred-gold)', width: '14px', height: '14px' }}
              />
              Auto-link in Reader
            </label>
          </div>

          {/* Actions */}
          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '18px' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => dialogRef.current?.close()}
              style={{ padding: '8px 16px', fontSize: '13px' }}
            >
              Close
            </button>
            <button
              type="button"
              className="btn btn-primary"
              autoFocus
              onClick={() => {
                const slug = entity.slug;
                dialogRef.current?.close();
                onOpenFullPage?.(slug);
              }}
              style={{ padding: '8px 18px', fontSize: '13px' }}
            >
              Open Full Wiki Page →
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
