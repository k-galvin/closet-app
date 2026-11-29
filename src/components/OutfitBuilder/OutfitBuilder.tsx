import React, { useState, useMemo, useEffect, useRef } from 'react';
import { ClothingItem, Outfit, OutfitSlotAssignment, CanvasItemPosition } from '../../types';
import { resolveItemPosition, getOutfitDisplayTitle } from '../../lib/outfitLayout';
import {
  Sparkles,
  Save,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
  Check,
  Trash2,
  ZoomIn,
  ZoomOut,
  Layers as LayersIcon,
  X,
  Move,
  SlidersHorizontal,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import './OutfitBuilder.scss';

interface OutfitBuilderProps {
  items: ClothingItem[];
  initialSlotItem?: ClothingItem | null;
  initialEditingOutfit?: Outfit | null;
  onClearEditingOutfit?: () => void;
  onSaveOutfit: (outfit: Outfit, navigateToOutfits?: boolean) => void;
}

export const OutfitBuilder: React.FC<OutfitBuilderProps> = ({
  items,
  initialSlotItem,
  initialEditingOutfit,
  onClearEditingOutfit,
  onSaveOutfit,
}) => {
  // Categorized items
  const outerwearItems = useMemo(() => items.filter((i) => i.category === 'outerwear'), [items]);
  const topItems = useMemo(() => items.filter((i) => i.category === 'tops'), [items]);
  const bottomItems = useMemo(() => items.filter((i) => i.category === 'bottoms'), [items]);
  const dressItems = useMemo(
    () => items.filter((i) => i.category === 'dresses' || i.category === 'one-piece'),
    [items]
  );
  const shoeItems = useMemo(() => items.filter((i) => i.category === 'shoes'), [items]);
  const accessoryItems = useMemo(() => items.filter((i) => i.category === 'accessories'), [items]);

  // Multi-item selection: array of active item IDs
  const [selectedItemIds, setSelectedItemIds] = useState<string[]>([]);

  // Freeform canvas transformation state for active items (keyed by item.id)
  const [canvasPositions, setCanvasPositions] = useState<Record<string, CanvasItemPosition>>({});
  const [selectedCanvasItemId, setSelectedCanvasItemId] = useState<string | null>(null);

  // Optional details state (title is completely optional)
  const [editingOutfit, setEditingOutfit] = useState<Outfit | null>(null);
  const [outfitTitle, setOutfitTitle] = useState('');
  const [outfitOccasion, setOutfitOccasion] = useState('');
  const [outfitNotes, setOutfitNotes] = useState('');

  const detailsDialogRef = useRef<HTMLDialogElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const dragRef = useRef<{
    isDragging: boolean;
    itemId: string;
    startX: number;
    startY: number;
    initialPosX: number;
    initialPosY: number;
  } | null>(null);

  // Load an existing outfit when navigated from the Outfits page
  useEffect(() => {
    if (!initialEditingOutfit) return;

    if (initialEditingOutfit?.slots?.itemIds && initialEditingOutfit.slots.itemIds.length > 0) {
      setSelectedItemIds(initialEditingOutfit.slots.itemIds);
    } else {
      const fallbackIds = [
        initialEditingOutfit?.slots?.outerwearId,
        initialEditingOutfit?.slots?.topId,
        initialEditingOutfit?.slots?.bottomId,
        initialEditingOutfit?.slots?.dressId,
        initialEditingOutfit?.slots?.shoesId,
        initialEditingOutfit?.slots?.accessoryId,
      ].filter(Boolean) as string[];
      setSelectedItemIds(fallbackIds);
    }

    setCanvasPositions(
      initialEditingOutfit?.slots?.canvasPositions
        ? { ...initialEditingOutfit.slots.canvasPositions }
        : {}
    );
    setSelectedCanvasItemId(null);
    setEditingOutfit(initialEditingOutfit);
    setOutfitTitle(initialEditingOutfit.title || '');
    setOutfitOccasion(initialEditingOutfit.occasion || '');
    setOutfitNotes(initialEditingOutfit.notes || '');
  }, [initialEditingOutfit]);

  // Initialize selections from initialSlotItem or default look
  useEffect(() => {
    if (initialEditingOutfit) return;
    if (initialSlotItem) {
      const companionIds: string[] = [initialSlotItem.id];
      if (initialSlotItem.category === 'tops' && bottomItems[0]) companionIds.push(bottomItems[0].id);
      if (initialSlotItem.category === 'bottoms' && topItems[0]) companionIds.push(topItems[0].id);
      if (shoeItems[0]) companionIds.push(shoeItems[0].id);
      if (accessoryItems[0]) companionIds.push(accessoryItems[0].id);
      setSelectedItemIds(companionIds);
      setCanvasPositions({});
      setSelectedCanvasItemId(null);
      setEditingOutfit(null);
      setOutfitTitle('');
      setOutfitOccasion('');
      setOutfitNotes('');
    } else if (selectedItemIds.length === 0 && items.length > 0) {
      const defaults: string[] = [];
      if (topItems[0]) defaults.push(topItems[0].id);
      if (bottomItems[0]) defaults.push(bottomItems[0].id);
      if (shoeItems[0]) defaults.push(shoeItems[0].id);
      if (accessoryItems[0]) defaults.push(accessoryItems[0].id);
      setSelectedItemIds(defaults);
    }
  }, [initialSlotItem, initialEditingOutfit]);

  // Light-dismiss fallback for browsers without native <dialog closedby="any"> (e.g. Safari)
  useEffect(() => {
    const dialog = detailsDialogRef.current;
    if (!dialog || 'closedBy' in HTMLDialogElement.prototype) return;

    const isOutside = (e: PointerEvent) => {
      const r = dialog.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    let pressedOutside = false;
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) dialog.close();
    };
    dialog.addEventListener('pointerdown', onDown);
    dialog.addEventListener('pointerup', onUp);
    return () => {
      dialog.removeEventListener('pointerdown', onDown);
      dialog.removeEventListener('pointerup', onUp);
    };
  }, []);

  // Resolved list of active items for canvas
  const canvasItems: ClothingItem[] = useMemo(() => {
    return selectedItemIds
      .map((id) => items.find((i) => i.id === id))
      .filter(Boolean) as ClothingItem[];
  }, [selectedItemIds, items]);

  const getItemPosition = (item: ClothingItem): CanvasItemPosition => {
    return resolveItemPosition(item, canvasItems, canvasPositions);
  };

  const updateItemPosition = (itemId: string, updates: Partial<CanvasItemPosition>) => {
    setCanvasPositions((prev) => {
      const item = items.find((i) => i.id === itemId);
      const current =
        prev[itemId] || (item ? getItemPosition(item) : { x: 50, y: 50, scale: 1, zIndex: 10 });
      return {
        ...prev,
        [itemId]: { ...current, ...updates },
      };
    });
  };

  const adjustScale = (itemId: string, delta: number) => {
    const item = items.find((i) => i.id === itemId);
    if (!item) return;
    const pos = getItemPosition(item);
    const newScale = Math.min(2.5, Math.max(0.35, Number((pos.scale + delta).toFixed(2))));
    updateItemPosition(itemId, { scale: newScale });
  };

  const bringToFront = (itemId: string) => {
    const allZ = Object.values(canvasPositions).map((p) => p.zIndex);
    const maxZ = allZ.length ? Math.max(...allZ) : 10;
    updateItemPosition(itemId, { zIndex: maxZ + 1 });
  };

  const handleRemoveItem = (itemId: string) => {
    setSelectedItemIds((prev) => prev.filter((id) => id !== itemId));
    if (selectedCanvasItemId === itemId) {
      setSelectedCanvasItemId(null);
    }
  };

  const handlePointerDown = (item: ClothingItem, e: React.PointerEvent) => {
    e.stopPropagation();
    setSelectedCanvasItemId(item.id);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);

    const pos = getItemPosition(item);
    dragRef.current = {
      isDragging: true,
      itemId: item.id,
      startX: e.clientX,
      startY: e.clientY,
      initialPosX: pos.x,
      initialPosY: pos.y,
    };
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    if (!dragRef.current || !dragRef.current.isDragging || !canvasRef.current) return;

    const rect = canvasRef.current.getBoundingClientRect();
    const deltaXPixels = e.clientX - dragRef.current.startX;
    const deltaYPixels = e.clientY - dragRef.current.startY;

    const deltaXPercent = (deltaXPixels / rect.width) * 100;
    const deltaYPercent = (deltaYPixels / rect.height) * 100;

    const newX = Math.round(dragRef.current.initialPosX + deltaXPercent);
    const newY = Math.round(dragRef.current.initialPosY + deltaYPercent);

    updateItemPosition(dragRef.current.itemId, { x: newX, y: newY });
  };

  const handlePointerUp = () => {
    if (dragRef.current) {
      dragRef.current = null;
    }
  };

  const handleToggleItem = (id: string) => {
    setSelectedItemIds((prev) =>
      prev.includes(id) ? prev.filter((itemId) => itemId !== id) : [...prev, id]
    );
  };

  const handleClearCategory = (categoryKey: string) => {
    setSelectedItemIds((prev) =>
      prev.filter((id) => {
        const item = items.find((i) => i.id === id);
        if (!item) return false;
        if (categoryKey === 'dresses') return item.category !== 'dresses' && item.category !== 'one-piece';
        return item.category !== categoryKey;
      })
    );
  };

  const handleCycleCategory = (categoryList: ClothingItem[], direction: 1 | -1) => {
    if (categoryList.length === 0) return;
    const categoryIds = categoryList.map((i) => i.id);
    const currentSelected = selectedItemIds.filter((id) => categoryIds.includes(id));

    if (currentSelected.length === 0) {
      handleToggleItem(categoryList[0].id);
      return;
    }

    const lastId = currentSelected[currentSelected.length - 1];
    const currentIndex = categoryList.findIndex((i) => i.id === lastId);
    let nextIndex = currentIndex + direction;
    if (nextIndex < 0) nextIndex = categoryList.length - 1;
    if (nextIndex >= categoryList.length) nextIndex = 0;

    const nextItem = categoryList[nextIndex];
    setSelectedItemIds((prev) => [...prev.filter((id) => !categoryIds.includes(id)), nextItem.id]);
  };

  const handleRandomize = () => {
    const randomized: string[] = [];
    const useDress = dressItems.length > 0 && Math.random() > 0.6;

    if (useDress) {
      randomized.push(dressItems[Math.floor(Math.random() * dressItems.length)].id);
      if (topItems.length && Math.random() > 0.5) {
        randomized.push(topItems[Math.floor(Math.random() * topItems.length)].id);
      }
    } else {
      if (bottomItems.length) {
        randomized.push(bottomItems[Math.floor(Math.random() * bottomItems.length)].id);
      }
      if (topItems.length) {
        const firstTop = topItems[Math.floor(Math.random() * topItems.length)];
        randomized.push(firstTop.id);
        if (topItems.length > 1 && Math.random() > 0.5) {
          const secondTop = topItems.find((t) => t.id !== firstTop.id);
          if (secondTop) randomized.push(secondTop.id);
        }
      }
    }

    if (outerwearItems.length && Math.random() > 0.5) {
      randomized.push(outerwearItems[Math.floor(Math.random() * outerwearItems.length)].id);
    }

    if (shoeItems.length) {
      randomized.push(shoeItems[Math.floor(Math.random() * shoeItems.length)].id);
    }

    if (accessoryItems.length) {
      const firstAcc = accessoryItems[Math.floor(Math.random() * accessoryItems.length)];
      randomized.push(firstAcc.id);
      if (accessoryItems.length > 1 && Math.random() > 0.4) {
        const secondAcc = accessoryItems.find((a) => a.id !== firstAcc.id);
        if (secondAcc) randomized.push(secondAcc.id);
      }
    }

    setSelectedItemIds(randomized);
    setCanvasPositions({});
    setSelectedCanvasItemId(null);
  };

  const handleResetPositions = () => {
    setCanvasPositions({});
    setSelectedCanvasItemId(null);
  };

  const handleClearAll = () => {
    setSelectedItemIds([]);
    setCanvasPositions({});
    setSelectedCanvasItemId(null);
  };

  const handleSaveLook = (saveAsNew: boolean = false) => {
    if (canvasItems.length === 0) return;

    const oOuter = selectedItemIds.find((id) => items.find((i) => i.id === id)?.category === 'outerwear');
    const oTop = selectedItemIds.find((id) => items.find((i) => i.id === id)?.category === 'tops');
    const oBottom = selectedItemIds.find((id) => items.find((i) => i.id === id)?.category === 'bottoms');
    const oDress = selectedItemIds.find((id) => {
      const c = items.find((i) => i.id === id)?.category;
      return c === 'dresses' || c === 'one-piece';
    });
    const oShoe = selectedItemIds.find((id) => items.find((i) => i.id === id)?.category === 'shoes');
    const oAcc = selectedItemIds.find((id) => items.find((i) => i.id === id)?.category === 'accessories');

    const activePositions: Record<string, CanvasItemPosition> = {};
    for (const item of canvasItems) {
      activePositions[item.id] = getItemPosition(item);
    }

    const isUpdatingExisting = Boolean(editingOutfit && !saveAsNew);
    const existingScheduledDays =
      isUpdatingExisting && editingOutfit?.slots?.scheduledDays
        ? editingOutfit.slots.scheduledDays
        : undefined;

    const slots: OutfitSlotAssignment = {
      itemIds: selectedItemIds,
      outerwearId: oOuter,
      topId: oTop,
      bottomId: oBottom,
      dressId: oDress,
      shoesId: oShoe,
      accessoryId: oAcc,
      canvasPositions: activePositions,
      scheduledDays: existingScheduledDays,
    };

    const now = Date.now();
    const savedOutfit: Outfit = {
      id: isUpdatingExisting && editingOutfit ? editingOutfit.id : `outfit-${now}`,
      title: outfitTitle.trim(),
      occasion: outfitOccasion.trim() || undefined,
      notes: outfitNotes.trim() || undefined,
      slots,
      createdAt: isUpdatingExisting && editingOutfit ? editingOutfit.createdAt : now,
      updatedAt: now,
    };

    detailsDialogRef.current?.close();
    onSaveOutfit(savedOutfit, true);
    setEditingOutfit(null);
    setOutfitTitle('');
    setOutfitOccasion('');
    setOutfitNotes('');

    try {
      confetti({
        particleCount: 25,
        spread: 40,
        origin: { y: 0.8 },
        colors: ['#0047ab', '#1a1a1a', '#cfc2b0'],
      });
    } catch {
      // ignore
    }
  };

  const handleExitEditMode = () => {
    setEditingOutfit(null);
    setOutfitTitle('');
    setOutfitOccasion('');
    setOutfitNotes('');
    onClearEditingOutfit?.();
  };

  const handleOpenDetailsDialog = () => {
    detailsDialogRef.current?.showModal();
  };

  const activeSelectedItem = selectedCanvasItemId
    ? items.find((i) => i.id === selectedCanvasItemId)
    : null;

  const hasOptionalDetails = Boolean(outfitTitle.trim() || outfitOccasion.trim() || outfitNotes.trim());

  return (
    <div className="outfit-builder-container">
      {/* Header */}
      <section className="builder-header">
        <div className="header-meta">
          <span className="archival-overline text-accent">CURATORIAL ENGINE // COMPOSITE SYSTEM</span>
          <div className="title-row">
            <h1 className="view-title">Mix & Match</h1>
          </div>
        </div>

        <div className="builder-actions-top">
          <button
            type="button"
            className="archival-btn-secondary icon-btn font-mono"
            onClick={handleRandomize}
            title="Serendipity Shuffle"
          >
            <Sparkles size={13} /> SHUFFLE
          </button>
          <button
            type="button"
            className="archival-btn-secondary icon-btn font-mono"
            onClick={handleResetPositions}
            title="Reset positions"
          >
            <RotateCcw size={13} /> RE-ALIGN
          </button>
          <button
            type="button"
            className="archival-btn-secondary icon-btn font-mono"
            onClick={handleClearAll}
            title="Clear all items"
          >
            <X size={13} /> CLEAR
          </button>
          <button
            type="button"
            className={`archival-btn-secondary icon-btn font-mono ${hasOptionalDetails ? 'has-details' : ''}`}
            onClick={handleOpenDetailsDialog}
            disabled={canvasItems.length === 0}
            title="Optional title, occasion, or styling notes"
          >
            <SlidersHorizontal size={13} /> DETAILS
          </button>
          <button
            type="button"
            className="archival-btn-primary save-btn"
            onClick={() => handleSaveLook(false)}
            disabled={canvasItems.length === 0}
          >
            <Save size={13} /> {editingOutfit ? `UPDATE LOOK (${canvasItems.length})` : `SAVE LOOK (${canvasItems.length})`}
          </button>
        </div>
      </section>

      <div className="builder-layout-split">
        {/* LEFT: Draggable & Resizable Composite Exhibition Stage */}
        <section className="composite-stage">
          <div className="stage-plate">
            <div className="stage-top-meta">
              <span className="stage-tag font-mono">
                DRAGGABLE COMPOSITE CANVAS // {canvasItems.length} ACTIVE PIECES
              </span>
              <span className="stage-hint font-mono">MULTI-SELECT ACTIVE • TAP TO RESIZE</span>
            </div>

            {editingOutfit && (
              <div className="editing-banner font-mono">
                <span className="editing-badge">
                  EDITING: <strong>{getOutfitDisplayTitle(editingOutfit)}</strong>
                </span>
                <div className="editing-banner-actions">
                  <button
                    type="button"
                    className="exit-edit-btn font-mono"
                    onClick={() => handleSaveLook(true)}
                    disabled={canvasItems.length === 0}
                    title="Save as a separate new outfit"
                  >
                    SAVE AS NEW
                  </button>
                  <button
                    type="button"
                    className="exit-edit-btn font-mono"
                    onClick={handleExitEditMode}
                    title="Stop editing this saved look and start a new one"
                  >
                    DETACH
                  </button>
                </div>
              </div>
            )}

            {/* Freeform Canvas Plate */}
            <div
              ref={canvasRef}
              className="freeform-canvas"
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onClick={() => setSelectedCanvasItemId(null)}
            >
              <div className="canvas-grid-pattern" />

              {canvasItems.length === 0 ? (
                <div className="canvas-vacant-prompt font-mono">
                  <span>[ VACANT CANVAS ]</span>
                  <p>Tap garments in the side panels to layer tops, mix bottoms, and style accessories</p>
                </div>
              ) : (
                canvasItems.map((item) => {
                  const pos = getItemPosition(item);
                  const isSelected = selectedCanvasItemId === item.id;

                  return (
                    <div
                      key={item.id}
                      className={`canvas-garment-node ${isSelected ? 'is-selected' : ''}`}
                      style={{
                        left: `${pos.x}%`,
                        top: `${pos.y}%`,
                        transform: `translate(-50%, -50%) scale(${pos.scale})`,
                        zIndex: pos.zIndex,
                      }}
                      onPointerDown={(e) => handlePointerDown(item, e)}
                      onClick={(e) => {
                        e.stopPropagation();
                        setSelectedCanvasItemId(item.id);
                      }}
                    >
                      <img
                        src={item.imageUrl}
                        alt={item.name}
                        className="canvas-garment-img"
                        draggable={false}
                      />

                      {isSelected && (
                        <div className="node-bounding-box">
                          <div className="bounding-handle top-left" />
                          <div className="bounding-handle top-right" />
                          <div className="bounding-handle bottom-left" />
                          <div className="bounding-handle bottom-right" />
                          <div className="node-drag-indicator font-mono">
                            <Move size={9} />
                            <span>{item.category}</span>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}

              {/* Floating Scale & Layer Toolbar for Active Selected Garment */}
              {activeSelectedItem && (
                <div className="canvas-floating-toolbar" onClick={(e) => e.stopPropagation()}>
                  <span className="toolbar-item-name font-mono">{activeSelectedItem.name}</span>

                  <div className="toolbar-btn-group font-mono">
                    <button
                      type="button"
                      className="tool-btn"
                      onClick={() => adjustScale(activeSelectedItem.id, -0.1)}
                      title="Scale Down"
                    >
                      <ZoomOut size={12} />
                    </button>

                    <span className="scale-indicator font-mono">
                      {Math.round(getItemPosition(activeSelectedItem).scale * 100)}%
                    </span>

                    <button
                      type="button"
                      className="tool-btn"
                      onClick={() => adjustScale(activeSelectedItem.id, 0.1)}
                      title="Scale Up"
                    >
                      <ZoomIn size={12} />
                    </button>

                    <button
                      type="button"
                      className="tool-btn"
                      onClick={() => bringToFront(activeSelectedItem.id)}
                      title="Bring to Front"
                    >
                      <LayersIcon size={12} />
                    </button>

                    <button
                      type="button"
                      className="tool-btn danger"
                      onClick={() => handleRemoveItem(activeSelectedItem.id)}
                      title="Remove piece from look"
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Garment Manifest List */}
            <div className="composite-manifest font-mono">
              {canvasItems.map((item) => (
                <div key={item.id} className="manifest-row">
                  <span className="manifest-cat">{item.category.toUpperCase().slice(0, 5)}:</span>
                  <span className="manifest-item">{item.name}</span>
                </div>
              ))}
              {canvasItems.length === 0 && (
                <div className="manifest-empty font-mono">NO ACTIVE PIECES IN LOOK</div>
              )}
            </div>
          </div>
        </section>

        {/* RIGHT: Slot Control Carousels with MULTI-SELECT SUPPORT */}
        <section className="slot-strips-controls">
          <SlotCarouselStrip
            title="01 // SHIRTS, KNITS & LAYERS"
            items={topItems}
            selectedIds={selectedItemIds}
            onToggle={handleToggleItem}
            onClear={() => handleClearCategory('tops')}
            onCycle={(dir) => handleCycleCategory(topItems, dir)}
          />

          <SlotCarouselStrip
            title="02 // DRESSES & ONE-PIECE"
            items={dressItems}
            selectedIds={selectedItemIds}
            onToggle={handleToggleItem}
            onClear={() => handleClearCategory('dresses')}
            onCycle={(dir) => handleCycleCategory(dressItems, dir)}
          />

          <SlotCarouselStrip
            title="03 // OUTERWEAR & JACKETS"
            items={outerwearItems}
            selectedIds={selectedItemIds}
            onToggle={handleToggleItem}
            onClear={() => handleClearCategory('outerwear')}
            onCycle={(dir) => handleCycleCategory(outerwearItems, dir)}
          />

          <SlotCarouselStrip
            title="04 // TROUSERS & SKIRTS"
            items={bottomItems}
            selectedIds={selectedItemIds}
            onToggle={handleToggleItem}
            onClear={() => handleClearCategory('bottoms')}
            onCycle={(dir) => handleCycleCategory(bottomItems, dir)}
          />

          <SlotCarouselStrip
            title="05 // BAGS & ACCESSORIES"
            items={accessoryItems}
            selectedIds={selectedItemIds}
            onToggle={handleToggleItem}
            onClear={() => handleClearCategory('accessories')}
            onCycle={(dir) => handleCycleCategory(accessoryItems, dir)}
          />

          <SlotCarouselStrip
            title="06 // FOOTWEAR"
            items={shoeItems}
            selectedIds={selectedItemIds}
            onToggle={handleToggleItem}
            onClear={() => handleClearCategory('shoes')}
            onCycle={(dir) => handleCycleCategory(shoeItems, dir)}
          />
        </section>
      </div>

      {/* Optional Outfit Details Native Modal Dialog */}
      <dialog
        ref={detailsDialogRef}
        className="archival-native-dialog"
        aria-labelledby="outfit-details-title"
        {...({ closedby: 'any' } as Record<string, string>)}
      >
        <div className="native-dialog-body">
          <button
            type="button"
            className="close-modal-btn"
            onClick={() => detailsDialogRef.current?.close()}
            aria-label="Close outfit details"
          >
            <X size={20} />
          </button>

          <span className="archival-overline text-accent">OPTIONAL METADATA</span>
          <h1 id="outfit-details-title" className="modal-title">
            Look Details
          </h1>
          <p className="modal-subtitle">
            All fields are optional — leave blank to save by visual preview alone.
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSaveLook(false);
            }}
            className="outfit-save-form"
          >
            <div className="form-group">
              <label htmlFor="outfit-title-input" className="field-label font-mono">
                LOOK TITLE (OPTIONAL)
              </label>
              <input
                id="outfit-title-input"
                type="text"
                className="field-input"
                placeholder="Leave blank or add a title..."
                value={outfitTitle}
                onChange={(e) => setOutfitTitle(e.target.value)}
                autoFocus
              />
            </div>

            <div className="form-group">
              <label htmlFor="outfit-occasion-input" className="field-label font-mono">
                OCCASION / MOOD (OPTIONAL)
              </label>
              <input
                id="outfit-occasion-input"
                type="text"
                className="field-input"
                placeholder="e.g. Office, Rainy Day, Travel"
                value={outfitOccasion}
                onChange={(e) => setOutfitOccasion(e.target.value)}
              />
            </div>

            <div className="form-group">
              <label htmlFor="outfit-notes-input" className="field-label font-mono">
                STYLING NOTES (OPTIONAL)
              </label>
              <textarea
                id="outfit-notes-input"
                className="field-textarea"
                placeholder="e.g. Cardigan unbuttoned over tank, silver accessories..."
                value={outfitNotes}
                onChange={(e) => setOutfitNotes(e.target.value)}
                rows={2}
              />
            </div>

            <div className="form-actions-row">
              <button
                type="button"
                className="archival-btn-secondary"
                onClick={() => detailsDialogRef.current?.close()}
              >
                DONE
              </button>
              {editingOutfit && (
                <button
                  type="button"
                  className="archival-btn-secondary"
                  onClick={() => handleSaveLook(true)}
                  disabled={canvasItems.length === 0}
                >
                  SAVE AS NEW
                </button>
              )}
              <button
                type="submit"
                className="archival-btn-primary"
                disabled={canvasItems.length === 0}
              >
                <Check size={12} /> {editingOutfit ? 'UPDATE LOOK' : 'SAVE LOOK'}
              </button>
            </div>
          </form>
        </div>
      </dialog>
    </div>
  );
};

// Subcomponent: Individual Slot Strip with MULTI-SELECT support
interface SlotCarouselStripProps {
  title: string;
  items: ClothingItem[];
  selectedIds: string[];
  onToggle: (id: string) => void;
  onClear: () => void;
  onCycle: (dir: 1 | -1) => void;
}

const SlotCarouselStrip: React.FC<SlotCarouselStripProps> = ({
  title,
  items,
  selectedIds,
  onToggle,
  onClear,
  onCycle,
}) => {
  const activeCount = items.filter((i) => selectedIds.includes(i.id)).length;

  return (
    <div className="slot-carousel-strip">
      <div className="strip-header">
        <div className="strip-title-group">
          <span className="strip-title font-mono">{title}</span>
          {activeCount > 0 && (
            <span className="strip-active-count font-mono">{activeCount} ACTIVE</span>
          )}
        </div>

        <div className="strip-nav-arrows">
          <button
            type="button"
            className="arrow-btn"
            onClick={() => onCycle(-1)}
            aria-label="Previous garment"
          >
            <ChevronLeft size={14} />
          </button>
          <button
            type="button"
            className="arrow-btn"
            onClick={() => onCycle(1)}
            aria-label="Next garment"
          >
            <ChevronRight size={14} />
          </button>
        </div>
      </div>

      <div className="strip-items-scroll hide-scrollbar">
        <button
          type="button"
          className={`strip-item-chip chip-none font-mono ${activeCount === 0 ? 'selected' : ''}`}
          onClick={onClear}
        >
          NONE
        </button>

        {items.map((item) => {
          const isSelected = selectedIds.includes(item.id);
          return (
            <button
              key={item.id}
              type="button"
              className={`strip-item-chip ${isSelected ? 'selected' : ''}`}
              onClick={() => onToggle(item.id)}
            >
              {isSelected && <span className="chip-check-badge">✓</span>}
              <div className="chip-img-wrap">
                <img src={item.imageUrl} alt={item.name} />
              </div>
              <span className="chip-label">{item.name}</span>
            </button>
          );
        })}

        {items.length === 0 && (
          <div className="strip-empty font-mono">No garments registered yet</div>
        )}
      </div>
    </div>
  );
};
