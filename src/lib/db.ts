import { openDB, DBSchema, IDBPDatabase } from 'idb';
import { ClothingItem, Collection, Outfit } from '../types';
import { INITIAL_ITEMS, INITIAL_COLLECTIONS, INITIAL_OUTFITS } from './seedData';
import {
  syncClothingItemToSupabase,
  deleteClothingItemFromSupabase,
  deleteStorageImageByUrl,
  fetchSupabaseItems,
  syncOutfitToSupabase,
  deleteOutfitFromSupabase,
  fetchSupabaseOutfits,
  syncCollectionToSupabase,
  deleteCollectionFromSupabase,
  fetchSupabaseCollections,
} from './supabase';

interface ClosetDB extends DBSchema {
  items: {
    key: string;
    value: ClothingItem;
    indexes: { 'by-category': string; 'by-created': number };
  };
  outfits: {
    key: string;
    value: Outfit;
    indexes: { 'by-created': number };
  };
  collections: {
    key: string;
    value: Collection;
    indexes: { 'by-created': number };
  };
}

const DB_NAME = 'archival_closet_db';
const DB_VERSION = 1;

const SEEDED_FLAG = 'archival_closet_seeded_v1';
const DELETED_ITEMS_KEY = 'archival_closet_deleted_ids_v1';
const DEMO_PURGED_FLAG = 'archival_demo_purged_v2';
export const DEMO_ITEM_IDS = [
  'item-1', 'item-2', 'item-3', 'item-4', 'item-5',
  'item-6', 'item-7', 'item-8', 'item-9'
];

export const getDeletedItemIds = (): Set<string> => {
  try {
    const raw = localStorage.getItem(DELETED_ITEMS_KEY);
    return new Set(raw ? JSON.parse(raw) : []);
  } catch {
    return new Set();
  }
};

export const markItemAsDeleted = (id: string): void => {
  try {
    const set = getDeletedItemIds();
    set.add(id);
    localStorage.setItem(DELETED_ITEMS_KEY, JSON.stringify([...set]));
  } catch {}
};

let dbPromise: Promise<IDBPDatabase<ClosetDB>> | null = null;

export const getDB = () => {
  if (!dbPromise) {
    dbPromise = openDB<ClosetDB>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('items')) {
          const itemStore = db.createObjectStore('items', { keyPath: 'id' });
          itemStore.createIndex('by-category', 'category');
          itemStore.createIndex('by-created', 'createdAt');
        }

        if (!db.objectStoreNames.contains('outfits')) {
          const outfitStore = db.createObjectStore('outfits', { keyPath: 'id' });
          outfitStore.createIndex('by-created', 'createdAt');
        }

        if (!db.objectStoreNames.contains('collections')) {
          const colStore = db.createObjectStore('collections', { keyPath: 'id' });
          colStore.createIndex('by-created', 'createdAt');
        }
      },
    });
  }
  return dbPromise;
};

// Seed initial data ONLY once on first app run if user has no data in cloud or locally.
// Never resurrect items deleted by the user.
export const initDB = async (): Promise<void> => {
  const hasSeeded = localStorage.getItem(SEEDED_FLAG);
  if (hasSeeded) return;

  const db = await getDB();
  const itemCount = await db.count('items');
  if (itemCount === 0) {
    // If Supabase already has user's real items, skip sample seeding
    try {
      const cloudItems = await fetchSupabaseItems();
      if (cloudItems.length > 0) {
        localStorage.setItem(SEEDED_FLAG, 'true');
        return;
      }
    } catch {}

    const tx = db.transaction(['items', 'collections', 'outfits'], 'readwrite');
    for (const item of INITIAL_ITEMS) {
      await tx.objectStore('items').put(item);
    }
    for (const col of INITIAL_COLLECTIONS) {
      await tx.objectStore('collections').put(col);
    }
    for (const outfit of INITIAL_OUTFITS) {
      await tx.objectStore('outfits').put(outfit);
    }
    await tx.done;
  }
  localStorage.setItem(SEEDED_FLAG, 'true');
};

