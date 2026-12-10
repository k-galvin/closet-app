import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ClothingItem, DayOfWeek, Outfit } from '../../types';
import {
  WEEK_DAYS,
  getTodayDayOfWeek,
  resolveItemPosition,
  resolveOutfitItems,
  getOutfitDisplayTitle,
} from '../../lib/outfitLayout';
import { Plus, Trash2, X, CalendarDays, RotateCcw } from 'lucide-react';
import './OutfitsView.scss';

interface OutfitsViewProps {
  items: ClothingItem[];
  outfits: Outfit[];
  onOpenInStudio: (outfit: Outfit) => void;
  onCreateNewOutfit: () => void;
  onSaveOutfit: (outfit: Outfit) => void;
  onDeleteOutfit: (id: string) => void;
  onAssignOutfitToDay: (day: DayOfWeek, outfitId: string | null) => void;
  onClearWeeklySchedule: () => void;
}

export const OutfitsView: React.FC<OutfitsViewProps> = ({
  items,
  outfits,
  onOpenInStudio,
  onCreateNewOutfit,
  onDeleteOutfit,
  onAssignOutfitToDay,
  onClearWeeklySchedule,
}) => {
  const [pickingDay, setPickingDay] = useState<DayOfWeek | null>(null);
  const pickerDialogRef = useRef<HTMLDialogElement>(null);
  const today = useMemo(() => getTodayDayOfWeek(), []);

  // Map each day of week to its assigned outfit
  const scheduleByDay = useMemo(() => {
    const map: Partial<Record<DayOfWeek, Outfit>> = {};
    for (const outfit of outfits) {
      for (const day of outfit.slots?.scheduledDays || []) {
        if (!map[day]) {
          map[day] = outfit;
        }
      }
    }
    return map;
  }, [outfits]);

  const scheduledCount = useMemo(
    () => WEEK_DAYS.filter((d) => Boolean(scheduleByDay[d.key])).length,
    [scheduleByDay]
  );

  // Open / close native picker dialog cleanly
  useEffect(() => {
    const dialog = pickerDialogRef.current;
    if (!dialog) return;
    if (pickingDay && !dialog.open) {
      dialog.showModal();
    } else if (!pickingDay && dialog.open) {
      dialog.close();
    }
  }, [pickingDay]);

  // Light-dismiss fallback for browsers without native <dialog closedby="any"> (e.g. Safari)
  useEffect(() => {
    const dialog = pickerDialogRef.current;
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

  const handleToggleDayOnCard = (outfit: Outfit, day: DayOfWeek) => {
    const isCurrentlyAssigned = (outfit.slots?.scheduledDays || []).includes(day);
    onAssignOutfitToDay(day, isCurrentlyAssigned ? null : outfit.id);
  };

  const activePickingDayMeta = pickingDay
    ? WEEK_DAYS.find((d) => d.key === pickingDay)
    : null;

  return (
    <div className="outfits-page-container">
      {/* Page Header */}
      <section className="outfits-header">
        <div className="header-meta">
          <span className="archival-overline text-accent">LOOKBOOK // WEEKLY ROTATION</span>
          <div className="title-row">
            <h1 className="view-title">Outfits</h1>
            <span className="outfits-count font-mono">
              {String(outfits.length).padStart(2, '0')} SAVED
            </span>
          </div>
        </div>

        <div className="outfits-header-actions">
          <button
            type="button"
            className="archival-btn-primary new-look-btn"
            onClick={onCreateNewOutfit}
          >
            <Plus size={13} /> NEW LOOK
          </button>
        </div>
      </section>

      {/* Weekly Schedule Strip */}
      <section className="weekly-schedule-section" aria-label="Weekly Outfit Schedule">
        <div className="section-bar">
          <div className="section-bar-left">
            <CalendarDays size={13} className="text-accent" />
            <span className="section-overline font-mono">
              WEEKLY SCHEDULE // {scheduledCount} OF 7 ASSIGNED
            </span>
          </div>
          {scheduledCount > 0 && (
            <button
              type="button"
              className="clear-week-btn font-mono"
              onClick={onClearWeeklySchedule}
              title="Clear all assigned days"
            >
              <RotateCcw size={11} /> CLEAR WEEK
            </button>
          )}
        </div>

        <div className="week-grid hide-scrollbar">
          {WEEK_DAYS.map((day) => {
            const assignedOutfit = scheduleByDay[day.key];
            const isToday = day.key === today;
            const assignedItems = assignedOutfit
              ? resolveOutfitItems(assignedOutfit, items)
              : [];

            return (
              <div
                key={day.key}
                className={`day-slot-card ${isToday ? 'is-today' : ''} ${
                  assignedOutfit ? 'has-outfit' : 'is-empty'
                }`}
              >
                <div className="day-slot-header font-mono">
                  <span className="day-label">
                    {isToday && <span className="today-dot" aria-hidden="true" />}
                    {day.short}
                  </span>
                  {assignedOutfit ? (
                    <button
                      type="button"
                      className="day-clear-btn"
                      onClick={() => onAssignOutfitToDay(day.key, null)}
                      aria-label={`Remove outfit from ${day.label}`}
                      title={`Clear ${day.label}`}
                    >
                      <X size={11} />
                    </button>
                  ) : (
                    <span className="day-status-empty">—</span>
                  )}
                </div>

                {assignedOutfit ? (
                  <>
                    <div
                      className="day-preview-plate"
                      onClick={() => onOpenInStudio(assignedOutfit)}
                      role="button"
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onOpenInStudio(assignedOutfit);
                        }
                      }}
                      aria-label={`Open ${day.label} outfit in Studio`}
                    >
                      <div className="canvas-grid-pattern" />
                      {assignedItems.map((item) => {
                        const pos = resolveItemPosition(
                          item,
                          assignedItems,
                          assignedOutfit.slots?.canvasPositions
                        );
                        return (
                          <div
                            key={item.id}
                            className="day-preview-node"
                            style={{
                              left: `${pos.x}%`,
                              top: `${pos.y}%`,
                              transform: `translate(-50%, -50%) scale(${pos.scale})`,
                              zIndex: pos.zIndex,
                            }}
                          >
                            <img
                              src={item.imageUrl}
                              alt={item.name}
                              className="day-preview-img"
                              draggable={false}
                            />
                          </div>
                        );
                      })}
                    </div>

                    <div className="day-slot-footer">
                      {assignedOutfit.title?.trim() ? (
                        <span className="day-outfit-name" title={assignedOutfit.title}>
                          {assignedOutfit.title}
                        </span>
                      ) : (
                        <span className="day-outfit-pieces font-mono">
                          {assignedItems.length} PCS
                        </span>
                      )}
                      <button
                        type="button"
                        className="day-swap-btn font-mono"
                        onClick={() => setPickingDay(day.key)}
                      >
                        SWAP
                      </button>
                    </div>
                  </>
                ) : (
                  <button
                    type="button"
                    className="day-empty-assign-btn font-mono"
                    onClick={() => setPickingDay(day.key)}
                    disabled={outfits.length === 0}
                    aria-label={`Assign outfit to ${day.label}`}
                  >
                    <Plus size={14} />
                    <span>{outfits.length > 0 ? 'ASSIGN' : 'EMPTY'}</span>
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* Saved Lookbook Grid */}
      <section className="lookbook-section" aria-label="Saved Lookbook">
        <div className="section-bar">
          <span className="section-overline font-mono">
            ALL SAVED LOOKS // TAP A DAY TO SCHEDULE
          </span>
        </div>

        {outfits.length > 0 ? (
          <div className="lookbook-grid">
            {outfits.map((outfit, index) => {
              const outfitItems = resolveOutfitItems(outfit, items);
              const trimmedTitle = (outfit.title || '').trim();
              const scheduledDays = outfit.slots?.scheduledDays || [];

              return (
                <article key={outfit.id} className="lookbook-card">
                  <div className="card-top-header">
                    <div className="look-title-group">
                      <span className="archival-overline text-accent">
                        {outfit.occasion || `LOOK ${String(outfits.length - index).padStart(2, '0')}`}
                      </span>
                      {trimmedTitle && <h2 className="look-title">{trimmedTitle}</h2>}
                    </div>
                    <button
                      type="button"
                      className="delete-look-btn font-mono"
                      onClick={(e) => {
                        e.stopPropagation();
                        onDeleteOutfit(outfit.id);
                      }}
                      title="Delete look"
                      aria-label={`Delete ${getOutfitDisplayTitle(outfit, outfits.length - index - 1)}`}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>

                  {/* Miniature Studio Composite Preview */}
                  <div
                    className="look-composite-preview"
                    onClick={() => onOpenInStudio(outfit)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        onOpenInStudio(outfit);
                      }
                    }}
                    aria-label={`Open ${getOutfitDisplayTitle(outfit, outfits.length - index - 1)} in Studio`}
                  >
                    <div className="canvas-grid-pattern" />
                    {outfitItems.length > 0 ? (
                      outfitItems.map((item) => {
                        const pos = resolveItemPosition(
                          item,
                          outfitItems,
                          outfit.slots?.canvasPositions
                        );
                        return (
                          <div
                            key={item.id}
                            className="look-preview-node"
                            style={{
                              left: `${pos.x}%`,
                              top: `${pos.y}%`,
                              transform: `translate(-50%, -50%) scale(${pos.scale})`,
                              zIndex: pos.zIndex,
                            }}
                            title={item.name}
                          >
                            <img
                              src={item.imageUrl}
                              alt={item.name}
                              className="look-preview-img"
                              draggable={false}
                            />
                          </div>
                        );
                      })
                    ) : (
                      <div className="look-empty-thumb font-mono">
                        <span>PIECES ARCHIVED</span>
                      </div>
                    )}
                    {outfitItems.length > 0 && (
                      <span className="look-piece-count font-mono">
                        {outfitItems.length} {outfitItems.length === 1 ? 'PIECE' : 'PIECES'}
                      </span>
                    )}
                  </div>

                  {outfit.notes && <p className="look-notes">{outfit.notes}</p>}

                  {/* Quick Day-of-Week Assignment Pills */}
                  <div className="card-day-pills" role="group" aria-label="Assign to day of week">
                    {WEEK_DAYS.map((day) => {
                      const isAssignedHere = scheduledDays.includes(day.key);
                      return (
                        <button
                          key={day.key}
                          type="button"
                          className={`day-pill font-mono ${isAssignedHere ? 'active' : ''}`}
                          onClick={() => handleToggleDayOnCard(outfit, day.key)}
                          aria-pressed={isAssignedHere}
                          title={
                            isAssignedHere
                              ? `Unassign from ${day.label}`
                              : `Assign to ${day.label}`
                          }
                        >
                          {day.short.slice(0, 1)}
                        </button>
                      );
                    })}
                  </div>

                  <div className="look-card-footer">
                    <span className="look-date font-mono">
                      {new Date(outfit.updatedAt || outfit.createdAt).toLocaleDateString()}
                    </span>
                    <button
                      type="button"
                      className="load-builder-btn font-mono"
                      onClick={() => onOpenInStudio(outfit)}
                    >
                      OPEN IN STUDIO →
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        ) : (
          <div className="empty-lookbook">
            <span className="archival-overline text-accent">VACANT LOOKBOOK</span>
            <h2 className="empty-title">No outfits assembled yet</h2>
            <p className="empty-desc">
              Head to Mix & Match to layer pieces on the canvas, then tap "SAVE LOOK" — no title required.
            </p>
            <button
              type="button"
              className="archival-btn-primary"
              onClick={onCreateNewOutfit}
            >
              OPEN STUDIO CANVAS
            </button>
          </div>
        )}
      </section>

      {/* Native Modal Dialog: Assign an Outfit to a Specific Day */}
      <dialog
        ref={pickerDialogRef}
        className="archival-native-dialog day-picker-dialog"
        aria-labelledby="day-picker-title"
        onClose={() => setPickingDay(null)}
        {...({ closedby: 'any' } as Record<string, string>)}
      >
        <div className="native-dialog-body">
          <button
            type="button"
            className="close-modal-btn"
            onClick={() => setPickingDay(null)}
            aria-label="Close day picker"
          >
            <X size={20} />
          </button>

          <span className="archival-overline text-accent">WEEKLY SCHEDULE</span>
          <h1 id="day-picker-title" className="modal-title">
            {activePickingDayMeta ? `Assign ${activePickingDayMeta.label}` : 'Assign Day'}
          </h1>
          <p className="modal-subtitle">
            Tap any saved look to schedule it for {activePickingDayMeta?.label || 'this day'}.
          </p>

          <div className="picker-outfits-grid">
            {outfits.map((outfit, index) => {
              const outfitItems = resolveOutfitItems(outfit, items);
              const isSelected = Boolean(
                pickingDay && (outfit.slots?.scheduledDays || []).includes(pickingDay)
              );
              const label = (outfit.title || '').trim() || `Look ${String(outfits.length - index).padStart(2, '0')}`;

              return (
                <button
                  key={outfit.id}
                  type="button"
                  className={`picker-outfit-option ${isSelected ? 'selected' : ''}`}
                  onClick={() => {
                    if (!pickingDay) return;
                    onAssignOutfitToDay(pickingDay, outfit.id);
                    setPickingDay(null);
                  }}
                >
                  <div className="picker-preview-plate">
                    <div className="canvas-grid-pattern" />
                    {outfitItems.map((item) => {
                      const pos = resolveItemPosition(
                        item,
                        outfitItems,
                        outfit.slots?.canvasPositions
                      );
                      return (
                        <div
                          key={item.id}
                          className="picker-preview-node"
                          style={{
                            left: `${pos.x}%`,
                            top: `${pos.y}%`,
                            transform: `translate(-50%, -50%) scale(${pos.scale})`,
                            zIndex: pos.zIndex,
                          }}
                        >
                          <img
                            src={item.imageUrl}
                            alt={item.name}
                            className="picker-preview-img"
                            draggable={false}
                          />
                        </div>
                      );
                    })}
                  </div>
                  <span className="picker-outfit-label font-mono">{label}</span>
                </button>
              );
            })}
          </div>

          <div className="picker-footer-actions">
            {pickingDay && scheduleByDay[pickingDay] && (
              <button
                type="button"
                className="archival-btn-secondary"
                onClick={() => {
                  onAssignOutfitToDay(pickingDay, null);
                  setPickingDay(null);
                }}
              >
                CLEAR DAY
              </button>
            )}
            <button
              type="button"
              className="archival-btn-secondary"
              onClick={() => setPickingDay(null)}
            >
              CANCEL
            </button>
          </div>
        </div>
      </dialog>
    </div>
  );
};
