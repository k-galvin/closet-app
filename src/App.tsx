import { useState, useEffect, useCallback, useMemo } from 'react';
import { Session } from '@supabase/supabase-js';
import { ClothingItem, Collection, DayOfWeek, Outfit, ViewTab } from './types';
import {
  getAllItems,
  getAllCollections,
  getAllOutfits,
  getNextCatalogNumber,
  saveItem,
  deleteItem,
  saveCollection,
  deleteCollection,
  toggleItemInCollection,
  saveOutfit,
  deleteOutfit,
  resetToSeedData,
} from './lib/db';
import { getAuthSession, onAuthStateChange, signOutSupabase } from './lib/supabase';
import { Spine } from './components/Layout/Spine';
import { TopNav } from './components/Layout/TopNav';
import { MobileTabBar } from './components/Layout/MobileTabBar';
import { ClosetView } from './components/Closet/ClosetView';
import { ItemDetailModal } from './components/Closet/ItemDetailModal';
import { OutfitBuilder } from './components/OutfitBuilder/OutfitBuilder';
import { OutfitsView } from './components/Outfits/OutfitsView';
import { CollectionsView } from './components/Collections/CollectionsView';
import { AcquireModal } from './components/Acquire/AcquireModal';
import { SettingsModal } from './components/Settings/SettingsModal';
import { AuthGate } from './components/Auth/AuthGate';
import './styles/styles.scss';
import './App.scss';

