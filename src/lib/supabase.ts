import { createClient, SupabaseClient, Session } from '@supabase/supabase-js';
import { ClothingItem, Outfit, Collection } from '../types';

const DEFAULT_URL = 'https://oaqzbymmhusbhvscfcrp.supabase.co';
const DEFAULT_KEY = 'sb_publishable_Y8hY9if-e5PdwcmCKALzsQ_bzUpYVHp';

// Read from env or local storage config with pre-configured defaults
const getEnvOrStorage = (key: string, storageKey: string, defaultValue: string): string => {
  const envVal = (import.meta.env as unknown as Record<string, string | undefined>)[key];
  return envVal || localStorage.getItem(storageKey) || defaultValue;
};

export const getSupabaseConfig = () => {
  const url = getEnvOrStorage('VITE_SUPABASE_URL', 'archival_supabase_url', DEFAULT_URL);
  const anonKey = getEnvOrStorage('VITE_SUPABASE_ANON_KEY', 'archival_supabase_anon_key', DEFAULT_KEY);
  return { url, anonKey, isConfigured: Boolean(url && anonKey) };
};

let supabaseInstance: SupabaseClient | null = null;

export const getSupabaseClient = (): SupabaseClient | null => {
  const { url, anonKey, isConfigured } = getSupabaseConfig();
  if (!isConfigured) return null;
  if (!supabaseInstance) {
    supabaseInstance = createClient(url, anonKey);
  }
  return supabaseInstance;
};

export const setSupabaseConfig = (url: string, anonKey: string) => {
  localStorage.setItem('archival_supabase_url', url);
  localStorage.setItem('archival_supabase_anon_key', anonKey);
  supabaseInstance = url && anonKey ? createClient(url, anonKey) : null;
};

// --- SUPABASE AUTH HELPERS ---

export const getAuthSession = async (): Promise<Session | null> => {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data, error } = await client.auth.getSession();
  if (error) return null;
  return data.session;
};

export const signInWithEmailPassword = async (
  email: string,
  password: string
): Promise<{ session: Session | null; error?: string }> => {
  const client = getSupabaseClient();
  if (!client) {
    return { session: null, error: 'Supabase client is not configured.' };
  }
  const { data, error } = await client.auth.signInWithPassword({ email, password });
  if (error) {
    return { session: null, error: error.message };
  }
  return { session: data.session };
};

export const signOutSupabase = async (): Promise<void> => {
  const client = getSupabaseClient();
  if (!client) return;
  await client.auth.signOut();
};

export const onAuthStateChange = (
  callback: (session: Session | null) => void
): (() => void) => {
  const client = getSupabaseClient();
  if (!client) return () => {};
  const { data } = client.auth.onAuthStateChange((_event, session) => {
    callback(session);
  });
  return () => {
    data.subscription.unsubscribe();
  };
};

// Gate all cloud reads/writes/uploads behind an active authenticated session
const getAuthenticatedClient = async (): Promise<SupabaseClient | null> => {
  const client = getSupabaseClient();
  if (!client) return null;
  const { data, error } = await client.auth.getSession();
  if (error || !data.session) return null;
  return client;
};

export const isCloudUrl = (url: string): boolean => {
  if (!url) return false;
  return url.startsWith('http://') || url.startsWith('https://');
};

export interface UploadResult {
  success: boolean;
  url: string;
  isCloud: boolean;
  error?: string;
}

export const SQL_STORAGE_SETUP = `-- Run this in your Supabase SQL Editor.
-- Replace <YOUR-USER-UUID> with your Supabase Auth user UUID (Authentication -> Users).

-- 1. Create storage bucket
insert into storage.buckets (id, name, public)
values ('closet-images', 'closet-images', true)
on conflict (id) do nothing;

-- 2. Lock closet-images storage.objects strictly to your user UUID
drop policy if exists "Allow Public All" on storage.objects;
drop policy if exists "Allow Owner All on closet-images" on storage.objects;
create policy "Allow Owner All on closet-images"
on storage.objects for all
to authenticated
using (
  bucket_id = 'closet-images'
  and auth.uid() = '<YOUR-USER-UUID>'
)
with check (
  bucket_id = 'closet-images'
  and auth.uid() = '<YOUR-USER-UUID>'
);`;

