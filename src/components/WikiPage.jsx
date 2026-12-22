import React, { useState, useEffect, useMemo } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { collection, query, where, onSnapshot } from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { BIBLE_BOOKS } from '../data/books';
import { WIKI_CATEGORIES, getCategoryMeta } from '../data/wikiCategories';
import { useWiki } from '../hooks/useWiki';
import { extractHashtags, slugifyWikiTag, findPhraseRangeInText } from '../utils/wikiMatcher';
import { parseVerseRange, resolvePassageVerses } from '../utils/scriptureResolver';
import WikiMarkdown, { HashtagText } from './WikiMarkdown';
import WikiQuickCreateModal from './WikiQuickCreateModal';
import WikiHashtagTextarea from './WikiHashtagTextarea';

function formatDate(ms) {
  if (!ms) return '';
  try {
    return new Date(ms).toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric'
    });
  } catch {
    return '';
  }
}

export default function WikiPage() {
  const { slug } = useParams();
  const navigate = useNavigate();
  const { currentUser } = useAuth();
  const {
    entities,
    entityBySlug,
    linksByEntityId,
    loading,
    createEntity,
    updateEntity,
    deleteEntity,
    unlinkEntityLink,
    updateEntityLinkNote
  } = useWiki();

  const normalizedSlug = slugifyWikiTag(slug || '');
  const entity = entityBySlug.get(normalizedSlug) || null;

  // Profile Editing States
  const [isEditing, setIsEditing] = useState(false);
  const [editName, setEditName] = useState('');
  const [editSlug, setEditSlug] = useState('');
  const [editCategory, setEditCategory] = useState('person');
  const [editAliases, setEditAliases] = useState('');
  const [editSummary, setEditSummary] = useState('');
  const [editNotes, setEditNotes] = useState('');
  const [editAutoLink, setEditAutoLink] = useState(true);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');

  // Inline editing for a passage link note
  const [editingLinkId, setEditingLinkId] = useState(null);
  const [editingLinkNote, setEditingLinkNote] = useState('');

  // Sorting for tagged passages
  const [passageSort, setPassageSort] = useState('canonical'); // 'canonical' | 'newest'

  // Quick-create modal (when clicking an uncreated #red-link tag or missing page)
  const [createTargetName, setCreateTargetName] = useState(null);

  // User Reflections & Custom Scriptures for backlink resolution
  const [allNotes, setAllNotes] = useState([]);
  const [customChapters, setCustomChapters] = useState({});
  const [bookCache, setBookCache] = useState({});

  const entityLinks = useMemo(() => {
    if (!entity) return [];
    return linksByEntityId.get(entity.id) || [];
  }, [entity, linksByEntityId]);

  // Reset edit mode when switching wiki pages
  useEffect(() => {
    setIsEditing(false);
    setSaveError('');
    setEditingLinkId(null);
  }, [normalizedSlug]);

  // Subscribe to user's notes & customScriptures so we can display tagged Reflections and RSV-CE verses
  useEffect(() => {
    if (!currentUser) {
      setAllNotes([]);
      setCustomChapters({});
      return;
    }

    const unsubNotes = onSnapshot(
      query(collection(db, 'notes'), where('userId', '==', currentUser.uid)),
      (snap) => {
        setAllNotes(snap.docs.map((d) => ({ id: d.id, ...d.data() })));
      },
      (err) => console.error('WikiPage notes stream error:', err)
    );

    const unsubCustom = onSnapshot(
      query(collection(db, 'customScriptures'), where('userId', '==', currentUser.uid)),
      (snap) => {
        const map = {};
        snap.docs.forEach((d) => {
          const data = d.data();
          if (data.bookId && data.chapter && data.verses) {
            map[`${data.bookId}_${data.chapter}`] = data.verses;
          }
        });
        setCustomChapters(map);
      },
      (err) => console.error('WikiPage customScriptures stream error:', err)
    );

    return () => {
      unsubNotes();
      unsubCustom();
    };
  }, [currentUser]);

  // Fetch Douay-Rheims JSON for any books referenced by this entity's linked passages
  useEffect(() => {
    const bookIds = new Set(entityLinks.map((l) => l.bookId).filter(Boolean));
    bookIds.forEach((bookId) => {
      if (bookCache[bookId]) return;
      const meta = BIBLE_BOOKS.find((b) => b.id === bookId);
      if (!meta) return;

      fetch(`/douay-rheims/${encodeURIComponent(meta.filename)}`)
        .then((res) => {
          if (!res.ok) throw new Error(`Failed to fetch ${meta.filename}`);
          return res.json();
        })
        .then((data) => {
          setBookCache((prev) => ({ ...prev, [bookId]: data }));
        })
        .catch((err) => console.error(`Error loading ${bookId}:`, err));
    });
  }, [entityLinks, bookCache]);

  const enrichedPassages = useMemo(() => {
    const bookOrderMap = new Map(BIBLE_BOOKS.map((b, i) => [b.id, i]));

    const items = entityLinks.map((link) => {
      const bookMeta = BIBLE_BOOKS.find((b) => b.id === link.bookId);
      const { versesList, translation } = resolvePassageVerses(
        link.bookId,
        link.chapter,
        link.verse,
        customChapters,
        bookCache
      );
      const parsedNums = parseVerseRange(link.verse);
      const firstVerseNum = parsedNums.length > 0 ? parseInt(parsedNums[0], 10) : 0;

      return {
        ...link,
        bookName: bookMeta?.name || link.bookId,
        bookOrder: bookOrderMap.get(link.bookId) ?? 999,
        chapterNum: parseInt(link.chapter || '1', 10),
        firstVerseNum,
        versesList,
        translation
      };
    });

    return items.sort((a, b) => {
      if (passageSort === 'newest') {
        return (b.createdAt || 0) - (a.createdAt || 0);
      }
      if (a.bookOrder !== b.bookOrder) return a.bookOrder - b.bookOrder;
      if (a.chapterNum !== b.chapterNum) return a.chapterNum - b.chapterNum;
      if (a.firstVerseNum !== b.firstVerseNum) return a.firstVerseNum - b.firstVerseNum;
      return (b.createdAt || 0) - (a.createdAt || 0);
    });
  }, [entityLinks, customChapters, bookCache, passageSort]);

  const taggedReflections = useMemo(() => {
    if (!entity) return [];
    const target = entity.slug.toLowerCase();

    return allNotes
      .filter((note) => {
        if (Array.isArray(note.tags) && note.tags.includes(target)) {
          return true;
        }
        const extracted = extractHashtags(note.text);
        return extracted.includes(target);
      })
      .sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }, [allNotes, entity]);

  const startEditing = () => {
    if (!entity) return;
    setEditName(entity.name || '');
    setEditSlug(entity.slug || '');
    setEditCategory(entity.category || 'person');
    setEditAliases(Array.isArray(entity.aliases) ? entity.aliases.join(', ') : '');
    setEditSummary(entity.summary || '');
    setEditNotes(entity.notes || '');
    setEditAutoLink(Boolean(entity.autoLink));
    setSaveError('');
    setIsEditing(true);
  };

  const handleSaveEdit = async (e) => {
    e.preventDefault();
    if (!entity) return;
    setSaving(true);
    setSaveError('');
    try {
      const updated = await updateEntity(entity.id, {
        name: editName,
        slug: editSlug,
        category: editCategory,
        aliases: editAliases,
        summary: editSummary,
        notes: editNotes,
        autoLink: editAutoLink
      });
      setIsEditing(false);
      if (updated.slug && updated.slug !== entity.slug) {
        navigate(`/wiki/${updated.slug}`, { replace: true });
      }
    } catch (err) {
      console.error('Error saving wiki entry:', err);
      setSaveError(err?.message || 'Failed to save changes.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!entity) return;
    if (
      !window.confirm(
        `Delete "${entity.name}" and remove all ${entityLinks.length} linked Scripture tags?`
      )
    ) {
      return;
    }
    try {
      await deleteEntity(entity.id);
      navigate('/wiki');
    } catch (err) {
      console.error('Error deleting wiki entry:', err);
    }
  };

  const handleTagClick = (matchedEntity, clickedSlug) => {
    if (matchedEntity) {
      navigate(`/wiki/${matchedEntity.slug}`);
    } else if (clickedSlug) {
      const prettyName = clickedSlug
        .split('-')
        .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
        .join(' ');
      setCreateTargetName(prettyName);
    }
  };

  const handleOpenReflectionInReader = (note) => {
    if (note.isGospelNote && note.liturgicalDate) {
      const verseSuffix = note.verse ? `&verse=${encodeURIComponent(note.verse)}` : '';
      navigate(`/reader?gospel=${encodeURIComponent(note.liturgicalDate)}${verseSuffix}`);
      return;
    }
    if (note.isDayNote && note.podcastDay) {
      navigate(`/reader?day=${note.podcastDay}`);
      return;
    }
    const params = new URLSearchParams();
    if (note.bookId) params.set('book', note.bookId);
    if (note.chapter) params.set('chapter', note.chapter);
    if (note.verse) params.set('verse', note.verse);
    navigate(`/reader?${params.toString()}`);
  };

  if (loading) {
    return (
      <div
        style={{
          minHeight: '100vh',
          background: 'radial-gradient(circle at center, #101418 0%, #080A0C 100%)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: 'var(--text-slate)'
        }}
      >
        Loading Wiki entry...
      </div>
    );
  }

  if (!entity) {
    const prettyMissingName = normalizedSlug
      .split('-')
      .map((w) => (w ? w[0].toUpperCase() + w.slice(1) : ''))
      .join(' ');

    return (
      <div
        className="app-container"
        style={{
          minHeight: '100vh',
          background: 'radial-gradient(circle at center, #101418 0%, #080A0C 100%)',
          padding: '48px 24px',
          color: 'var(--text-ivory)'
        }}
      >
        <div
          className="glass-panel"
          style={{
            maxWidth: '580px',
            margin: '48px auto',
            padding: '40px 28px',
            textAlign: 'center',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            gap: '14px'
          }}
        >
          <span style={{ fontSize: '40px' }}>📜</span>
          <h1 style={{ fontFamily: 'var(--font-serif)', fontSize: '26px', color: 'var(--color-sacred-gold)' }}>
            No Wiki Entry for #{normalizedSlug || 'unknown'}
          </h1>
          <p style={{ fontSize: '14px', color: 'var(--text-slate)' }}>
            This page hasn&apos;t been created yet. You can create it right now and start anchoring verses and reflections to it.
          </p>
          <div style={{ display: 'flex', gap: '10px', marginTop: '8px', flexWrap: 'wrap', justifyContent: 'center' }}>
            <button type="button" className="btn btn-secondary" onClick={() => navigate('/wiki')}>
              ← Back to Wiki
            </button>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setCreateTargetName(prettyMissingName || 'New Entry')}
            >
              + Create &ldquo;{prettyMissingName || 'Entry'}&rdquo;
            </button>
          </div>
        </div>

        <WikiQuickCreateModal
          open={createTargetName !== null}
          initialName={createTargetName || ''}
          entities={entities}
          onClose={() => setCreateTargetName(null)}
          onCreate={async (data) => {
            const created = await createEntity(data);
            if (created?.slug) {
              navigate(`/wiki/${created.slug}`, { replace: true });
            }
            return created;
          }}
        />
      </div>
    );
  }

  const catMeta = getCategoryMeta(entity.category);

  return (
    <div
      className="app-container"
      style={{
        minHeight: '100vh',
        background: 'radial-gradient(circle at center, #101418 0%, #080A0C 100%)',
        padding: '36px 24px 72px 24px',
        color: 'var(--text-ivory)'
      }}
    >
      <div style={{ maxWidth: '980px', margin: '0 auto' }}>
        {/* Top Navigation */}
        <nav
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '12px',
            marginBottom: '24px'
          }}
        >
          <button
            type="button"
            onClick={() => navigate('/wiki')}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--color-sacred-gold)',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
              padding: 0
            }}
          >
            ← Back to Scripture Wiki
          </button>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button
              type="button"
              onClick={() => navigate('/reader')}
              style={{
                background: 'rgba(255, 255, 255, 0.05)',
                border: '1px solid rgba(229, 193, 88, 0.25)',
                borderRadius: '6px',
                padding: '6px 12px',
                color: 'var(--color-sacred-gold)',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              Open Reader →
            </button>
            <button
              type="button"
              onClick={() => navigate('/')}
              style={{
                background: 'rgba(255, 255, 255, 0.05)',
                border: '1px solid rgba(229, 193, 88, 0.18)',
                borderRadius: '6px',
                padding: '6px 12px',
                color: 'var(--text-slate)',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              Dashboard
            </button>
          </div>
        </nav>

        {/* Main Profile Card */}
        <section
          className="glass-panel"
          style={{
            padding: '28px',
            marginBottom: '28px',
            borderTop: `3px solid ${catMeta.color}`
          }}
        >
          {isEditing ? (
            <form onSubmit={handleSaveEdit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '22px', color: 'var(--color-sacred-gold)' }}>
                  Edit Wiki Entry
                </h2>
                <button
                  type="button"
                  onClick={() => setIsEditing(false)}
                  style={{ background: 'none', border: 'none', color: 'var(--text-slate)', cursor: 'pointer' }}
                >
                  Cancel
                </button>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '14px' }}>
                <div>
                  <label className="input-label">Name</label>
                  <input
                    type="text"
                    className="input-field"
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    maxLength={120}
                    required
                  />
                </div>
                <div>
                  <label className="input-label">Hashtag Slug (#{slugifyWikiTag(editSlug || editName)})</label>
                  <input
                    type="text"
                    className="input-field"
                    value={editSlug}
                    onChange={(e) => setEditSlug(e.target.value)}
                    maxLength={120}
                  />
                </div>
              </div>

              <div>
                <span className="input-label">Category</span>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '8px' }}>
                  {WIKI_CATEGORIES.map((cat) => {
                    const active = editCategory === cat.id;
                    return (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setEditCategory(cat.id)}
                        style={{
                          padding: '6px 12px',
                          borderRadius: '16px',
                          fontSize: '12px',
                          fontWeight: 600,
                          cursor: 'pointer',
                          background: active ? `${cat.color}28` : 'rgba(255, 255, 255, 0.04)',
                          color: active ? cat.color : 'var(--text-slate)',
                          border: active
                            ? `1px solid ${cat.color}`
                            : '1px solid rgba(229, 193, 88, 0.15)'
                        }}
                      >
                        {cat.icon} {cat.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="input-label">Aliases (comma-separated)</label>
                <input
                  type="text"
                  className="input-field"
                  placeholder="e.g. Noe, Abram, Cephas, Horeb"
                  value={editAliases}
                  onChange={(e) => setEditAliases(e.target.value)}
                />
              </div>

              <div>
                <label className="input-label">Quick Summary</label>
                <input
                  type="text"
                  className="input-field"
                  value={editSummary}
                  onChange={(e) => setEditSummary(e.target.value)}
                  maxLength={500}
                />
              </div>

              <div>
                <label className="input-label">
                  Study Notes{' '}
                  <span style={{ textTransform: 'none', color: 'var(--text-dim)' }}>
                    (supports ## headings, **bold**, *italic*, - lists, &gt; quotes, and #slug autocomplete)
                  </span>
                </label>
                <WikiHashtagTextarea
                  className="input-field"
                  entities={entities}
                  menuPosition="below"
                  value={editNotes}
                  onChange={(e) => setEditNotes(e.target.value)}
                  style={{ minHeight: '200px', resize: 'vertical', lineHeight: 1.6 }}
                />
              </div>

              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  fontSize: '13px',
                  color: 'var(--text-ivory)',
                  cursor: 'pointer'
                }}
              >
                <input
                  type="checkbox"
                  checked={editAutoLink}
                  onChange={(e) => setEditAutoLink(e.target.checked)}
                  style={{ accentColor: 'var(--color-sacred-gold)', width: '16px', height: '16px' }}
                />
                Auto-link &ldquo;{editName || entity.name}&rdquo; and aliases inside the Scripture Reader
              </label>

              {saveError && <div style={{ color: '#FCA5A5', fontSize: '13px' }}>{saveError}</div>}

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '10px' }}>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() => setIsEditing(false)}
                  style={{ padding: '9px 18px', fontSize: '13px' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="btn btn-primary"
                  disabled={saving}
                  style={{ padding: '9px 22px', fontSize: '13px' }}
                >
                  {saving ? 'Saving...' : 'Save Changes'}
                </button>
              </div>
            </form>
          ) : (
            <>
              {/* Profile View Header */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'flex-start',
                  flexWrap: 'wrap',
                  gap: '16px',
                  paddingBottom: '18px',
                  borderBottom: '1px solid rgba(229, 193, 88, 0.12)'
                }}
              >
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap', marginBottom: '8px' }}>
                    <span
                      style={{
                        fontSize: '11px',
                        fontWeight: 700,
                        textTransform: 'uppercase',
                        letterSpacing: '0.06em',
                        padding: '3px 10px',
                        borderRadius: '12px',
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
                        color: catMeta.color,
                        background: `${catMeta.color}14`,
                        padding: '3px 9px',
                        borderRadius: '10px'
                      }}
                    >
                      #{entity.slug}
                    </code>
                    <button
                      type="button"
                      onClick={() => updateEntity(entity.id, { autoLink: !entity.autoLink })}
                      title="Toggle automatic linking in the Scripture Reader"
                      style={{
                        fontSize: '11px',
                        fontWeight: 600,
                        padding: '3px 10px',
                        borderRadius: '10px',
                        cursor: 'pointer',
                        background: entity.autoLink
                          ? 'rgba(229, 193, 88, 0.16)'
                          : 'rgba(148, 163, 184, 0.12)',
                        color: entity.autoLink ? 'var(--color-sacred-gold)' : 'var(--text-slate)',
                        border: entity.autoLink
                          ? '1px solid rgba(229, 193, 88, 0.4)'
                          : '1px solid rgba(148, 163, 184, 0.25)'
                      }}
                    >
                      {entity.autoLink ? '🔗 Auto-link: ON' : '🏷️ Auto-link: OFF'}
                    </button>
                  </div>

                  <h1
                    style={{
                      fontFamily: 'var(--font-serif)',
                      fontSize: '34px',
                      color: 'var(--text-ivory)',
                      lineHeight: 1.2
                    }}
                  >
                    {entity.name}
                  </h1>

                  {Array.isArray(entity.aliases) && entity.aliases.length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', alignItems: 'center', marginTop: '10px' }}>
                      <span style={{ fontSize: '12px', color: 'var(--text-dim)' }}>Also known as:</span>
                      {entity.aliases.map((alias, idx) => (
                        <span
                          key={idx}
                          style={{
                            fontSize: '12px',
                            color: 'var(--text-slate)',
                            background: 'rgba(255, 255, 255, 0.05)',
                            padding: '2px 8px',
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

                <div style={{ display: 'flex', gap: '8px' }}>
                  <button
                    type="button"
                    className="btn btn-secondary"
                    onClick={startEditing}
                    style={{ padding: '7px 14px', fontSize: '12px' }}
                  >
                    ✏️ Edit Entry
                  </button>
                  <button
                    type="button"
                    onClick={handleDelete}
                    style={{
                      padding: '7px 12px',
                      fontSize: '12px',
                      borderRadius: '6px',
                      background: 'rgba(239, 68, 68, 0.08)',
                      border: '1px solid rgba(239, 68, 68, 0.3)',
                      color: '#FCA5A5',
                      fontWeight: 600,
                      cursor: 'pointer'
                    }}
                  >
                    Delete
                  </button>
                </div>
              </div>

              {/* Summary */}
              {entity.summary && (
                <p
                  style={{
                    marginTop: '18px',
                    fontSize: '16px',
                    color: '#ECE8E1',
                    fontStyle: 'italic',
                    lineHeight: 1.6
                  }}
                >
                  {entity.summary}
                </p>
              )}

              {/* Light Markdown Notes */}
              <div
                style={{
                  marginTop: '20px',
                  padding: '20px',
                  borderRadius: '10px',
                  background: 'rgba(8, 10, 12, 0.45)',
                  border: '1px solid rgba(229, 193, 88, 0.1)'
                }}
              >
                <WikiMarkdown
                  content={entity.notes}
                  entityBySlug={entityBySlug}
                  onTagClick={handleTagClick}
                />
              </div>
            </>
          )}
        </section>

        {/* Tagged Scripture Passages Section */}
        <section style={{ marginBottom: '32px' }}>
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '12px',
              marginBottom: '14px'
            }}
          >
            <h2
              style={{
                fontFamily: 'var(--font-serif)',
                fontSize: '22px',
                color: 'var(--color-sacred-gold)'
              }}
            >
              📖 Tagged Scripture Passages ({enrichedPassages.length})
            </h2>

            {enrichedPassages.length > 1 && (
              <select
                aria-label="Sort tagged passages"
                value={passageSort}
                onChange={(e) => setPassageSort(e.target.value)}
                style={{
                  background: 'rgba(8, 10, 12, 0.8)',
                  border: '1px solid rgba(229, 193, 88, 0.2)',
                  borderRadius: '6px',
                  color: 'var(--text-ivory)',
                  padding: '6px 10px',
                  fontSize: '12px',
                  cursor: 'pointer'
                }}
              >
                <option value="canonical">Canonical Order</option>
                <option value="newest">Newest Tagged</option>
              </select>
            )}
          </div>

          {enrichedPassages.length === 0 ? (
            <div className="glass-panel" style={{ padding: '24px', textAlign: 'center', color: 'var(--text-slate)', fontSize: '13px' }}>
              No verses manually tagged with <code style={{ color: catMeta.color }}>#{entity.slug}</code> yet. Select any verse in the{' '}
              <button
                type="button"
                onClick={() => navigate('/reader')}
                style={{
                  background: 'none',
                  border: 'none',
                  color: 'var(--color-sacred-gold)',
                  textDecoration: 'underline',
                  cursor: 'pointer',
                  fontSize: '13px',
                  fontWeight: 600
                }}
              >
                Bible Reader
              </button>{' '}
              and click <strong>🏷️ Tag Verse</strong> to link it here.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {enrichedPassages.map((item) => {
                const isEditingNote = editingLinkId === item.id;
                return (
                  <article
                    key={item.id}
                    className="glass-panel"
                    style={{
                      padding: '18px 20px',
                      borderLeft: `3px solid ${catMeta.color}`
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '10px',
                        marginBottom: '10px'
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexWrap: 'wrap' }}>
                        <span
                          style={{
                            fontFamily: 'var(--font-serif)',
                            fontSize: '17px',
                            fontWeight: 600,
                            color: 'var(--color-sacred-gold)'
                          }}
                        >
                          {item.bookName} {item.chapter}:{item.verse}
                        </span>
                        {item.linkType === 'phrase' && item.phrase && (
                          <span
                            style={{
                              fontSize: '10px',
                              padding: '2px 8px',
                              borderRadius: '10px',
                              background: `${catMeta.color}22`,
                              color: catMeta.color,
                              border: `1px solid ${catMeta.color}55`,
                              fontWeight: 700,
                              textTransform: 'uppercase',
                              letterSpacing: '0.04em'
                            }}
                          >
                            🏷️ Phrase Link
                          </span>
                        )}
                        {item.translation && (
                          <span
                            style={{
                              fontSize: '10px',
                              padding: '2px 7px',
                              borderRadius: '8px',
                              background: 'rgba(255, 255, 255, 0.06)',
                              color: 'var(--text-slate)',
                              textTransform: 'uppercase',
                              letterSpacing: '0.04em'
                            }}
                          >
                            {item.translation}
                          </span>
                        )}
                      </div>

                      <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
                        <button
                          type="button"
                          onClick={() =>
                            navigate(
                              `/reader?book=${encodeURIComponent(item.bookId)}&chapter=${encodeURIComponent(item.chapter)}&verse=${encodeURIComponent(item.verse)}`
                            )
                          }
                          style={{
                            background: 'rgba(229, 193, 88, 0.12)',
                            border: '1px solid rgba(229, 193, 88, 0.3)',
                            borderRadius: '6px',
                            padding: '4px 10px',
                            color: 'var(--color-sacred-gold)',
                            fontSize: '11px',
                            fontWeight: 600,
                            cursor: 'pointer'
                          }}
                        >
                          Open in Reader →
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingLinkId(item.id);
                            setEditingLinkNote(item.note || '');
                          }}
                          style={{
                            background: 'none',
                            border: 'none',
                            color: 'var(--text-slate)',
                            fontSize: '11px',
                            cursor: 'pointer'
                          }}
                        >
                          {item.note ? 'Edit Note' : '+ Note'}
                        </button>
                        <button
                          type="button"
                          onClick={() => unlinkEntityLink(item.id)}
                          title="Remove tag from this passage"
                          style={{
                            background: 'none',
                            border: 'none',
                            color: '#FCA5A5',
                            fontSize: '11px',
                            cursor: 'pointer'
                          }}
                        >
                          Remove
                        </button>
                      </div>
                    </div>

                    {/* Tagged Phrase Quote Callout (for phrase-level links) */}
                    {item.linkType === 'phrase' && item.phrase && (
                      <div
                        style={{
                          fontSize: '13.5px',
                          fontFamily: 'var(--font-serif)',
                          fontStyle: 'italic',
                          color: '#FFFFFF',
                          padding: '6px 12px',
                          marginBottom: '10px',
                          borderRadius: '6px',
                          background: `${catMeta.color}18`,
                          border: `1px solid ${catMeta.color}40`,
                          display: 'inline-block'
                        }}
                      >
                        &ldquo;{item.phrase}&rdquo;
                      </div>
                    )}

                    {/* Quoted Scripture Text */}
                    {item.versesList.length > 0 && (
                      <div
                        style={{
                          fontFamily: 'var(--font-serif)',
                          fontSize: '15.5px',
                          lineHeight: 1.75,
                          color: '#ECE8E1',
                          padding: '10px 14px',
                          borderRadius: '8px',
                          background: 'rgba(8, 10, 12, 0.5)',
                          marginBottom: item.note || isEditingNote ? '10px' : '0'
                        }}
                      >
                        {item.versesList.map((v) => {
                          const phraseRange =
                            item.linkType === 'phrase' && item.phrase
                              ? findPhraseRangeInText(v.text, item.phrase, item.occurrenceIndex || 0)
                              : null;

                          return (
                            <span key={v.num} style={{ marginRight: '6px' }}>
                              <sup style={{ color: 'var(--color-sacred-gold)', fontFamily: 'var(--font-sans)', fontSize: '0.65em', marginRight: '3px' }}>
                                {v.num}
                              </sup>
                              {phraseRange ? (
                                <>
                                  {v.text.slice(0, phraseRange.start)}
                                  <mark
                                    style={{
                                      background: `${catMeta.color}30`,
                                      color: '#FFFFFF',
                                      borderBottom: `2px solid ${catMeta.color}`,
                                      borderRadius: '3px',
                                      padding: '0 3px'
                                    }}
                                  >
                                    {v.text.slice(phraseRange.start, phraseRange.end)}
                                  </mark>
                                  {v.text.slice(phraseRange.end)}
                                </>
                              ) : (
                                v.text
                              )}
                            </span>
                          );
                        })}
                      </div>
                    )}

                    {/* Optional link context note */}
                    {isEditingNote ? (
                      <div style={{ display: 'flex', gap: '8px', alignItems: 'center', marginTop: '8px' }}>
                        <input
                          type="text"
                          className="input-field"
                          value={editingLinkNote}
                          onChange={(e) => setEditingLinkNote(e.target.value)}
                          placeholder="Why does this passage connect to this wiki entry?"
                          style={{ padding: '7px 10px', fontSize: '12px' }}
                        />
                        <button
                          type="button"
                          className="btn btn-primary"
                          onClick={async () => {
                            await updateEntityLinkNote(item.id, editingLinkNote);
                            setEditingLinkId(null);
                          }}
                          style={{ padding: '7px 14px', fontSize: '12px' }}
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary"
                          onClick={() => setEditingLinkId(null)}
                          style={{ padding: '7px 12px', fontSize: '12px' }}
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      item.note && (
                        <p style={{ fontSize: '13px', color: 'var(--text-slate)', marginTop: '6px' }}>
                          💬{' '}
                          <HashtagText
                            text={item.note}
                            entityBySlug={entityBySlug}
                            onTagClick={handleTagClick}
                          />
                        </p>
                      )
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* Tagged Reflections Section */}
        <section>
          <h2
            style={{
              fontFamily: 'var(--font-serif)',
              fontSize: '22px',
              color: 'var(--color-sacred-gold)',
              marginBottom: '14px'
            }}
          >
            ✍️ Tagged Reflections ({taggedReflections.length})
          </h2>

          {taggedReflections.length === 0 ? (
            <div className="glass-panel" style={{ padding: '24px', textAlign: 'center', color: 'var(--text-slate)', fontSize: '13px' }}>
              No reflections mention <code style={{ color: catMeta.color }}>#{entity.slug}</code> yet. Mention{' '}
              <code style={{ color: catMeta.color }}>#{entity.slug}</code> inside any Reflection note (even in Ascension Companion or Daily Gospel mode) and it will automatically appear here.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {taggedReflections.map((note) => {
                const bookMeta = BIBLE_BOOKS.find((b) => b.id === note.bookId);
                const label = note.isGospelNote
                  ? `👑 ${note.feastName || 'Daily Gospel'} (${note.liturgicalDate || ''})`
                  : note.isDayNote
                    ? `🎙️ Day ${note.podcastDay} Episode Reflection`
                    : `${bookMeta?.name || note.bookId || 'Scripture'} ${note.chapter || ''}${note.verse ? `:${note.verse}` : ''}`;

                return (
                  <article key={note.id} className="glass-panel" style={{ padding: '16px 20px' }}>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        flexWrap: 'wrap',
                        gap: '8px',
                        marginBottom: '8px'
                      }}
                    >
                      <span style={{ fontSize: '12px', fontWeight: 700, color: 'var(--color-sacred-gold)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                        {label}
                      </span>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                        <span style={{ fontSize: '11px', color: 'var(--text-dim)' }}>{formatDate(note.createdAt)}</span>
                        <button
                          type="button"
                          onClick={() => handleOpenReflectionInReader(note)}
                          style={{
                            background: 'rgba(229, 193, 88, 0.12)',
                            border: '1px solid rgba(229, 193, 88, 0.25)',
                            borderRadius: '6px',
                            padding: '4px 10px',
                            color: 'var(--color-sacred-gold)',
                            fontSize: '11px',
                            fontWeight: 600,
                            cursor: 'pointer'
                          }}
                        >
                          Open in Reader →
                        </button>
                      </div>
                    </div>

                    <p style={{ fontSize: '14px', color: 'var(--text-ivory)', whiteSpace: 'pre-wrap', lineHeight: 1.65 }}>
                      <HashtagText
                        text={note.text}
                        entityBySlug={entityBySlug}
                        onTagClick={handleTagClick}
                      />
                    </p>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      </div>

      <WikiQuickCreateModal
        open={createTargetName !== null}
        initialName={createTargetName || ''}
        entities={entities}
        onClose={() => setCreateTargetName(null)}
        onCreate={async (data) => {
          const created = await createEntity(data);
          if (created?.slug) {
            navigate(`/wiki/${created.slug}`);
          }
          return created;
        }}
      />
    </div>
  );
}