// Purge the 9 demo placeholder garments permanently
export const purgeDemoItems = async (): Promise<void> => {
  for (const id of DEMO_ITEM_IDS) {
    markItemAsDeleted(id);
  }

  const db = await getDB();
  const tx = db.transaction(['items', 'collections', 'outfits'], 'readwrite');
  for (const id of DEMO_ITEM_IDS) {
    await tx.objectStore('items').delete(id);
  }
  await tx.done;

  // Ensure they are also deleted from Supabase cloud
  for (const id of DEMO_ITEM_IDS) {
    deleteClothingItemFromSupabase(id).catch(() => {});
  }
  localStorage.setItem(DEMO_PURGED_FLAG, 'true');
};

const CATALOG_NUMBER_REGEX = /^ARC-CLO-(\d+)$/i;

export const parseCatalogSequence = (catalogNumber?: string): number | null => {
  if (!catalogNumber) return null;
  const match = catalogNumber.trim().match(CATALOG_NUMBER_REGEX);
  if (!match) return null;
  const parsed = Number.parseInt(match[1], 10);
  return Number.isNaN(parsed) ? null : parsed;
};

export const formatCatalogNumber = (sequence: number): string =>
  `ARC-CLO-${String(sequence).padStart(3, '0')}`;

export const getNextCatalogNumber = (items: ClothingItem[]): string => {
  let maxSeq = 0;
  for (const item of items) {
    const seq = parseCatalogSequence(item.catalogNumber);
    if (seq !== null && seq > maxSeq) {
      maxSeq = seq;
    }
  }
  return formatCatalogNumber(Math.max(maxSeq, items.length) + 1);
};

export const deduplicateCatalogNumbers = (
  items: ClothingItem[]
): { items: ClothingItem[]; updated: ClothingItem[] } => {
  if (items.length === 0) return { items, updated: [] };

  // Sort oldest-first so original garments keep their existing catalog numbers
  const chronological = [...items].sort((a, b) => {
    if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
    return a.id.localeCompare(b.id);
  });

  let maxSeq = 0;
  for (const item of chronological) {
    const seq = parseCatalogSequence(item.catalogNumber);
    if (seq !== null && seq > maxSeq) {
      maxSeq = seq;
    }
  }

  const used = new Set<string>();
  const updated: ClothingItem[] = [];
  const normalizedMap = new Map<string, ClothingItem>();

  for (const item of chronological) {
    const rawCode = (item.catalogNumber || '').trim();
    const key = rawCode.toUpperCase();

    if (!rawCode || used.has(key)) {
      let nextSeq = maxSeq + 1;
      while (used.has(formatCatalogNumber(nextSeq).toUpperCase())) {
        nextSeq++;
      }
      maxSeq = nextSeq;
      const newCode = formatCatalogNumber(nextSeq);
      const updatedItem: ClothingItem = {
        ...item,
        catalogNumber: newCode,
        updatedAt: Date.now(),
      };
      used.add(newCode.toUpperCase());
      updated.push(updatedItem);
      normalizedMap.set(item.id, updatedItem);
    } else {
      used.add(key);
      normalizedMap.set(item.id, item);
    }
  }

  const resultItems = items.map((item) => normalizedMap.get(item.id) || item);
  return { items: resultItems, updated };
};

export const ACQUIRED_MONTHS: { value: number; short: string; label: string }[] = [
  { value: 1, short: 'Jan', label: 'January' },
  { value: 2, short: 'Feb', label: 'February' },
  { value: 3, short: 'Mar', label: 'March' },
  { value: 4, short: 'Apr', label: 'April' },
  { value: 5, short: 'May', label: 'May' },
  { value: 6, short: 'Jun', label: 'June' },
  { value: 7, short: 'Jul', label: 'July' },
  { value: 8, short: 'Aug', label: 'August' },
  { value: 9, short: 'Sep', label: 'September' },
  { value: 10, short: 'Oct', label: 'October' },
  { value: 11, short: 'Nov', label: 'November' },
  { value: 12, short: 'Dec', label: 'December' },
];

export const formatAcquiredDate = (year?: number, month?: number): string => {
  if (!year) return 'Unknown';
  if (month && month >= 1 && month <= 12) {
    const monthMeta = ACQUIRED_MONTHS[month - 1];
    return `${monthMeta.short} ${year}`;
  }
  return String(year);
};

