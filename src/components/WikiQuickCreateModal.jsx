import React, { useState, useEffect, useRef, useId } from 'react';
import { WIKI_CATEGORIES, getCategoryMeta } from '../data/wikiCategories';
import { slugifyWikiTag } from '../utils/wikiMatcher';
import WikiHashtagTextarea from './WikiHashtagTextarea';

/**
 * Fast native modal <dialog> for creating a new Wiki entry from the Reader or Directory.
 */
export default function WikiQuickCreateModal({
  open,
  initialName = '',
  initialCategory = 'person',
  entities = [],
  onClose,
  onCreate
}) {
  const dialogRef = useRef(null);
  const titleId = useId();
  const [name, setName] = useState(initialName);
  const [category, setCategory] = useState(initialCategory);
  const [aliases, setAliases] = useState('');
  const [summary, setSummary] = useState('');
  const [notes, setNotes] = useState('');
  const [autoLink, setAutoLink] = useState(() => getCategoryMeta(initialCategory).defaultAutoLink);
  const [autoLinkTouched, setAutoLinkTouched] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  // Reset form values whenever the modal opens with new defaults
  useEffect(() => {
    if (!open) return;
    setName(initialName || '');
    const cat = getCategoryMeta(initialCategory);
    setCategory(cat.id);
    setAutoLink(cat.defaultAutoLink);
    setAutoLinkTouched(false);
    setAliases('');
    setSummary('');
    setNotes('');
    setError('');
    setSaving(false);
  }, [open, initialName, initialCategory]);

  // Manage native showModal / close lifecycle + Safari light-dismiss fallback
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

    // Fallback light-dismiss for browsers without HTMLDialogElement.prototype.closedBy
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

  const handleCategoryPick = (catId) => {
    setCategory(catId);
    if (!autoLinkTouched) {
      setAutoLink(getCategoryMeta(catId).defaultAutoLink);
    }
  };

  const slugPreview = slugifyWikiTag(name) || 'entry-slug';

  const handleSubmit = async (e) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('Please enter a name for this wiki entry.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      const created = await onCreate({
        name: trimmed,
        category,
        aliases,
        summary,
        notes,
        autoLink
      });
      dialogRef.current?.close();
      return created;
    } catch (err) {
      console.error('Error creating wiki entry:', err);
      setError(err?.message || 'Could not save wiki entry.');
      setSaving(false);
    }
  };

  return (
    <dialog
      ref={dialogRef}
      className="wiki-dialog"
      closedby="any"
      aria-labelledby={titleId}
    >
      <div style={{ padding: '24px' }}>
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            marginBottom: '18px',
            borderBottom: '1px solid rgba(229, 193, 88, 0.14)',
            paddingBottom: '12px'
          }}
        >
          <div>
            <h1
              id={titleId}
              style={{
                fontFamily: 'var(--font-serif)',
                fontSize: '22px',
                color: 'var(--color-sacred-gold)',
                margin: 0
              }}
            >
              New Wiki Entry
            </h1>
            <p style={{ fontSize: '12px', color: 'var(--text-slate)', marginTop: '2px' }}>
              Hashtag handle: <code style={{ color: 'var(--color-sacred-gold)' }}>#{slugPreview}</code>
            </p>
          </div>
          <button
            type="button"
            onClick={() => dialogRef.current?.close()}
            aria-label="Close new wiki entry dialog"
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

        <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* Name */}
          <div>
            <label className="input-label" htmlFor={`${titleId}-name`}>
              Name *
            </label>
            <input
              id={`${titleId}-name`}
              type="text"
              className="input-field"
              placeholder="e.g. Moses, Mount Sinai, Covenant, Burning Bush"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={120}
              autoFocus
              required
            />
          </div>

          {/* Category */}
          <div>
            <span className="input-label">Category</span>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
              {WIKI_CATEGORIES.map((cat) => {
                const active = category === cat.id;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    aria-pressed={active}
                    onClick={() => handleCategoryPick(cat.id)}
                    style={{
                      padding: '6px 12px',
                      borderRadius: '16px',
                      fontSize: '12px',
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                      background: active ? `${cat.color}28` : 'rgba(255, 255, 255, 0.04)',
                      color: active ? cat.color : 'var(--text-slate)',
                      border: active
                        ? `1px solid ${cat.color}`
                        : '1px solid rgba(229, 193, 88, 0.15)',
                      transition: 'all 0.15s ease'
                    }}
                  >
                    <span>{cat.icon}</span>
                    <span>{cat.label}</span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Aliases */}
          <div>
            <label className="input-label" htmlFor={`${titleId}-aliases`}>
              Aliases / Alternate Spellings <span style={{ textTransform: 'none', color: 'var(--text-dim)' }}>(comma-separated)</span>
            </label>
            <input
              id={`${titleId}-aliases`}
              type="text"
              className="input-field"
              placeholder="e.g. Noe, Abram, Cephas, Horeb"
              value={aliases}
              onChange={(e) => setAliases(e.target.value)}
            />
          </div>

          {/* Summary */}
          <div>
            <label className="input-label" htmlFor={`${titleId}-summary`}>
              Quick Summary <span style={{ textTransform: 'none', color: 'var(--text-dim)' }}>(shown in Reader quick-peek)</span>
            </label>
            <input
              id={`${titleId}-summary`}
              type="text"
              className="input-field"
              placeholder="1–2 sentence overview..."
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              maxLength={500}
            />
          </div>

          {/* Initial Notes */}
          <div>
            <label className="input-label" htmlFor={`${titleId}-notes`}>
              Study Notes <span style={{ textTransform: 'none', color: 'var(--text-dim)' }}>(light Markdown &amp; #tags supported)</span>
            </label>
            <WikiHashtagTextarea
              id={`${titleId}-notes`}
              className="input-field"
              entities={entities}
              menuPosition="above"
              placeholder="Optional notes, typology, or cross-links like #covenant..."
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              style={{ minHeight: '90px', resize: 'vertical' }}
            />
          </div>

          {/* Auto-link toggle */}
          <label
            style={{
              display: 'flex',
              alignItems: 'center',
              gap: '10px',
              padding: '10px 12px',
              borderRadius: '8px',
              background: 'rgba(255, 255, 255, 0.03)',
              border: '1px solid rgba(229, 193, 88, 0.12)',
              cursor: 'pointer'
            }}
          >
            <input
              type="checkbox"
              checked={autoLink}
              onChange={(e) => {
                setAutoLink(e.target.checked);
                setAutoLinkTouched(true);
              }}
              style={{ width: '16px', height: '16px', accentColor: 'var(--color-sacred-gold)' }}
            />
            <div>
              <div style={{ fontSize: '13px', fontWeight: 600, color: 'var(--text-ivory)' }}>
                Auto-link in Scripture Reader
              </div>
              <div style={{ fontSize: '11px', color: 'var(--text-slate)' }}>
                Automatically make &ldquo;{name.trim() || 'this name'}&rdquo; and its aliases clickable wherever they appear.
              </div>
            </div>
          </label>

          {error && (
            <div style={{ color: '#FCA5A5', fontSize: '12px' }}>{error}</div>
          )}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px', marginTop: '4px' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => dialogRef.current?.close()}
              style={{ padding: '9px 18px', fontSize: '13px' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn btn-primary"
              disabled={saving}
              style={{ padding: '9px 20px', fontSize: '13px' }}
            >
              {saving ? 'Creating...' : 'Create Wiki Entry'}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
