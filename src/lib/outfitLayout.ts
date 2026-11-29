import { CanvasItemPosition, ClothingItem, DayOfWeek, Outfit } from '../types';

export const WEEK_DAYS: { key: DayOfWeek; short: string; label: string }[] = [
  { key: 'mon', short: 'MON', label: 'Monday' },
  { key: 'tue', short: 'TUE', label: 'Tuesday' },
  { key: 'wed', short: 'WED', label: 'Wednesday' },
  { key: 'thu', short: 'THU', label: 'Thursday' },
  { key: 'fri', short: 'FRI', label: 'Friday' },
  { key: 'sat', short: 'SAT', label: 'Saturday' },
  { key: 'sun', short: 'SUN', label: 'Sunday' },
];

export const getTodayDayOfWeek = (): DayOfWeek => {
  const map: DayOfWeek[] = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
  return map[new Date().getDay()] || 'mon';
};

// Compute default coordinates based on category and layer index
export const getDefaultPositionForCategory = (
  category: string,
  indexInCategory: number = 0
): CanvasItemPosition => {
  const offset = indexInCategory * 4;
  switch (category) {
    case 'outerwear':
      return { x: 50 + offset, y: 26 + offset, scale: 1.0, zIndex: 12 + indexInCategory };
    case 'tops':
      return { x: 50 + offset, y: 32 + offset, scale: 0.95, zIndex: 6 + indexInCategory };
    case 'bottoms':
      return { x: 50 + offset, y: 58 + offset, scale: 1.0, zIndex: 5 + indexInCategory };
    case 'dresses':
    case 'one-piece':
      return { x: 50 + offset, y: 45 + offset, scale: 1.05, zIndex: 7 + indexInCategory };
    case 'shoes':
      return { x: 42 + offset, y: 84 + offset, scale: 0.85, zIndex: 8 + indexInCategory };
    case 'accessories':
      if (indexInCategory === 0) {
        return { x: 74, y: 70, scale: 0.85, zIndex: 9 };
      } else if (indexInCategory === 1) {
        return { x: 68, y: 18, scale: 0.75, zIndex: 15 };
      } else {
        return { x: 26 + offset, y: 64 + offset, scale: 0.8, zIndex: 9 + indexInCategory };
      }
    default:
      return { x: 50, y: 50, scale: 1.0, zIndex: 10 };
  }
};

// Resolve position for any garment on either the interactive Studio canvas or Lookbook preview
export const resolveItemPosition = (
  item: ClothingItem,
  allOutfitItems: ClothingItem[],
  positions?: Record<string, CanvasItemPosition>
): CanvasItemPosition => {
  if (positions && positions[item.id]) {
    return positions[item.id];
  }
  const sameCatItems = allOutfitItems.filter((i) => i.category === item.category);
  const index = sameCatItems.findIndex((i) => i.id === item.id);
  return getDefaultPositionForCategory(item.category, Math.max(0, index));
};

// Resolve all garments belonging to an outfit (supports multi-select itemIds & legacy single slots)
export const resolveOutfitItems = (
  outfit: Outfit,
  allItems: ClothingItem[]
): ClothingItem[] => {
  if (outfit?.slots?.itemIds && outfit.slots.itemIds.length > 0) {
    return outfit.slots.itemIds
      .map((id) => allItems.find((i) => i.id === id))
      .filter(Boolean) as ClothingItem[];
  }
  return [
    allItems.find((i) => i.id === outfit?.slots?.outerwearId),
    allItems.find((i) => i.id === outfit?.slots?.topId),
    allItems.find((i) => i.id === outfit?.slots?.bottomId),
    allItems.find((i) => i.id === outfit?.slots?.dressId),
    allItems.find((i) => i.id === outfit?.slots?.shoesId),
    allItems.find((i) => i.id === outfit?.slots?.accessoryId),
  ].filter(Boolean) as ClothingItem[];
};

// Display label for an outfit when title is left blank
export const getOutfitDisplayTitle = (outfit: Outfit, fallbackIndex?: number): string => {
  const trimmed = (outfit.title || '').trim();
  if (trimmed) return trimmed;
  if (typeof fallbackIndex === 'number') {
    return `Look ${String(fallbackIndex + 1).padStart(2, '0')}`;
  }
  return 'Untitled Look';
};