export const SQL_TABLE_SETUP = `-- 1. Closet Items table in Supabase
create table if not exists public.closet_items (
  id text primary key,
  catalog_number text,
  name text,
  category text,
  subcategory text,
  designer text,
  color text,
  fabric text,
  year_acquired integer,
  month_acquired integer,
  seasons text[],
  notes text,
  image_url text,
  created_at bigint,
  updated_at bigint
);

alter table public.closet_items add column if not exists year_acquired integer;
alter table public.closet_items add column if not exists month_acquired integer;

alter table public.closet_items enable row level security;
drop policy if exists "Allow public access to closet_items" on public.closet_items;
drop policy if exists "Allow owner access to closet_items" on public.closet_items;
create policy "Allow owner access to closet_items"
on public.closet_items for all
to authenticated
using (auth.uid() = '<YOUR-USER-UUID>')
with check (auth.uid() = '<YOUR-USER-UUID>');

-- 2. Closet Outfits table in Supabase (enables outfit sync across iPhone & Mac)
create table if not exists public.closet_outfits (
  id text primary key,
  title text not null,
  occasion text,
  notes text,
  slots jsonb not null default '{}'::jsonb,
  created_at bigint not null,
  updated_at bigint not null
);

alter table public.closet_outfits enable row level security;
drop policy if exists "Allow public access to closet_outfits" on public.closet_outfits;
drop policy if exists "Allow owner access to closet_outfits" on public.closet_outfits;
create policy "Allow owner access to closet_outfits"
on public.closet_outfits for all
to authenticated
using (auth.uid() = '<YOUR-USER-UUID>')
with check (auth.uid() = '<YOUR-USER-UUID>');

-- 3. Closet Collections / Packs table in Supabase (enables packs sync across iPhone & Mac)
create table if not exists public.closet_collections (
  id text primary key,
  title text not null,
  subtitle text,
  description text,
  item_ids text[] not null default '{}',
  created_at bigint not null,
  updated_at bigint not null
);

alter table public.closet_collections enable row level security;
drop policy if exists "Allow public access to closet_collections" on public.closet_collections;
drop policy if exists "Allow owner access to closet_collections" on public.closet_collections;
create policy "Allow owner access to closet_collections"
on public.closet_collections for all
to authenticated
using (auth.uid() = '<YOUR-USER-UUID>')
with check (auth.uid() = '<YOUR-USER-UUID>');`;

// Test Supabase connectivity, bucket existence, and write permissions
export interface SupabaseHealth {
  connected: boolean;
  projectUrl: string;
  bucketExists: boolean;
  bucketName: string;
  canUpload: boolean;
  error?: string;
}