export function App({ embedded = false }: { embedded?: boolean } = {}) {
  const [session, setSession] = useState<Session | null>(null);
  const [isAuthLoading, setIsAuthLoading] = useState(true);
  const [isLocalOnlyMode, setIsLocalOnlyMode] = useState(false);

  const [activeTab, setActiveTab] = useState<ViewTab>('closet');
  const [items, setItems] = useState<ClothingItem[]>([]);
  const [collections, setCollections] = useState<Collection[]>([]);
  const [outfits, setOutfits] = useState<Outfit[]>([]);
  const [isLoading, setIsLoading] = useState(true);

  // Modals state
  const [selectedItem, setSelectedItem] = useState<ClothingItem | null>(null);
  const [isAcquireOpen, setIsAcquireOpen] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [itemForBuilder, setItemForBuilder] = useState<ClothingItem | null>(null);
  const [outfitToEdit, setOutfitToEdit] = useState<Outfit | null>(null);

  // Load database items on start
  const refreshData = useCallback(async () => {
    try {
      const [dbItems, dbCollections, dbOutfits] = await Promise.all([
        getAllItems(),
        getAllCollections(),
        getAllOutfits(),
      ]);
      setItems(dbItems);
      setCollections(dbCollections);
      setOutfits(dbOutfits);
    } catch (err) {
      console.error('Failed to load data:', err);
    } finally {
      setIsLoading(false);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    getAuthSession().then((initialSession) => {
      if (!mounted) return;
      setSession(initialSession);
      setIsAuthLoading(false);
    });

    const unsubscribe = onAuthStateChange((newSession) => {
      if (!mounted) return;
      setSession(newSession);
      if (newSession) {
        setIsLocalOnlyMode(false);
      }
    });

    return () => {
      mounted = false;
      unsubscribe();
    };
  }, []);

  useEffect(() => {
    if (embedded) {
      refreshData();
      return;
    }
    if (isAuthLoading) return;
    if (session || isLocalOnlyMode) {
      refreshData();
    }
  }, [embedded, isAuthLoading, session, isLocalOnlyMode, refreshData]);

  // Reset scroll to top whenever switching top-level tabs (fixes mobile Safari retaining previous tab's scroll offset)
  useEffect(() => {
    window.scrollTo(0, 0);
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
    const rafId = requestAnimationFrame(() => {
      window.scrollTo(0, 0);
    });
    return () => cancelAnimationFrame(rafId);
  }, [activeTab]);

  const handleSignOut = async () => {
    await signOutSupabase();
    setSession(null);
    setIsLocalOnlyMode(false);
    setIsSettingsOpen(false);
  };

  // Next unique catalog code helper (never collides with existing codes after deletions)
  const nextCatalogNumber = useMemo(() => getNextCatalogNumber(items), [items]);

  // Item handlers
  const handleAcquire = async (newItem: ClothingItem) => {
    await saveItem(newItem);
    await refreshData();
  };

  const handleUpdateItem = async (updatedItem: ClothingItem) => {
    await saveItem(updatedItem);
    setSelectedItem(updatedItem);
    await refreshData();
  };

  const handleDeleteItem = async (id: string) => {
    await deleteItem(id);
    setSelectedItem(null);
    await refreshData();
  };

  // Collection handlers
  const handleCreateCollection = async (title: string, subtitle?: string) => {
    const newCol: Collection = {
      id: `col-${Date.now()}`,
      title,
      subtitle,
      itemIds: [],
      createdAt: Date.now(),
      updatedAt: Date.now(),
    };
    await saveCollection(newCol);
    await refreshData();
  };

  const handleDeleteCollection = async (id: string) => {
    await deleteCollection(id);
    await refreshData();
  };

  const handleToggleCollection = async (collectionId: string, itemId: string) => {
    await toggleItemInCollection(collectionId, itemId);
    await refreshData();
  };

  const handleRemoveItemFromCollection = async (collectionId: string, itemId: string) => {
    const col = collections.find((c) => c.id === collectionId);
    if (!col) return;
    col.itemIds = col.itemIds.filter((id) => id !== itemId);
    col.updatedAt = Date.now();
    await saveCollection(col);
    await refreshData();
  };

  const handleAddItemToCollection = async (collectionId: string, itemId: string) => {
    const col = collections.find((c) => c.id === collectionId);
    if (!col || col.itemIds.includes(itemId)) return;
    col.itemIds.push(itemId);
    col.updatedAt = Date.now();
    await saveCollection(col);
    await refreshData();
  };

  // Outfit handlers
  const handleSaveOutfit = async (newOutfit: Outfit, navigateToOutfits: boolean = true) => {
    await saveOutfit(newOutfit);
    await refreshData();
    setOutfitToEdit(null);
    if (navigateToOutfits) {
      setActiveTab('outfits');
    }
  };

  const handleDeleteOutfit = async (id: string) => {
    if (outfitToEdit?.id === id) {
      setOutfitToEdit(null);
    }
    // Optimistically remove immediately so the UI responds right away
    setOutfits((prev) => prev.filter((o) => o.id !== id));
    await deleteOutfit(id);
    const updatedOutfits = await getAllOutfits();
    setOutfits(updatedOutfits);
  };

  const handleAssignOutfitToDay = async (day: DayOfWeek, outfitId: string | null) => {
    const now = Date.now();
    const toUpdate: Outfit[] = [];

    for (const outfit of outfits) {
      const currentDays = outfit.slots?.scheduledDays || [];
      const hasDay = currentDays.includes(day);

      if (outfitId && outfit.id === outfitId) {
        if (!hasDay) {
          toUpdate.push({
            ...outfit,
            slots: {
              ...outfit.slots,
              scheduledDays: [...currentDays, day],
            },
            updatedAt: now,
          });
        }
      } else if (hasDay) {
        toUpdate.push({
          ...outfit,
          slots: {
            ...outfit.slots,
            scheduledDays: currentDays.filter((d) => d !== day),
          },
          updatedAt: now,
        });
      }
    }

    if (toUpdate.length > 0) {
      await Promise.all(toUpdate.map((o) => saveOutfit(o)));
      await refreshData();
    }
  };

  const handleClearWeeklySchedule = async () => {
    const now = Date.now();
    const scheduled = outfits.filter((o) => (o.slots?.scheduledDays?.length || 0) > 0);
    if (scheduled.length === 0) return;

    await Promise.all(
      scheduled.map((o) =>
        saveOutfit({
          ...o,
          slots: {
            ...o.slots,
            scheduledDays: [],
          },
          updatedAt: now,
        })
      )
    );
    await refreshData();
  };

  const handleOpenOutfitInStudio = (outfit: Outfit) => {
    setItemForBuilder(null);
    setOutfitToEdit(outfit);
    setActiveTab('studio');
  };

  const handleSendToOutfitBuilder = (item: ClothingItem) => {
    setOutfitToEdit(null);
    setItemForBuilder(item);
    setSelectedItem(null);
    setActiveTab('studio');
  };

  // Seed / Export handlers
  const handleResetSeedData = async () => {
    await resetToSeedData();
    await refreshData();
  };

  const handleExportData = () => {
    const backup = { items, collections, outfits, exportedAt: new Date().toISOString() };
    const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `archival-closet-backup-${Date.now()}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  if (!embedded && !isAuthLoading && !session && !isLocalOnlyMode) {
    return (
      <AuthGate
        onSuccess={() => {
          setIsLocalOnlyMode(false);
        }}
        onContinueOffline={() => setIsLocalOnlyMode(true)}
      />
    );
  }

  if (!embedded && (isAuthLoading || isLoading)) {
    return (
      <div className="app-loading-screen">
        <div className="loading-accent-dot" />
        <span className="font-mono loading-text">LOADING WARDROBE...</span>
      </div>
    );
  }

  return (
    <div className={`archival-app-shell ${embedded ? 'is-embedded' : ''}`}>
      {/* Desktop Magazine Spine */}
      {!embedded && <Spine activeTab={activeTab} />}

      {/* Main Content Area */}
      <div className="app-main-canvas">
        {/* Top Header */}
        <TopNav
          activeTab={activeTab}
          onTabChange={setActiveTab}
          onOpenAcquire={() => setIsAcquireOpen(true)}
          onOpenSettings={() => setIsSettingsOpen(true)}
          totalItems={items.length}
        />

        {/* View Switcher */}
        <main className="app-viewport">
          {activeTab === 'closet' && (
            <ClosetView
              items={items}
              collections={collections}
              isLoading={isLoading}
              onSelectItem={(item) => setSelectedItem(item)}
              onOpenAcquire={() => setIsAcquireOpen(true)}
            />
          )}

          {activeTab === 'studio' && (
            <OutfitBuilder
              items={items}
              initialSlotItem={itemForBuilder}
              initialEditingOutfit={outfitToEdit}
              onClearEditingOutfit={() => setOutfitToEdit(null)}
              onSaveOutfit={handleSaveOutfit}
            />
          )}

          {activeTab === 'outfits' && (
            <OutfitsView
              items={items}
              outfits={outfits}
              onOpenInStudio={handleOpenOutfitInStudio}
              onCreateNewOutfit={() => {
                setOutfitToEdit(null);
                setItemForBuilder(null);
                setActiveTab('studio');
              }}
              onSaveOutfit={(updated) => handleSaveOutfit(updated, false)}
              onDeleteOutfit={handleDeleteOutfit}
              onAssignOutfitToDay={handleAssignOutfitToDay}
              onClearWeeklySchedule={handleClearWeeklySchedule}
            />
          )}

          {activeTab === 'collections' && (
            <CollectionsView
              collections={collections}
              items={items}
              onCreateCollection={handleCreateCollection}
              onDeleteCollection={handleDeleteCollection}
              onRemoveItemFromCollection={handleRemoveItemFromCollection}
              onAddItemToCollection={handleAddItemToCollection}
              onSelectItem={(item) => setSelectedItem(item)}
            />
          )}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (iOS) */}
      <MobileTabBar
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onOpenAcquire={() => setIsAcquireOpen(true)}
      />

      {/* Modals */}
      {selectedItem && (
        <ItemDetailModal
          key={selectedItem.id}
          item={selectedItem}
          collections={collections}
          onClose={() => setSelectedItem(null)}
          onDelete={handleDeleteItem}
          onUpdate={handleUpdateItem}
          onToggleCollection={handleToggleCollection}
          onSendToOutfitBuilder={handleSendToOutfitBuilder}
        />
      )}

      {isAcquireOpen && (
        <AcquireModal
          isOpen={isAcquireOpen}
          onClose={() => setIsAcquireOpen(false)}
          onAcquire={handleAcquire}
          nextCatalogNumber={nextCatalogNumber}
        />
      )}

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        items={items}
        userEmail={session?.user?.email}
        onSignOut={handleSignOut}
        onRequestSignIn={() => {
          setIsSettingsOpen(false);
          setIsLocalOnlyMode(false);
        }}
        onRefreshData={refreshData}
        onResetSeedData={handleResetSeedData}
        onExportData={handleExportData}
      />
    </div>
  );
}

export default App;
