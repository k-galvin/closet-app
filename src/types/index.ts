export type ClothingCategory = 
  | 'tops' 
  | 'bottoms' 
  | 'outerwear' 
  | 'dresses'
  | 'shoes' 
  | 'accessories' 
  | 'one-piece';

export type Season = 'spring' | 'summer' | 'fall' | 'winter';

export interface ClothingItem {
  id: string;
  name: string;
  category: ClothingCategory;
  subcategory?: string;
  designer?: string;
  color: string;
  secondaryColors?: string[];
  seasons: Season[];
  imageUrl: string;
  notes?: string;
  fabric?: string;
  yearAcquired?: number;
  monthAcquired?: number; // 1-12, optional
  catalogNumber: string; // e.g. "ARC-CLO-014"
  createdAt: number;
  updatedAt: number;
}

export interface CanvasItemPosition {
  x: number;      // percent 0-100 or px offset
  y: number;      // percent 0-100 or px offset
  scale: number;  // 0.5 - 2.0
  zIndex: number;
}

export type DayOfWeek = 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat' | 'sun';

export interface OutfitSlotAssignment {
  topId?: string;
  bottomId?: string;
  dressId?: string;
  shoesId?: string;
  outerwearId?: string;
  accessoryId?: string;
  itemIds?: string[];
  canvasPositions?: Record<string, CanvasItemPosition>;
  scheduledDays?: DayOfWeek[];
}

export interface Outfit {
  id: string;
  title: string;
  occasion?: string;
  notes?: string;
  slots: OutfitSlotAssignment;
  createdAt: number;
  updatedAt: number;
}

export interface Collection {
  id: string;
  title: string;
  subtitle?: string;
  description?: string;
  itemIds: string[];
  createdAt: number;
  updatedAt: number;
}

export type ViewTab = 'closet' | 'studio' | 'outfits' | 'collections';
