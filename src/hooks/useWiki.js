import { useState, useEffect, useMemo, useCallback } from 'react';
import {
  collection,
  query,
  where,
  onSnapshot,
  addDoc,
  updateDoc,
  deleteDoc,
  doc
} from 'firebase/firestore';
import { db } from '../firebase';
import { useAuth } from '../context/AuthContext';
import { getCategoryMeta } from '../data/wikiCategories';
import {
  slugifyWikiTag,
  parseAliasesInput,
  buildEntityMatcher
} from '../utils/wikiMatcher';

/**
 * Real-time Firestore hook for the personal Scripture Wiki (`entities` and `entityLinks`).
 */
export function useWiki() {
  const { currentUser } = useAuth();
  const [entities, setEntities] = useState([]);
  const [entityLinks, setEntityLinks] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!currentUser) {
      setEntities([]);
      setEntityLinks([]);
      setLoading(false);
      return;
    }

    let entitiesLoaded = false;
    let linksLoaded = false;
    const markReady = () => {
      if (entitiesLoaded && linksLoaded) {
        setLoading(false);
      }
    };

    const entitiesQuery = query(
      collection(db, 'entities'),
      where('userId', '==', currentUser.uid)
    );
    const unsubEntities = onSnapshot(
      entitiesQuery,
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
        list.sort((a, b) => (a.name || '').localeCompare(b.name || ''));
        setEntities(list);
        entitiesLoaded = true;
        markReady();
      },
      (err) => {
        console.error('Firestore entities stream error:', err);
        entitiesLoaded = true;
        markReady();
      }
    );

    const linksQuery = query(
      collection(db, 'entityLinks'),
      where('userId', '==', currentUser.uid)
    );
    const unsubLinks = onSnapshot(
      linksQuery,
      (snapshot) => {
        const list = snapshot.docs.map((d) => ({ id: d.id, ...d.data() }));
        list.sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
        setEntityLinks(list);
        linksLoaded = true;
        markReady();
      },
      (err) => {
        console.error('Firestore entityLinks stream error:', err);
        linksLoaded = true;
        markReady();
      }
    );

    return () => {
      unsubEntities();
      unsubLinks();
    };
  }, [currentUser]);

  const entityById = useMemo(() => {
    const map = new Map();
    for (const entity of entities) {
      map.set(entity.id, entity);
    }
    return map;
  }, [entities]);

  const entityBySlug = useMemo(() => {
    const map = new Map();
    for (const entity of entities) {
      if (entity.slug) {
        map.set(entity.slug.toLowerCase(), entity);
      }
    }
    return map;
  }, [entities]);

  const linksByEntityId = useMemo(() => {
    const map = new Map();
    for (const link of entityLinks) {
      if (!map.has(link.entityId)) {
        map.set(link.entityId, []);
      }
      map.get(link.entityId).push(link);
    }
    return map;
  }, [entityLinks]);

  const entityMatcher = useMemo(() => buildEntityMatcher(entities), [entities]);

  const generateUniqueSlug = useCallback(
    (rawSlugOrName, excludeEntityId = null) => {
      const base = slugifyWikiTag(rawSlugOrName) || 'entry';
      const used = new Set(
        entities
          .filter((e) => e.id !== excludeEntityId && e.slug)
          .map((e) => e.slug.toLowerCase())
      );
      if (!used.has(base)) return base;

      let counter = 2;
      while (used.has(`${base}-${counter}`)) {
        counter += 1;
      }
      return `${base}-${counter}`.slice(0, 120);
    },
    [entities]
  );

  const createEntity = useCallback(
    async ({ name, slug, category = 'person', aliases = [], summary = '', notes = '', autoLink }) => {
      if (!currentUser) throw new Error('Must be signed in to create a wiki entry.');
      const cleanName = String(name || '').trim().slice(0, 120);
      if (!cleanName) throw new Error('Entry name is required.');

      const catMeta = getCategoryMeta(category);
      const uniqueSlug = generateUniqueSlug(slug || cleanName);
      const cleanAliases = parseAliasesInput(aliases);
      const now = Date.now();

      const payload = {
        userId: currentUser.uid,
        name: cleanName,
        slug: uniqueSlug,
        category: catMeta.id,
        aliases: cleanAliases,
        summary: String(summary || '').trim().slice(0, 500),
        notes: String(notes || '').slice(0, 50000),
        autoLink: typeof autoLink === 'boolean' ? autoLink : catMeta.defaultAutoLink,
        createdAt: now,
        updatedAt: now
      };

      const docRef = await addDoc(collection(db, 'entities'), payload);
      return { id: docRef.id, ...payload };
    },
    [currentUser, generateUniqueSlug]
  );

  const updateEntity = useCallback(
    async (entityId, updates) => {
      if (!currentUser) throw new Error('Must be signed in to update a wiki entry.');
      const existing = entityById.get(entityId);
      if (!existing) throw new Error('Wiki entry not found.');

      const nextName =
        updates.name !== undefined
          ? String(updates.name || '').trim().slice(0, 120)
          : existing.name;
      if (!nextName) throw new Error('Entry name is required.');

      const catMeta = getCategoryMeta(updates.category ?? existing.category);
      const nextSlug =
        updates.slug !== undefined
          ? generateUniqueSlug(updates.slug || nextName, entityId)
          : existing.slug;
      const nextAliases =
        updates.aliases !== undefined
          ? parseAliasesInput(updates.aliases)
          : Array.isArray(existing.aliases)
            ? existing.aliases
            : [];

      const payload = {
        userId: existing.userId || currentUser.uid,
        name: nextName,
        slug: nextSlug,
        category: catMeta.id,
        aliases: nextAliases,
        summary:
          updates.summary !== undefined
            ? String(updates.summary || '').trim().slice(0, 500)
            : existing.summary || '',
        notes:
          updates.notes !== undefined
            ? String(updates.notes || '').slice(0, 50000)
            : existing.notes || '',
        autoLink:
          typeof updates.autoLink === 'boolean'
            ? updates.autoLink
            : Boolean(existing.autoLink),
        createdAt: existing.createdAt || Date.now(),
        updatedAt: Date.now()
      };

      await updateDoc(doc(db, 'entities', entityId), payload);
      return { id: entityId, ...payload };
    },
    [currentUser, entityById, generateUniqueSlug]
  );

  const deleteEntity = useCallback(
    async (entityId) => {
      if (!currentUser) throw new Error('Must be signed in to delete a wiki entry.');
      const linked = entityLinks.filter((l) => l.entityId === entityId);
      await Promise.all([
        deleteDoc(doc(db, 'entities', entityId)),
        ...linked.map((l) => deleteDoc(doc(db, 'entityLinks', l.id)))
      ]);
    },
    [currentUser, entityLinks]
  );

  const linkVerseToEntity = useCallback(
    async ({ entityId, bookId, chapter, verse, note = '' }) => {
      if (!currentUser) throw new Error('Must be signed in to tag a verse.');
      const cleanBookId = String(bookId || '').trim().slice(0, 60);
      const cleanChapter = String(chapter || '').trim().slice(0, 10);
      const cleanVerse = String(verse || '').trim().slice(0, 60);
      if (!entityId || !cleanBookId || !cleanChapter || !cleanVerse) {
        throw new Error('Missing scripture coordinates for wiki link.');
      }

      const duplicate = entityLinks.find(
        (l) =>
          l.entityId === entityId &&
          l.linkType === 'verse' &&
          l.bookId === cleanBookId &&
          String(l.chapter) === cleanChapter &&
          String(l.verse) === cleanVerse
      );
      if (duplicate) return duplicate;

      const payload = {
        userId: currentUser.uid,
        entityId,
        linkType: 'verse',
        bookId: cleanBookId,
        chapter: cleanChapter,
        verse: cleanVerse,
        phrase: null,
        occurrenceIndex: null,
        translation: null,
        note: String(note || '').trim().slice(0, 1000),
        createdAt: Date.now()
      };

      const docRef = await addDoc(collection(db, 'entityLinks'), payload);
      return { id: docRef.id, ...payload };
    },
    [currentUser, entityLinks]
  );

  const linkPhraseToEntity = useCallback(
    async ({
      entityId,
      bookId,
      chapter,
      verse,
      phrase,
      occurrenceIndex = 0,
      translation = 'douay-rheims',
      note = ''
    }) => {
      if (!currentUser) throw new Error('Must be signed in to tag a phrase.');
      const cleanBookId = String(bookId || '').trim().slice(0, 60);
      const cleanChapter = String(chapter || '').trim().slice(0, 10);
      const cleanVerse = String(verse || '').trim().slice(0, 60);
      const cleanPhrase = String(phrase || '').trim().slice(0, 500);
      const safeOccurrence =
        Number.isInteger(occurrenceIndex) && occurrenceIndex >= 0
          ? occurrenceIndex
          : Math.max(0, Math.floor(Number(occurrenceIndex) || 0));
      const cleanTranslation = translation === 'rsv-ce' ? 'rsv-ce' : 'douay-rheims';

      if (!entityId || !cleanBookId || !cleanChapter || !cleanVerse || !cleanPhrase) {
        throw new Error('Missing scripture coordinates or phrase text for wiki link.');
      }

      const duplicate = entityLinks.find(
        (l) =>
          l.entityId === entityId &&
          l.linkType === 'phrase' &&
          l.bookId === cleanBookId &&
          String(l.chapter) === cleanChapter &&
          String(l.verse) === cleanVerse &&
          (l.phrase || '').toLowerCase() === cleanPhrase.toLowerCase() &&
          (l.occurrenceIndex ?? 0) === safeOccurrence &&
          (l.translation || 'douay-rheims') === cleanTranslation
      );
      if (duplicate) return duplicate;

      const payload = {
        userId: currentUser.uid,
        entityId,
        linkType: 'phrase',
        bookId: cleanBookId,
        chapter: cleanChapter,
        verse: cleanVerse,
        phrase: cleanPhrase,
        occurrenceIndex: safeOccurrence,
        translation: cleanTranslation,
        note: String(note || '').trim().slice(0, 1000),
        createdAt: Date.now()
      };

      const docRef = await addDoc(collection(db, 'entityLinks'), payload);
      return { id: docRef.id, ...payload };
    },
    [currentUser, entityLinks]
  );

  const unlinkEntityLink = useCallback(
    async (linkId) => {
      if (!currentUser || !linkId) return;
      await deleteDoc(doc(db, 'entityLinks', linkId));
    },
    [currentUser]
  );

  const updateEntityLinkNote = useCallback(
    async (linkId, note) => {
      if (!currentUser || !linkId) return;
      await updateDoc(doc(db, 'entityLinks', linkId), {
        note: String(note || '').trim().slice(0, 1000)
      });
    },
    [currentUser]
  );

  return {
    entities,
    entityLinks,
    loading,
    entityById,
    entityBySlug,
    linksByEntityId,
    entityMatcher,
    createEntity,
    updateEntity,
    deleteEntity,
    linkVerseToEntity,
    linkPhraseToEntity,
    unlinkEntityLink,
    updateEntityLinkNote
  };
}
