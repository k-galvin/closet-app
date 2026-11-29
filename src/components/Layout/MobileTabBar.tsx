import React from 'react';
import { ViewTab } from '../../types';
import { Grid, Layers, CalendarDays, Bookmark, Plus } from 'lucide-react';
import './MobileTabBar.scss';

interface MobileTabBarProps {
  activeTab: ViewTab;
  onTabChange: (tab: ViewTab) => void;
  onOpenAcquire: () => void;
}

export const MobileTabBar: React.FC<MobileTabBarProps> = ({
  activeTab,
  onTabChange,
  onOpenAcquire,
}) => {
  return (
    <nav className="mobile-tab-bar" aria-label="Mobile Navigation">
      <button
        type="button"
        className={`tab-item ${activeTab === 'closet' ? 'active' : ''}`}
        onClick={() => onTabChange('closet')}
        aria-label="Closet Inventory"
        aria-current={activeTab === 'closet' ? 'page' : undefined}
      >
        <Grid size={18} strokeWidth={activeTab === 'closet' ? 2.2 : 1.5} />
        <span className="tab-label">Closet</span>
        {activeTab === 'closet' && <div className="active-dot" />}
      </button>

      <button
        type="button"
        className={`tab-item ${activeTab === 'studio' ? 'active' : ''}`}
        onClick={() => onTabChange('studio')}
        aria-label="Mix and Match Studio"
        aria-current={activeTab === 'studio' ? 'page' : undefined}
      >
        <Layers size={18} strokeWidth={activeTab === 'studio' ? 2.2 : 1.5} />
        <span className="tab-label">Studio</span>
        {activeTab === 'studio' && <div className="active-dot" />}
      </button>

      <button
        type="button"
        className="acquire-center-btn"
        onClick={onOpenAcquire}
        aria-label="Acquire New Clothing Item"
      >
        <div className="btn-inner">
          <Plus size={20} color="#ffffff" strokeWidth={2.5} />
        </div>
      </button>

      <button
        type="button"
        className={`tab-item ${activeTab === 'outfits' ? 'active' : ''}`}
        onClick={() => onTabChange('outfits')}
        aria-label="Outfits and Weekly Schedule"
        aria-current={activeTab === 'outfits' ? 'page' : undefined}
      >
        <CalendarDays size={18} strokeWidth={activeTab === 'outfits' ? 2.2 : 1.5} />
        <span className="tab-label">Outfits</span>
        {activeTab === 'outfits' && <div className="active-dot" />}
      </button>

      <button
        type="button"
        className={`tab-item ${activeTab === 'collections' ? 'active' : ''}`}
        onClick={() => onTabChange('collections')}
        aria-label="Collections and Packing"
        aria-current={activeTab === 'collections' ? 'page' : undefined}
      >
        <Bookmark size={18} strokeWidth={activeTab === 'collections' ? 2.2 : 1.5} />
        <span className="tab-label">Packs</span>
        {activeTab === 'collections' && <div className="active-dot" />}
      </button>
    </nav>
  );
};
