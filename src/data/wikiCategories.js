export const WIKI_CATEGORIES = [
  {
    id: 'person',
    label: 'Person',
    plural: 'People',
    icon: '👤',
    color: '#E5C158',
    defaultAutoLink: true
  },
  {
    id: 'place',
    label: 'Place',
    plural: 'Places',
    icon: '🗺️',
    color: '#D4A373',
    defaultAutoLink: true
  },
  {
    id: 'thing',
    label: 'Thing',
    plural: 'Things',
    icon: '🏺',
    color: '#F59E0B',
    defaultAutoLink: true
  },
  {
    id: 'event',
    label: 'Event',
    plural: 'Events',
    icon: '🔥',
    color: '#F87171',
    defaultAutoLink: true
  },
  {
    id: 'theme',
    label: 'Theme',
    plural: 'Themes',
    icon: '✨',
    color: '#C084FC',
    defaultAutoLink: false
  },
  {
    id: 'other',
    label: 'Other',
    plural: 'Other',
    icon: '🔖',
    color: '#38BDF8',
    defaultAutoLink: false
  }
];

export const WIKI_CATEGORY_MAP = Object.fromEntries(
  WIKI_CATEGORIES.map((cat) => [cat.id, cat])
);

export function getCategoryMeta(categoryId) {
  return WIKI_CATEGORY_MAP[categoryId] || WIKI_CATEGORY_MAP.other;
}