export const compareByYearAcquired = (a: ClothingItem, b: ClothingItem): number => {
  const yearA = a.yearAcquired ?? 0;
  const yearB = b.yearAcquired ?? 0;
  if (yearA !== yearB) return yearB - yearA;

  const monthA = a.monthAcquired ?? 0;
  const monthB = b.monthAcquired ?? 0;
  if (monthA !== monthB) return monthB - monthA;

  return b.createdAt - a.createdAt;
};

export const guessYearAcquired = (item: ClothingItem): number => {
  const currentYear = new Date().getFullYear();

  // 1. Check notes or name for an explicit 4-digit year (e.g. "2023", "bought 2024")
  const textToScan = `${item.notes || ''} ${item.name || ''}`;
  const yearMatches = textToScan.match(/\b(19[5-9]\d|20\d{2})\b/g);
  if (yearMatches) {
    for (const match of yearMatches) {
      const parsed = Number.parseInt(match, 10);
      if (parsed >= 1950 && parsed <= currentYear) {
        return parsed;
      }
    }
  }

  // 2. Fallback to the year the garment was registered in the archive
  if (item.createdAt) {
    const createdYear = new Date(item.createdAt).getFullYear();
    if (!Number.isNaN(createdYear) && createdYear >= 1950 && createdYear <= currentYear) {
      return createdYear;
    }
  }

  return currentYear;
};

export const backfillYearAcquired = (
  items: ClothingItem[]
): { items: ClothingItem[]; updated: ClothingItem[] } => {
  const updated: ClothingItem[] = [];
  const resultItems = items.map((item) => {
    if (typeof item.yearAcquired === 'number' && !Number.isNaN(item.yearAcquired)) {
      return item;
    }
    const guessed = guessYearAcquired(item);
    const updatedItem: ClothingItem = {
      ...item,
      yearAcquired: guessed,
      updatedAt: Date.now(),
    };
    updated.push(updatedItem);
    return updatedItem;
  });
  return { items: resultItems, updated };
};

// Item Operations
export const getAllItems = async (): Promise<ClothingItem[]> => {
  await initDB();
  const db = await getDB();

  // One-time auto-purge of demo items if the user has custom items
  if (!localStorage.getItem(DEMO_PURGED_FLAG)) {
    const all = await db.getAll('items');
    const hasCustomItems = all.some((item) => !DEMO_ITEM_IDS.includes(item.id));
    if (hasCustomItems) {
      await purgeDemoItems();
    }
  }

  const deletedIds = getDeletedItemIds();

  // Clean out any lingering deleted items from IndexedDB
  const initialLocal = await db.getAll('items');
  const itemsToPurgeLocally = initialLocal.filter((i) => deletedIds.has(i.id));
  if (itemsToPurgeLocally.length > 0) {
    const purgeTx = db.transaction('items', 'readwrite');
    for (const item of itemsToPurgeLocally) {
      await purgeTx.objectStore('items').delete(item.id);
    }
    await purgeTx.done;
  }

  const localItems = (await db.getAll('items')).filter((i) => !deletedIds.has(i.id));

  // Automatic 2-way sync with Supabase cloud table
  try {
    const cloudItems = await fetchSupabaseItems();
    
    // Purge any cloud items that match locally deleted IDs
    for (const c of cloudItems) {
      if (deletedIds.has(c.id)) {
        deleteClothingItemFromSupabase(c.id).catch(() => {});
      }
    }

    const validCloudItems = cloudItems.filter((c) => !deletedIds.has(c.id));
    const cloudMap = new Map(validCloudItems.map((c) => [c.id, c]));
    const localMap = new Map(localItems.map((l) => [l.id, l]));

    // 1. Push any local custom garments that aren't yet in Supabase table or are newer locally
    for (const localItem of localItems) {
      const cloudMatch = cloudMap.get(localItem.id);
      if ((!cloudMatch || localItem.updatedAt > cloudMatch.updatedAt) && !deletedIds.has(localItem.id)) {
        await syncClothingItemToSupabase(localItem);
      }
    }

    // 2. Pull down any cloud items saved from other devices (when missing or newer in cloud)
    if (validCloudItems.length > 0) {
      const tx = db.transaction('items', 'readwrite');
      for (const item of validCloudItems) {
        const localMatch = localMap.get(item.id);
        if (!localMatch || item.updatedAt >= localMatch.updatedAt) {
          const mergedItem: ClothingItem = {
            ...item,
            yearAcquired: item.yearAcquired ?? localMatch?.yearAcquired,
            monthAcquired: item.monthAcquired ?? localMatch?.monthAcquired,
          };
          await tx.objectStore('items').put(mergedItem);
        }
      }
      await tx.done;
    }
  } catch {
    // Offline mode: proceed with local items
  }

  const rawItems = (await db.getAll('items')).filter((i) => !deletedIds.has(i.id));
  const { items: dedupedItems, updated: dedupUpdated } = deduplicateCatalogNumbers(rawItems);
  const { items, updated: yearUpdated } = backfillYearAcquired(dedupedItems);

  // Merge any items updated by catalog deduplication or yearAcquired backfill
  const updatedMap = new Map<string, ClothingItem>();
  for (const item of dedupUpdated) updatedMap.set(item.id, item);
  for (const item of yearUpdated) updatedMap.set(item.id, item);
  const updated = Array.from(updatedMap.values());

  if (updated.length > 0) {
    const normalizeTx = db.transaction('items', 'readwrite');
    for (const item of updated) {
      await normalizeTx.objectStore('items').put(item);
    }
    await normalizeTx.done;

    // Persist normalized catalog numbers & guessed acquisition years to Supabase
    await Promise.all(
      updated.map((item) => syncClothingItemToSupabase(item).catch(() => false))
    );
  }

  return items.sort(compareByYearAcquired);
};