export const testSupabaseHealth = async (): Promise<SupabaseHealth> => {
  const baseClient = getSupabaseClient();
  const { url } = getSupabaseConfig();

  if (!baseClient) {
    return {
      connected: false,
      projectUrl: url,
      bucketExists: false,
      bucketName: 'closet-images',
      canUpload: false,
      error: 'Supabase client is not configured.',
    };
  }

  const client = await getAuthenticatedClient();
  if (!client) {
    return {
      connected: true,
      projectUrl: url,
      bucketExists: false,
      bucketName: 'closet-images',
      canUpload: false,
      error: 'Authentication required. Sign in with your Supabase account to test cloud storage.',
    };
  }

  try {
    const bucketName = 'closet-images';
    const testFileName = `health-check-${Date.now()}.txt`;
    const testBlob = new Blob(['archival-health-ping'], { type: 'text/plain' });

    // Directly test upload permissions on closet-images bucket
    const { error: uploadError } = await client.storage
      .from(bucketName)
      .upload(testFileName, testBlob, { upsert: true });

    if (!uploadError) {
      // Clean up test file
      await client.storage.from(bucketName).remove([testFileName]);
      return {
        connected: true,
        projectUrl: url,
        bucketExists: true,
        bucketName,
        canUpload: true,
      };
    }

    // If upload had an error, analyze it
    const msg = uploadError.message.toLowerCase();
    const isBucketMissing = msg.includes('bucket not found') || msg.includes('not found');
    const isRls = msg.includes('policy') || msg.includes('row-level security') || msg.includes('violates');

    return {
      connected: true,
      projectUrl: url,
      bucketExists: !isBucketMissing,
      bucketName,
      canUpload: false,
      error: isBucketMissing
        ? 'Bucket "closet-images" was not found in Supabase.'
        : isRls
        ? `Upload was blocked by RLS policy: ${uploadError.message}`
        : uploadError.message,
    };
  } catch (err) {
    return {
      connected: false,
      projectUrl: url,
      bucketExists: false,
      bucketName: 'closet-images',
      canUpload: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
};

const MAX_UPLOAD_DIMENSION = 1400;
const JPEG_UPLOAD_QUALITY = 0.82;
const MAX_INLINE_DATA_URL_BYTES = 10 * 1024; // 10 KB Postgres guardrail

// Client-side canvas resize/compression helper:
// Caps longest side at 1400px, preserves PNG transparency for PNG cutouts,
// and encodes non-PNG raster photos as JPEG 0.82.
const optimizeImageForUpload = async (
  file: File,
  maxDimension: number = MAX_UPLOAD_DIMENSION
): Promise<File> => {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return file;
  }

  const lowerName = file.name.toLowerCase();
  const isSvg = file.type === 'image/svg+xml' || lowerName.endsWith('.svg');
  if (isSvg || !file.type.startsWith('image/')) {
    return file;
  }

  const isPng = file.type === 'image/png' || lowerName.endsWith('.png');
  const objectUrl = URL.createObjectURL(file);

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Failed to decode image for optimization'));
      el.src = objectUrl;
    });

    const srcWidth = img.naturalWidth || img.width;
    const srcHeight = img.naturalHeight || img.height;
    if (!srcWidth || !srcHeight) return file;

    const scale = Math.min(1, maxDimension / Math.max(srcWidth, srcHeight));
    const targetWidth = Math.max(1, Math.round(srcWidth * scale));
    const targetHeight = Math.max(1, Math.round(srcHeight * scale));

    // Skip re-encoding small PNGs that already fit within the dimension budget
    if (isPng && scale === 1 && file.size <= 1_500_000) {
      return file;
    }

    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return file;

    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';

    const outputMime = isPng ? 'image/png' : 'image/jpeg';
    if (!isPng) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, targetWidth, targetHeight);
    }
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    const blob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob(resolve, outputMime, isPng ? undefined : JPEG_UPLOAD_QUALITY);
    });
    if (!blob) return file;

    // Only keep the re-encoded file if it was resized or is actually smaller
    if (scale === 1 && blob.size >= file.size) {
      return file;
    }

    const baseName = file.name.replace(/\.[^.]+$/, '') || 'garment';
    const ext = isPng ? 'png' : 'jpg';
    return new File([blob], `${baseName}.${ext}`, { type: outputMime });
  } catch {
    return file;
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
};

