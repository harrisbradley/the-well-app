import React, { useState, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import { useWiki } from '../hooks/useWiki';
import { WIKI_CATEGORIES, getCategoryMeta } from '../data/wikiCategories';
import WikiQuickCreateModal from './WikiQuickCreateModal';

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

export default function WikiDirectory() {
  const navigate = useNavigate();
  const { entities, entityLinks, linksByEntityId, loading, createEntity } = useWiki();

  const [categoryFilter, setCategoryFilter] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState('alpha'); // 'alpha' | 'linked' | 'updated'
  const [createOpen, setCreateOpen] = useState(false);

  const categoryCounts = useMemo(() => {
    const counts = { all: entities.length };
    for (const cat of WIKI_CATEGORIES) {
      counts[cat.id] = 0;
    }
    for (const entity of entities) {
      const key = counts[entity.category] !== undefined ? entity.category : 'other';
      counts[key] += 1;
    }
    return counts;
  }, [entities]);

  const filteredEntities = useMemo(() => {
    const q = searchQuery.trim().toLowerCase().replace(/^#/, '');

    const filtered = entities.filter((entity) => {
      if (categoryFilter !== 'all' && entity.category !== categoryFilter) {
        return false;
      }
      if (!q) return true;

      const haystack = [
        entity.name,
        entity.slug,
        entity.summary,
        entity.notes,
        ...(Array.isArray(entity.aliases) ? entity.aliases : [])
      ]
        .filter(Boolean)
        .join(' ')
        .toLowerCase();

      return haystack.includes(q);
    });

    return filtered.sort((a, b) => {
      if (sortBy === 'linked') {
        const countA = linksByEntityId.get(a.id)?.length || 0;
        const countB = linksByEntityId.get(b.id)?.length || 0;
        if (countB !== countA) return countB - countA;
        return (a.name || '').localeCompare(b.name || '');
      }
      if (sortBy === 'updated') {
        return (b.updatedAt || b.createdAt || 0) - (a.updatedAt || a.createdAt || 0);
      }
      return (a.name || '').localeCompare(b.name || '');
    });
  }, [entities, categoryFilter, searchQuery, sortBy, linksByEntityId]);

  const activeCategoryCount = useMemo(() => {
    return new Set(entities.map((e) => e.category).filter(Boolean)).size;
  }, [entities]);

  return (
    <div
      className="app-container"
      style={{
        minHeight: '100vh',
        background: 'radial-gradient(circle at center, #101418 0%, #080A0C 100%)',
        padding: '40px 24px',
        color: 'var(--text-ivory)'
      }}
    >
      {/* Header */}
      <header
        style={{
          maxWidth: '1100px',
          margin: '0 auto 28px auto',
          display: 'flex',
          flexDirection: 'column',
          gap: '16px',
          borderBottom: '1px solid rgba(229, 193, 88, 0.12)',
          paddingBottom: '24px'
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            flexWrap: 'wrap',
            gap: '12px'
          }}
        >
          <button
            type="button"
            onClick={() => navigate('/')}
            style={{
              background: 'none',
              border: 'none',
              color: 'var(--color-sacred-gold)',
              fontFamily: 'var(--font-sans)',
              fontSize: '13px',
              fontWeight: 600,
              cursor: 'pointer',
              padding: 0
            }}
          >
            ← Back to Dashboard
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
              onClick={() => navigate('/reflections')}
              style={{
                background: 'rgba(255, 255, 255, 0.05)',
                border: '1px solid rgba(229, 193, 88, 0.2)',
                borderRadius: '6px',
                padding: '6px 12px',
                color: 'var(--text-slate)',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              Reflections &amp; Bookmarks
            </button>
            <button
              type="button"
              onClick={() => navigate('/matrix')}
              style={{
                background: 'rgba(255, 255, 255, 0.05)',
                border: '1px solid rgba(229, 193, 88, 0.2)',
                borderRadius: '6px',
                padding: '6px 12px',
                color: 'var(--text-slate)',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer'
              }}
            >
              Progress Matrix
            </button>
          </div>
        </div>

        {/* Title & Summary Counters */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-end',
            flexWrap: 'wrap',
            gap: '20px'
          }}
        >
          <div>
            <h1
              style={{
                fontFamily: 'var(--font-serif)',
                fontSize: '32px',
                color: 'var(--color-sacred-gold)',
                marginBottom: '6px'
              }}
            >
              Scripture Wiki
            </h1>
            <p style={{ color: 'var(--text-slate)', fontSize: '14px', maxWidth: '620px' }}>
              Your personal Catholic encyclopedia of biblical people, places, things, events, and themes — automatically linked inside the Reader and connected via <code style={{ color: 'var(--color-sacred-gold)' }}>#tags</code>.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '12px', flexWrap: 'wrap', alignItems: 'center' }}>
            <div
              className="glass-panel"
              style={{
                padding: '10px 16px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                minWidth: '96px',
                border: '1px solid rgba(229, 193, 88, 0.25)'
              }}
            >
              <span style={{ fontSize: '20px', fontWeight: 700, color: 'var(--color-sacred-gold)', fontFamily: 'var(--font-serif)' }}>
                {entities.length}
              </span>
              <span style={{ fontSize: '11px', color: 'var(--text-slate)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                📚 Entries
              </span>
            </div>

            <div
              className="glass-panel"
              style={{
                padding: '10px 16px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                minWidth: '96px'
              }}
            >
              <span style={{ fontSize: '20px', fontWeight: 700, color: 'var(--text-ivory)', fontFamily: 'var(--font-serif)' }}>
                {entityLinks.length}
              </span>
              <span style={{ fontSize: '11px', color: 'var(--text-slate)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                🏷️ Verse Links
              </span>
            </div>

            <div
              className="glass-panel"
              style={{
                padding: '10px 16px',
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                minWidth: '96px'
              }}
            >
              <span style={{ fontSize: '20px', fontWeight: 700, color: '#C084FC', fontFamily: 'var(--font-serif)' }}>
                {activeCategoryCount}
              </span>
              <span style={{ fontSize: '11px', color: 'var(--text-slate)', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                🗂️ Categories
              </span>
            </div>
          </div>
        </div>
      </header>

      <main style={{ maxWidth: '1100px', margin: '0 auto' }}>
        {/* Controls Bar */}
        <section
          aria-label="Wiki filter and search controls"
          className="glass-panel"
          style={{
            padding: '18px 20px',
            marginBottom: '24px',
            display: 'flex',
            flexDirection: 'column',
            gap: '14px'
          }}
        >
          <div
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              flexWrap: 'wrap',
              gap: '12px'
            }}
          >
            <div style={{ position: 'relative', flex: '1 1 260px', maxWidth: '460px' }}>
              <input
                type="search"
                className="input-field"
                placeholder="Search people, places, #tags, aliases, or notes..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{ padding: '9px 34px 9px 14px', fontSize: '13px' }}
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Clear wiki search"
                  style={{
                    position: 'absolute',
                    right: '10px',
                    top: '50%',
                    transform: 'translateY(-50%)',
                    background: 'none',
                    border: 'none',
                    color: 'var(--text-slate)',
                    cursor: 'pointer'
                  }}
                >
                  ✕
                </button>
              )}
            </div>

            <div style={{ display: 'flex', gap: '10px', alignItems: 'center', flexWrap: 'wrap' }}>
              <select
                aria-label="Sort wiki entries"
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value)}
                style={{
                  background: 'rgba(8, 10, 12, 0.8)',
                  border: '1px solid rgba(229, 193, 88, 0.2)',
                  borderRadius: '6px',
                  color: 'var(--text-ivory)',
                  padding: '8px 12px',
                  fontSize: '12px',
                  fontFamily: 'var(--font-sans)',
                  cursor: 'pointer'
                }}
              >
                <option value="alpha">Sort: A – Z</option>
                <option value="linked">Sort: Most Linked</option>
                <option value="updated">Sort: Recently Updated</option>
              </select>

              <button
                type="button"
                className="btn btn-primary"
                onClick={() => setCreateOpen(true)}
                style={{ padding: '9px 18px', fontSize: '13px' }}
              >
                + New Entry
              </button>
            </div>
          </div>

          {/* Category Filter Pills */}
          <div
            style={{
              display: 'flex',
              gap: '8px',
              flexWrap: 'wrap',
              paddingTop: '10px',
              borderTop: '1px solid rgba(229, 193, 88, 0.08)'
            }}
          >
            <button
              type="button"
              aria-pressed={categoryFilter === 'all'}
              onClick={() => setCategoryFilter('all')}
              style={{
                padding: '6px 12px',
                borderRadius: '16px',
                fontSize: '12px',
                fontWeight: 600,
                cursor: 'pointer',
                background: categoryFilter === 'all' ? 'var(--color-sacred-gold)' : 'rgba(255, 255, 255, 0.04)',
                color: categoryFilter === 'all' ? 'var(--bg-midnight)' : 'var(--text-slate)',
                border: categoryFilter === 'all'
                  ? '1px solid var(--color-sacred-gold)'
                  : '1px solid rgba(229, 193, 88, 0.15)'
              }}
            >
              All ({categoryCounts.all})
            </button>

            {WIKI_CATEGORIES.map((cat) => {
              const active = categoryFilter === cat.id;
              return (
                <button
                  key={cat.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setCategoryFilter(cat.id)}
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
                      : '1px solid rgba(229, 193, 88, 0.12)'
                  }}
                >
                  <span>{cat.icon}</span>
                  <span>{cat.plural} ({categoryCounts[cat.id] || 0})</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Directory Grid */}
        {loading ? (
          <div style={{ textAlign: 'center', padding: '64px 20px', color: 'var(--text-slate)' }}>
            Loading your Scripture Wiki...
          </div>
        ) : filteredEntities.length === 0 ? (
          <div
            className="glass-panel"
            style={{
              padding: '56px 24px',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '14px'
            }}
          >
            <div style={{ fontSize: '40px', opacity: 0.85 }}>📚</div>
            <h2 style={{ fontFamily: 'var(--font-serif)', fontSize: '22px', color: 'var(--color-sacred-gold)' }}>
              {entities.length === 0 ? 'Start Building Your Scripture Wiki' : 'No Matching Wiki Entries'}
            </h2>
            <p style={{ color: 'var(--text-slate)', fontSize: '14px', maxWidth: '480px' }}>
              {entities.length === 0
                ? 'Add your first person, place, theme, or event — like Moses or Mount Sinai — and watch it come alive across the Bible Reader.'
                : 'Try adjusting your search or category filter, or create a brand-new entry.'}
            </p>
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => setCreateOpen(true)}
              style={{ padding: '10px 22px', fontSize: '13px', marginTop: '6px' }}
            >
              + Create {searchQuery.trim() ? `"${searchQuery.trim()}"` : 'First Entry'}
            </button>
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(290px, 1fr))',
              gap: '18px'
            }}
          >
            {filteredEntities.map((entity) => {
              const catMeta = getCategoryMeta(entity.category);
              const linkCount = linksByEntityId.get(entity.id)?.length || 0;

              return (
                <article
                  key={entity.id}
                  className="glass-panel-interactive"
                  onClick={() => navigate(`/wiki/${entity.slug}`)}
                  style={{
                    padding: '20px',
                    borderRadius: 'var(--radius-md)',
                    border: `1px solid ${catMeta.color}30`,
                    borderTop: `3px solid ${catMeta.color}`,
                    background: 'var(--bg-glass)',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
                    gap: '12px'
                  }}
                >
                  <div>
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        gap: '8px',
                        marginBottom: '8px'
                      }}
                    >
                      <span
                        style={{
                          fontSize: '11px',
                          fontWeight: 700,
                          textTransform: 'uppercase',
                          letterSpacing: '0.05em',
                          color: catMeta.color
                        }}
                      >
                        {catMeta.icon} {catMeta.label}
                      </span>
                      <span
                        title={entity.autoLink ? 'Auto-linked in Reader' : 'Manual tagging only'}
                        style={{
                          fontSize: '10px',
                          padding: '2px 7px',
                          borderRadius: '10px',
                          background: entity.autoLink
                            ? 'rgba(229, 193, 88, 0.14)'
                            : 'rgba(148, 163, 184, 0.12)',
                          color: entity.autoLink ? 'var(--color-sacred-gold)' : 'var(--text-dim)',
                          fontWeight: 600
                        }}
                      >
                        {entity.autoLink ? '🔗 Auto-link' : '🏷️ Tag only'}
                      </span>
                    </div>

                    <h2
                      style={{
                        fontFamily: 'var(--font-serif)',
                        fontSize: '20px',
                        color: 'var(--text-ivory)',
                        marginBottom: '4px'
                      }}
                    >
                      {entity.name}
                    </h2>

                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '10px' }}>
                      <code
                        style={{
                          fontSize: '11px',
                          color: catMeta.color,
                          background: `${catMeta.color}18`,
                          padding: '1px 7px',
                          borderRadius: '8px'
                        }}
                      >
                        #{entity.slug}
                      </code>
                      {Array.isArray(entity.aliases) &&
                        entity.aliases.slice(0, 3).map((alias, idx) => (
                          <span
                            key={idx}
                            style={{
                              fontSize: '11px',
                              color: 'var(--text-slate)',
                              background: 'rgba(255, 255, 255, 0.05)',
                              padding: '1px 6px',
                              borderRadius: '6px'
                            }}
                          >
                            {alias}
                          </span>
                        ))}
                      {Array.isArray(entity.aliases) && entity.aliases.length > 3 && (
                        <span style={{ fontSize: '11px', color: 'var(--text-dim)' }}>
                          +{entity.aliases.length - 3} more
                        </span>
                      )}
                    </div>

                    {entity.summary && (
                      <p
                        style={{
                          fontSize: '13px',
                          color: 'var(--text-slate)',
                          lineHeight: 1.5,
                          display: '-webkit-box',
                          WebkitLineClamp: 3,
                          WebkitBoxOrient: 'vertical',
                          overflow: 'hidden'
                        }}
                      >
                        {entity.summary}
                      </p>
                    )}
                  </div>

                  <div
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      paddingTop: '10px',
                      borderTop: '1px solid rgba(255, 255, 255, 0.06)',
                      fontSize: '11px',
                      color: 'var(--text-dim)'
                    }}
                  >
                    <span>
                      📖 {linkCount} {linkCount === 1 ? 'passage' : 'passages'}
                    </span>
                    <span>{formatDate(entity.updatedAt || entity.createdAt)}</span>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>

      <WikiQuickCreateModal
        open={createOpen}
        initialName={searchQuery.trim().replace(/^#/, '')}
        initialCategory={categoryFilter === 'all' ? 'person' : categoryFilter}
        entities={entities}
        onClose={() => setCreateOpen(false)}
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