export const getItemById = async (id: string): Promise<ClothingItem | undefined> => {
  const db = await getDB();
  const item = await db.get('items', id);
  if (!item || getDeletedItemIds().has(id)) return undefined;
  return item;
};

export const saveItem = async (item: ClothingItem): Promise<void> => {
  // If item was previously deleted, un-delete it
  const deletedIds = getDeletedItemIds();
  if (deletedIds.has(item.id)) {
    deletedIds.delete(item.id);
    localStorage.setItem(DELETED_ITEMS_KEY, JSON.stringify([...deletedIds]));
  }

  const db = await getDB();
  const existingItems = (await db.getAll('items')).filter((i) => !deletedIds.has(i.id));
  const previousItem = existingItems.find((other) => other.id === item.id);
  const candidateCode = (item.catalogNumber || '').trim().toUpperCase();
  const hasDuplicateCode =
    !candidateCode ||
    existingItems.some(
      (other) => other.id !== item.id && (other.catalogNumber || '').trim().toUpperCase() === candidateCode
    );

  const itemToSave: ClothingItem = hasDuplicateCode
    ? { ...item, catalogNumber: getNextCatalogNumber(existingItems) }
    : item;

  await db.put('items', itemToSave);
  // Attempt background sync to Supabase table if configured
  syncClothingItemToSupabase(itemToSave).catch(() => {});

  // If the item's photo was replaced, delete the old cloud image if no other item uses it
  if (
    previousItem?.imageUrl &&
    previousItem.imageUrl !== itemToSave.imageUrl &&
    !existingItems.some((other) => other.id !== item.id && other.imageUrl === previousItem.imageUrl)
  ) {
    deleteStorageImageByUrl(previousItem.imageUrl).catch(() => {});
  }
};