// Storage upload helper with fallback and detailed status
export const uploadClothingImage = async (
  file: File,
  fallbackDataUrl?: string
): Promise<UploadResult> => {
  const client = await getAuthenticatedClient();
  const fallback = fallbackDataUrl || '';

  if (!client) {
    return {
      success: false,
      url: fallback,
      isCloud: false,
      error: 'Authentication required for cloud upload. Saved locally.',
    };
  }

  try {
    const uploadFile = await optimizeImageForUpload(file);
    const ext = uploadFile.name.split('.').pop() || 'png';
    const filename = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}.${ext}`;
    const filePath = `items/${filename}`;

    const bucketsToTry = ['closet-images', 'item-photos'];
    let lastError: string | undefined;

    for (const bucketName of bucketsToTry) {
      const { error: uploadError } = await client.storage
        .from(bucketName)
        .upload(filePath, uploadFile, {
          contentType: uploadFile.type || 'image/png',
          upsert: true,
        });

      if (!uploadError) {
        const { data } = client.storage.from(bucketName).getPublicUrl(filePath);
        return {
          success: true,
          url: data.publicUrl,
          isCloud: true,
        };
      } else {
        lastError = uploadError.message;
      }
    }

    return {
      success: false,
      url: fallback,
      isCloud: false,
      error: lastError || 'Bucket "closet-images" upload failed.',
    };
  } catch (err) {
    const errMsg = err instanceof Error ? err.message : String(err);
    return {
      success: false,
      url: fallback,
      isCloud: false,
      error: errMsg,
    };
  }
};

// Convert Data URL to a real File, supporting both Base64 and UTF-8/SVG data URIs
export const dataUrlToFile = (dataUrl: string, fileNamePrefix: string = 'garment'): File => {
  const parts = dataUrl.split(',');
  const header = parts[0];
  const data = parts.slice(1).join(',');

  const mimeMatch = header.match(/data:([^;,]+)/);
  const mime = mimeMatch ? mimeMatch[1] : 'image/png';
  const isBase64 = header.includes(';base64');

  let u8arr: Uint8Array;
  if (isBase64) {
    const bstr = atob(data);
    let n = bstr.length;
    u8arr = new Uint8Array(n);
    while (n--) {
      u8arr[n] = bstr.charCodeAt(n);
    }
  } else {
    // UTF-8 / URL-encoded (e.g. data:image/svg+xml;utf8,...)
    const decoded = decodeURIComponent(data);
    const encoder = new TextEncoder();
    u8arr = encoder.encode(decoded);
  }

  let ext = 'png';
  if (mime.includes('svg')) ext = 'svg';
  else if (mime.includes('jpeg') || mime.includes('jpg')) ext = 'jpg';
  else if (mime.includes('webp')) ext = 'webp';

  return new File([u8arr], `${fileNamePrefix}.${ext}`, { type: mime });
};

// Convert Data URL to Blob and upload to Supabase
export const uploadDataUrlToSupabase = async (
  dataUrl: string,
  fileNamePrefix: string = 'garment'
): Promise<UploadResult> => {
  try {
    const file = dataUrlToFile(dataUrl, fileNamePrefix);
    return uploadClothingImage(file, dataUrl);
  } catch (err) {
    return {
      success: false,
      url: dataUrl,
      isCloud: false,
      error: err instanceof Error ? err.message : String(err),
    };
  }
};

// Extract the object path inside a Supabase Storage bucket from a public URL
export const extractStoragePathFromUrl = (
  url: string,
  bucketName: string = 'closet-images'
): string | null => {
  if (!url || !isCloudUrl(url)) return null;
  const marker = `/storage/v1/object/public/${bucketName}/`;
  const idx = url.indexOf(marker);
  if (idx === -1) return null;
  const rawPath = url.slice(idx + marker.length).split('?')[0];
  try {
    return decodeURIComponent(rawPath);
  } catch {
    return rawPath;
  }
};

// Delete a single storage image by its public URL (best-effort)
export const deleteStorageImageByUrl = async (
  url: string,
  bucketName: string = 'closet-images'
): Promise<boolean> => {
  const path = extractStoragePathFromUrl(url, bucketName);
  if (!path) return false;
  const client = await getAuthenticatedClient();
  if (!client) return false;

  try {
    const { error } = await client.storage.from(bucketName).remove([path]);
    return !error;
  } catch {
    return false;
  }
};

// Find all image files in closet-images/items/ that are not referenced by any cloud or local closet item
export const findOrphanedStorageImages = async (
  localItems: ClothingItem[],
  bucketName: string = 'closet-images'
): Promise<{ orphanedPaths: string[]; totalFiles: number; error?: string }> => {
  const client = await getAuthenticatedClient();
  if (!client) {
    return {
      orphanedPaths: [],
      totalFiles: 0,
      error: 'Authentication required. Sign in with your Supabase account to audit storage.',
    };
  }

  try {
    // Combine cloud items + local items so we never flag a photo still used on any device
    const { data: cloudRows, error: tableError } = await client
      .from('closet_items')
      .select('image_url');
    if (tableError) {
      return { orphanedPaths: [], totalFiles: 0, error: tableError.message };
    }

    const referencedPaths = new Set<string>();
    const addRef = (url?: string | null) => {
      if (!url) return;
      const path = extractStoragePathFromUrl(url, bucketName);
      if (path) referencedPaths.add(path);
    };

    for (const row of cloudRows || []) addRef(row.image_url);
    for (const item of localItems) addRef(item.imageUrl);

    // Paginate through all files in items/
    const allPaths: string[] = [];
    const pageSize = 100;
    let offset = 0;

    while (true) {
      const { data: files, error: listError } = await client.storage
        .from(bucketName)
        .list('items', { limit: pageSize, offset });

      if (listError) {
        return { orphanedPaths: [], totalFiles: allPaths.length, error: listError.message };
      }
      if (!files || files.length === 0) break;

      for (const file of files) {
        if (!file.name || file.name === '.emptyFolderPlaceholder' || file.id === null) continue;
        allPaths.push(`items/${file.name}`);
      }

      if (files.length < pageSize) break;
      offset += pageSize;
    }

    const orphanedPaths = allPaths.filter((p) => !referencedPaths.has(p));
    return { orphanedPaths, totalFiles: allPaths.length };
  } catch (err) {
    return {
      orphanedPaths: [],
      totalFiles: 0,
      error: err instanceof Error ? err.message : String(err),
    };
  }
};

// Permanently delete a list of storage object paths in batches
export const deleteStorageImages = async (
  paths: string[],
  bucketName: string = 'closet-images'
): Promise<{ deletedCount: number; error?: string }> => {
  if (paths.length === 0) return { deletedCount: 0 };
  const client = await getAuthenticatedClient();
  if (!client) {
    return { deletedCount: 0, error: 'Authentication required to delete storage files.' };
  }

  let deletedCount = 0;
  const batchSize = 50;

  try {
    for (let i = 0; i < paths.length; i += batchSize) {
      const batch = paths.slice(i, i + batchSize);
      const { error } = await client.storage.from(bucketName).remove(batch);
      if (error) {
        return { deletedCount, error: error.message };
      }
      deletedCount += batch.length;
    }
    return { deletedCount };
  } catch (err) {
    return {
      deletedCount,
      error: err instanceof Error ? err.message : String(err),
    };
  }
};

// Sync item metadata to Supabase closet_items table if available
export const syncClothingItemToSupabase = async (item: ClothingItem): Promise<boolean> => {
  const client = await getAuthenticatedClient();
  if (!client) return false;

  try {
    // Never write a raw data: URL longer than 10 KB to Postgres (keep large data URLs in local IndexedDB only)
    const rawImageUrl = item.imageUrl || '';
    const isOversizedDataUrl =
      rawImageUrl.startsWith('data:') && rawImageUrl.length > MAX_INLINE_DATA_URL_BYTES;

    const baseRow: Record<string, unknown> = {
      id: item.id,
      catalog_number: item.catalogNumber,
      name: item.name,
      category: item.category,
      subcategory: item.subcategory || null,
      designer: item.designer || null,
      color: item.color,
      fabric: item.fabric || null,
      seasons: item.seasons,
      notes: item.notes || null,
      created_at: item.createdAt,
      updated_at: item.updatedAt,
    };

    if (!isOversizedDataUrl) {
      baseRow.image_url = rawImageUrl;
    }

    const rowWithYear = {
      ...baseRow,
      year_acquired: item.yearAcquired ?? null,
    };

    const fullRow = {
      ...rowWithYear,
      month_acquired: item.monthAcquired ?? null,
    };

    const { error } = await client.from('closet_items').upsert(fullRow, { onConflict: 'id' });
    if (error) {
      const msg = error.message?.toLowerCase() || '';
      // Fallback if Supabase table hasn't had month_acquired or year_acquired migrated yet
      if (msg.includes('month_acquired')) {
        const { error: yearOnlyError } = await client
          .from('closet_items')
          .upsert(rowWithYear, { onConflict: 'id' });
        if (!yearOnlyError) return true;
        if (yearOnlyError.message?.toLowerCase().includes('year_acquired')) {
          const { error: baseError } = await client
            .from('closet_items')
            .upsert(baseRow, { onConflict: 'id' });
          return !baseError;
        }
        return false;
      }
      if (msg.includes('year_acquired')) {
        const { error: fallbackError } = await client
          .from('closet_items')
          .upsert(baseRow, { onConflict: 'id' });
        return !fallbackError;
      }
      // If table does not exist or RLS blocks it, log silently
      return false;
    }
    return true;
  } catch {
    return false;
  }
};

// Delete item from Supabase table if available
export const deleteClothingItemFromSupabase = async (id: string): Promise<boolean> => {
  const client = await getAuthenticatedClient();
  if (!client) return false;

  try {
    const { error } = await client.from('closet_items').delete().eq('id', id);
    return !error;
  } catch {
    return false;
  }
};

// Fetch all clothing items from Supabase closet_items table
export const fetchSupabaseItems = async (): Promise<ClothingItem[]> => {
  const client = await getAuthenticatedClient();
  if (!client) return [];

  try {
    const { data, error } = await client.from('closet_items').select('*');
    if (error || !data) return [];

    return data.map((row) => ({
      id: row.id,
      catalogNumber: row.catalog_number,
      name: row.name,
      category: row.category,
      subcategory: row.subcategory || undefined,
      designer: row.designer || undefined,
      color: row.color,
      fabric: row.fabric || undefined,
      yearAcquired: row.year_acquired != null && !Number.isNaN(Number(row.year_acquired))
        ? Number(row.year_acquired)
        : undefined,
      monthAcquired: row.month_acquired != null && !Number.isNaN(Number(row.month_acquired))
        ? Number(row.month_acquired)
        : undefined,
      seasons: row.seasons || [],
      notes: row.notes || undefined,
      imageUrl: row.image_url || '',
      createdAt: Number(row.created_at) || Date.now(),
      updatedAt: Number(row.updated_at) || Date.now(),
    }));
  } catch {
    return [];
  }
};

// Sync outfit metadata to Supabase closet_outfits table
export const syncOutfitToSupabase = async (outfit: Outfit): Promise<boolean> => {
  const client = await getAuthenticatedClient();
  if (!client) return false;

  try {
    const row = {
      id: outfit.id,
      title: outfit.title,
      occasion: outfit.occasion || null,
      notes: outfit.notes || null,
      slots: outfit.slots || {},
      created_at: outfit.createdAt,
      updated_at: outfit.updatedAt,
    };

    const { error } = await client.from('closet_outfits').upsert(row, { onConflict: 'id' });
    return !error;
  } catch {
    return false;
  }
};

// Delete outfit from Supabase closet_outfits table
export const deleteOutfitFromSupabase = async (id: string): Promise<boolean> => {
  const client = await getAuthenticatedClient();
  if (!client) return false;

  try {
    const { error } = await client.from('closet_outfits').delete().eq('id', id);
    return !error;
  } catch {
    return false;
  }
};

// Fetch all outfits from Supabase closet_outfits table
// Returns null when unauthenticated/offline/error so callers can distinguish
// "cloud is empty" from "could not reach cloud".
export const fetchSupabaseOutfits = async (): Promise<Outfit[] | null> => {
  const client = await getAuthenticatedClient();
  if (!client) return null;

  try {
    const { data, error } = await client.from('closet_outfits').select('*');
    if (error || !data) return null;

    return data.map((row) => ({
      id: row.id,
      title: row.title,
      occasion: row.occasion || undefined,
      notes: row.notes || undefined,
      slots: row.slots || {},
      createdAt: Number(row.created_at) || Date.now(),
      updatedAt: Number(row.updated_at) || Date.now(),
    }));
  } catch {
    return null;
  }
};

// Sync collection / pack metadata to Supabase closet_collections table
export const syncCollectionToSupabase = async (collection: Collection): Promise<boolean> => {
  const client = await getAuthenticatedClient();
  if (!client) return false;

  try {
    const row = {
      id: collection.id,
      title: collection.title,
      subtitle: collection.subtitle || null,
      description: collection.description || null,
      item_ids: collection.itemIds || [],
      created_at: collection.createdAt,
      updated_at: collection.updatedAt,
    };

    const { error } = await client.from('closet_collections').upsert(row, { onConflict: 'id' });
    return !error;
  } catch {
    return false;
  }
};

// Delete collection / pack from Supabase closet_collections table
export const deleteCollectionFromSupabase = async (id: string): Promise<boolean> => {
  const client = await getAuthenticatedClient();
  if (!client) return false;

  try {
    const { error } = await client.from('closet_collections').delete().eq('id', id);
    return !error;
  } catch {
    return false;
  }
};

// Fetch all collections / packs from Supabase closet_collections table
export const fetchSupabaseCollections = async (): Promise<Collection[]> => {
  const client = await getAuthenticatedClient();
  if (!client) return [];

  try {
    const { data, error } = await client.from('closet_collections').select('*');
    if (error || !data) return [];

    return data.map((row) => ({
      id: row.id,
      title: row.title,
      subtitle: row.subtitle || undefined,
      description: row.description || undefined,
      itemIds: row.item_ids || [],
      createdAt: Number(row.created_at) || Date.now(),
      updatedAt: Number(row.updated_at) || Date.now(),
    }));
  } catch {
    return [];
  }
};