export const deleteItem = async (id: string): Promise<void> => {
  // 1. Mark as permanently deleted in local tombstone registry
  markItemAsDeleted(id);

  // 2. Remove from local IndexedDB
  const db = await getDB();
  const allItemsBeforeDelete = await db.getAll('items');
  const itemToDelete = allItemsBeforeDelete.find((i) => i.id === id);
  const imageStillReferencedElsewhere = Boolean(
    itemToDelete?.imageUrl &&
      allItemsBeforeDelete.some((other) => other.id !== id && other.imageUrl === itemToDelete.imageUrl)
  );

  const tx = db.transaction(['items', 'collections', 'outfits'], 'readwrite');
  await tx.objectStore('items').delete(id);

  // Remove from any collections
  const collections = await tx.objectStore('collections').getAll();
  for (const col of collections) {
    if (col.itemIds.includes(id)) {
      col.itemIds = col.itemIds.filter((itemId) => itemId !== id);
      await tx.objectStore('collections').put(col);
    }
  }

  // Remove from outfits if assigned
  const outfits = await tx.objectStore('outfits').getAll();
  for (const outfit of outfits) {
    if (!outfit.slots) continue;
    let changed = false;
    const slots = { ...outfit.slots };
    (['outerwearId', 'topId', 'bottomId', 'dressId', 'shoesId', 'accessoryId'] as const).forEach((slotKey) => {
      if (slots[slotKey] === id) {
        slots[slotKey] = undefined;
        changed = true;
      }
    });
    if (slots.itemIds && slots.itemIds.includes(id)) {
      slots.itemIds = slots.itemIds.filter((itemId) => itemId !== id);
      changed = true;
    }
    if (changed) {
      outfit.slots = slots;
      outfit.updatedAt = Date.now();
      await tx.objectStore('outfits').put(outfit);
    }
  }

  await tx.done;

  // 3. Await deletion from Supabase so it does not resurrect on refresh
  try {
    await deleteClothingItemFromSupabase(id);
    if (itemToDelete?.imageUrl && !imageStillReferencedElsewhere) {
      await deleteStorageImageByUrl(itemToDelete.imageUrl);
    }
  } catch {
    // Offline or network error: tombstone prevents resurrection
  }
};

const COLLECTIONS_BACKUP_KEY = 'archival_collections_mirror_v1';

// Collection / Pack Operations (Multi-Tier: IndexedDB + localStorage mirror + Supabase Cloud Sync)
export const getAllCollections = async (): Promise<Collection[]> => {
  await initDB();
  const db = await getDB();
  let localCollections = await db.getAll('collections');

  // If local IndexedDB is empty, check localStorage backup
  if (localCollections.length === 0) {
    try {
      const raw = localStorage.getItem(COLLECTIONS_BACKUP_KEY);
      if (raw) {
        const mirrored: Collection[] = JSON.parse(raw);
        if (mirrored.length > 0) {
          const tx = db.transaction('collections', 'readwrite');
          for (const c of mirrored) {
            await tx.objectStore('collections').put(c);
          }
          await tx.done;
          localCollections = mirrored;
        }
      }
    } catch {}
  }

  // Automatic 2-way sync with Supabase cloud table (enables iPhone <-> Mac sync)
  try {
    const cloudCollections = await fetchSupabaseCollections();
    const cloudIds = new Set(cloudCollections.map((c) => c.id));

    // 1. Push any local collections that aren't yet in Supabase table
    for (const localCol of localCollections) {
      if (!cloudIds.has(localCol.id)) {
        await syncCollectionToSupabase(localCol);
      }
    }

    // 2. Pull down any cloud collections saved from other devices
    if (cloudCollections.length > 0) {
      const tx = db.transaction('collections', 'readwrite');
      for (const c of cloudCollections) {
        await tx.objectStore('collections').put(c);
      }
      await tx.done;

      localCollections = await db.getAll('collections');
    }
  } catch {
    // Offline mode: proceed with local collections
  }

  // Always keep localStorage mirror updated
  try {
    localStorage.setItem(COLLECTIONS_BACKUP_KEY, JSON.stringify(localCollections));
  } catch {}

  return localCollections.sort((a, b) => b.createdAt - a.createdAt);
};

export const saveCollection = async (collection: Collection): Promise<void> => {
  // 1. Save to local IndexedDB
  const db = await getDB();
  await db.put('collections', collection);

  // 2. Save to localStorage mirror immediately
  try {
    const raw = localStorage.getItem(COLLECTIONS_BACKUP_KEY);
    const list: Collection[] = raw ? JSON.parse(raw) : [];
    const filtered = list.filter((c) => c.id !== collection.id);
    filtered.unshift(collection);
    localStorage.setItem(COLLECTIONS_BACKUP_KEY, JSON.stringify(filtered));
  } catch {}

  // 3. Sync to Supabase cloud if configured
  try {
    await syncCollectionToSupabase(collection);
  } catch {}
};

export const deleteCollection = async (id: string): Promise<void> => {
  // 1. Delete from local IndexedDB
  const db = await getDB();
  await db.delete('collections', id);

  // 2. Delete from localStorage mirror
  try {
    const raw = localStorage.getItem(COLLECTIONS_BACKUP_KEY);
    if (raw) {
      const list: Collection[] = JSON.parse(raw);
      const filtered = list.filter((c) => c.id !== id);
      localStorage.setItem(COLLECTIONS_BACKUP_KEY, JSON.stringify(filtered));
    }
  } catch {}

  // 3. Delete from Supabase cloud
  try {
    await deleteCollectionFromSupabase(id);
  } catch {}
};

export const toggleItemInCollection = async (collectionId: string, itemId: string): Promise<boolean> => {
  const db = await getDB();
  const col = await db.get('collections', collectionId);
  if (!col) return false;

  const exists = col.itemIds.includes(itemId);
  if (exists) {
    col.itemIds = col.itemIds.filter((id) => id !== itemId);
  } else {
    col.itemIds.push(itemId);
  }
  col.updatedAt = Date.now();
  await saveCollection(col);
  return !exists;
};

const OUTFITS_BACKUP_KEY = 'archival_outfits_mirror_v1';
const DELETED_OUTFITS_KEY = 'archival_closet_deleted_outfit_ids_v1';

export const getDeletedOutfitIds = (): Set<string> => {
  try {
    const raw = localStorage.getItem(DELETED_OUTFITS_KEY);
    return new Set(raw ? JSON.parse(raw) : []);
  } catch {
    return new Set();
  }
};

export const markOutfitAsDeleted = (id: string): void => {
  try {
    const set = getDeletedOutfitIds();
    set.add(id);
    localStorage.setItem(DELETED_OUTFITS_KEY, JSON.stringify([...set]));
  } catch {}
};

// Outfit Operations (Multi-Tier: IndexedDB + localStorage mirror + Supabase Cloud Sync)
export const getAllOutfits = async (): Promise<Outfit[]> => {
  await initDB();
  const db = await getDB();
  const deletedIds = getDeletedOutfitIds();

  // Purge any tombstoned outfits lingering in local IndexedDB
  const initialLocal = await db.getAll('outfits');
  const toPurgeLocally = initialLocal.filter((o) => deletedIds.has(o.id));
  if (toPurgeLocally.length > 0) {
    const purgeTx = db.transaction('outfits', 'readwrite');
    for (const o of toPurgeLocally) {
      await purgeTx.objectStore('outfits').delete(o.id);
    }
    await purgeTx.done;
  }

  let localOutfits = initialLocal.filter((o) => !deletedIds.has(o.id));

  // If local IndexedDB is empty, check localStorage backup (excluding tombstoned IDs)
  if (localOutfits.length === 0) {
    try {
      const raw = localStorage.getItem(OUTFITS_BACKUP_KEY);
      if (raw) {
        const mirrored: Outfit[] = JSON.parse(raw).filter((o: Outfit) => !deletedIds.has(o.id));
        if (mirrored.length > 0) {
          const tx = db.transaction('outfits', 'readwrite');
          for (const o of mirrored) {
            await tx.objectStore('outfits').put(o);
          }
          await tx.done;
          localOutfits = mirrored;
        }
      }
    } catch {}
  }

  // Automatic 2-way sync with Supabase cloud table (enables iPhone <-> Mac sync)
  try {
    const cloudOutfits = await fetchSupabaseOutfits();

    // Retry deleting any cloud outfits that match locally deleted IDs
    for (const c of cloudOutfits) {
      if (deletedIds.has(c.id)) {
        deleteOutfitFromSupabase(c.id).catch(() => {});
      }
    }

    const validCloudOutfits = cloudOutfits.filter((c) => !deletedIds.has(c.id));
    const cloudMap = new Map(validCloudOutfits.map((c) => [c.id, c]));
    const localMap = new Map(localOutfits.map((l) => [l.id, l]));

    // 1. Push any local outfits that aren't yet in Supabase table or have newer edits
    for (const localOutfit of localOutfits) {
      const cloudMatch = cloudMap.get(localOutfit.id);
      if ((!cloudMatch || localOutfit.updatedAt > cloudMatch.updatedAt) && !deletedIds.has(localOutfit.id)) {
        await syncOutfitToSupabase(localOutfit);
      }
    }

    // 2. Pull down any cloud outfits saved from other devices (when missing or newer in cloud)
    if (validCloudOutfits.length > 0) {
      const tx = db.transaction('outfits', 'readwrite');
      for (const o of validCloudOutfits) {
        const localMatch = localMap.get(o.id);
        if (!localMatch || o.updatedAt >= localMatch.updatedAt) {
          await tx.objectStore('outfits').put(o);
        }
      }
      await tx.done;

      localOutfits = (await db.getAll('outfits')).filter((o) => !deletedIds.has(o.id));
    }
  } catch {
    // Offline mode: proceed with local outfits
  }

  // Always keep localStorage mirror updated
  try {
    localStorage.setItem(OUTFITS_BACKUP_KEY, JSON.stringify(localOutfits));
  } catch {}

  return localOutfits.sort((a, b) => b.createdAt - a.createdAt);
};

export const saveOutfit = async (outfit: Outfit): Promise<void> => {
  // If outfit was previously deleted, un-delete it
  const deletedIds = getDeletedOutfitIds();
  if (deletedIds.has(outfit.id)) {
    deletedIds.delete(outfit.id);
    localStorage.setItem(DELETED_OUTFITS_KEY, JSON.stringify([...deletedIds]));
  }

  // 1. Save to local IndexedDB
  const db = await getDB();
  await db.put('outfits', outfit);

  // 2. Save to localStorage mirror immediately
  try {
    const raw = localStorage.getItem(OUTFITS_BACKUP_KEY);
    const list: Outfit[] = raw ? JSON.parse(raw) : [];
    const filtered = list.filter((o) => o.id !== outfit.id);
    filtered.unshift(outfit);
    localStorage.setItem(OUTFITS_BACKUP_KEY, JSON.stringify(filtered));
  } catch {}

  // 3. Sync to Supabase cloud if configured
  try {
    await syncOutfitToSupabase(outfit);
  } catch {}
};

export const deleteOutfit = async (id: string): Promise<void> => {
  // 1. Mark as permanently deleted in local tombstone registry so it never resurrects on reload
  markOutfitAsDeleted(id);

  // 2. Delete from local IndexedDB
  const db = await getDB();
  await db.delete('outfits', id);

  // 3. Delete from localStorage mirror
  try {
    const raw = localStorage.getItem(OUTFITS_BACKUP_KEY);
    if (raw) {
      const list: Outfit[] = JSON.parse(raw);
      const filtered = list.filter((o) => o.id !== id);
      localStorage.setItem(OUTFITS_BACKUP_KEY, JSON.stringify(filtered));
    }
  } catch {}

  // 4. Delete from Supabase cloud
  try {
    await deleteOutfitFromSupabase(id);
  } catch {}
};

// Reset to sample catalog
export const resetToSeedData = async (): Promise<void> => {
  localStorage.removeItem(DELETED_ITEMS_KEY);
  localStorage.removeItem(DELETED_OUTFITS_KEY);
  localStorage.removeItem(DEMO_PURGED_FLAG);

  const db = await getDB();
  const tx = db.transaction(['items', 'collections', 'outfits'], 'readwrite');
  await tx.objectStore('items').clear();
  await tx.objectStore('collections').clear();
  await tx.objectStore('outfits').clear();

  for (const item of INITIAL_ITEMS) {
    await tx.objectStore('items').put(item);
  }
  for (const col of INITIAL_COLLECTIONS) {
    await tx.objectStore('collections').put(col);
  }
  for (const outfit of INITIAL_OUTFITS) {
    await tx.objectStore('outfits').put(outfit);
  }
  await tx.done;
  localStorage.setItem(SEEDED_FLAG, 'true');
};
