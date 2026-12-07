import React, { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useData } from '../../contexts/DataContext';
import { useAuth } from '../../contexts/AuthContext';
import { productAnnouncementService } from '../../services/api/productAnnouncementService';
import {
  ANNOUNCEMENT_CATEGORIES,
  ProductAnnouncementRecord,
  resolveActionHref,
} from '../../shared/productAnnouncementEmail';

const Notifications: React.FC = () => {
  const navigate = useNavigate();
  const { user } = useAuth();
  const { notifications, markAllNotificationsAsRead, clearAllNotifications } = useData();
  const [filterType, setFilterType] = useState<string>('All');

  const [productUpdates, setProductUpdates] = useState<ProductAnnouncementRecord[]>([]);
  const [isLoadingUpdates, setIsLoadingUpdates] = useState<boolean>(false);
  const [selectedUpdate, setSelectedUpdate] = useState<ProductAnnouncementRecord | null>(null);

  useEffect(() => {
    let active = true;
    setIsLoadingUpdates(true);
    productAnnouncementService
      .getPublishedInAppAnnouncements(user?.id)
      .then((items) => {
        if (active) setProductUpdates(items);
      })
      .catch((err) => {
        console.warn('[Notifications] Failed to load product updates:', err?.message);
      })
      .finally(() => {
        if (active) setIsLoadingUpdates(false);
      });
    return () => {
      active = false;
    };
  }, [user?.id]);

  const unreadUpdatesCount = productUpdates.filter((u) => !u.is_read).length;

  const handleOpenProductUpdate = async (item: ProductAnnouncementRecord) => {
    setSelectedUpdate(item);
    if (!item.is_read && user?.id) {
      setProductUpdates((prev) =>
        prev.map((p) => (p.id === item.id ? { ...p, is_read: true } : p))
      );
      try {
        await productAnnouncementService.markAnnouncementAsRead(item.id, user.id);
      } catch (err) {
        console.warn('[Notifications] Failed to mark announcement read:', err);
      }
    }
  };

  const handleMarkAllUpdatesRead = async () => {
    if (!user?.id) return;
    const unreadIds = productUpdates.filter((u) => !u.is_read).map((u) => u.id);
    if (unreadIds.length === 0) return;
    setProductUpdates((prev) => prev.map((p) => ({ ...p, is_read: true })));
    try {
      await productAnnouncementService.markAllAnnouncementsAsRead(unreadIds, user.id);
    } catch (err) {
      console.warn('[Notifications] Failed to mark all updates read:', err);
    }
  };

  const handleActionClick = (actionUrl: string) => {
    if (actionUrl.startsWith('/')) {
      navigate(actionUrl);
    } else {
      const origin = typeof window !== 'undefined' ? window.location.origin : 'https://relearn.ai';
      const href = resolveActionHref(actionUrl, origin);
      if (href) window.open(href, '_blank', 'noopener,noreferrer');
    }
  };

  const filteredNotifications = notifications.filter((n) => {
    if (filterType === 'All') return true;
    if (filterType === 'Reminders') return n.type === 'reminder';
    if (filterType === 'Progress Updates') return n.type === 'goal';
    if (filterType === 'System') return n.type === 'system' || n.type === 'plan';
    return true;
  });

  const getIconForType = (type: string) => {
    switch (type) {
      case 'plan':
        return 'auto_awesome';
      case 'goal':
        return 'trophy';
      case 'reminder':
        return 'notifications';
      case 'system':
        return 'system_update';
      default:
        return 'info';
    }
  };

  const getColorForType = (type: string) => {
    switch (type) {
      case 'plan':
        return 'text-primary bg-primary/20 border-primary';
      case 'goal':
        return 'text-secondary bg-secondary/20 border-secondary';
      case 'reminder':
        return 'text-amber-500 bg-amber-500/20 border-amber-500';
      case 'system':
        return 'text-gray-500 bg-gray-200 dark:bg-gray-700 border-gray-400';
      default:
        return 'text-gray-500 bg-gray-200 border-gray-400';
    }
  };

  const formatTimeAgo = (isoString: string) => {
    const date = new Date(isoString);
    const now = new Date();
    const diffInSeconds = Math.floor((now.getTime() - date.getTime()) / 1000);

    if (diffInSeconds < 60) return 'Just now';
    if (diffInSeconds < 3600) return `${Math.floor(diffInSeconds / 60)}m ago`;
    if (diffInSeconds < 86400) return `${Math.floor(diffInSeconds / 3600)}h ago`;
    if (diffInSeconds < 604800) return `${Math.floor(diffInSeconds / 86400)}d ago`;
    return date.toLocaleDateString();
  };

  return (
    <div className="pb-20 min-h-screen bg-background-light dark:bg-background-dark">
      <div className="sticky top-0 z-10 bg-background-light/95 dark:bg-background-dark/95 backdrop-blur-sm p-4 flex items-center border-b border-border-light dark:border-border-dark">
        <button
          onClick={() => navigate(-1)}
          className="p-2 rounded-full hover:bg-black/5 dark:hover:bg-white/5 transition-colors text-text-primary-light dark:text-text-primary-dark shrink-0"
          aria-label="Go back"
        >
          <span className="material-symbols-outlined">arrow_back</span>
        </button>
        <h1 className="flex-1 text-center text-lg font-bold text-text-primary-light dark:text-text-primary-dark pr-10">
          Notifications &amp; Updates
        </h1>
      </div>

      {/* Actions & Filters */}
      <div className="p-4 space-y-4 max-w-3xl mx-auto">
        {filterType === 'Product Updates' ? (
          <div className="flex gap-3">
            <button
              onClick={handleMarkAllUpdatesRead}
              disabled={unreadUpdatesCount === 0}
              className="flex-1 py-2.5 bg-primary/10 text-primary font-bold text-sm rounded-xl hover:bg-primary/20 transition-all active:scale-[0.98] disabled:opacity-50"
            >
              Mark All Updates Read
            </button>
            <button
              onClick={() => navigate('/settings/notifications')}
              className="px-4 py-2.5 bg-surface-light dark:bg-surface-dark border border-border-light dark:border-border-dark text-text-primary-light dark:text-text-primary-dark font-bold text-sm rounded-xl hover:bg-black/5 dark:hover:bg-white/5 transition-all"
            >
              Email Preferences
            </button>
          </div>
        ) : (
          <div className="flex gap-3">
            <button
              onClick={() => {
                markAllNotificationsAsRead();
                handleMarkAllUpdatesRead();
              }}
              className="flex-1 py-2.5 bg-primary/10 text-primary font-bold text-sm rounded-xl hover:bg-primary/20 transition-all active:scale-[0.98]"
            >
              Mark All Read
            </button>
            <button
              onClick={clearAllNotifications}
              className="flex-1 py-2.5 bg-red-500/10 text-red-600 dark:text-red-400 font-bold text-sm rounded-xl hover:bg-red-500/20 transition-all active:scale-[0.98]"
            >
              Clear All
            </button>
          </div>
        )}

        <div className="flex gap-2 overflow-x-auto no-scrollbar pb-2">
          {['All', 'Product Updates', 'Reminders', 'Progress Updates', 'System'].map((filter) => (
            <button
              key={filter}
              onClick={() => setFilterType(filter)}
              className={`px-4 py-1.5 rounded-full text-sm font-medium whitespace-nowrap transition-colors flex items-center gap-2 ${
                filterType === filter
                  ? 'bg-primary text-white shadow-md'
                  : 'bg-surface-light dark:bg-surface-dark border border-border-light dark:border-border-dark text-text-primary-light dark:text-text-primary-dark hover:bg-gray-200 dark:hover:bg-gray-800'
              }`}
            >
              <span>{filter}</span>
              {filter === 'Product Updates' && unreadUpdatesCount > 0 && (
                <span
                  className={`px-1.5 py-0.5 rounded-full text-[10px] font-black ${
                    filterType === filter ? 'bg-white text-primary' : 'bg-red-500 text-white'
                  }`}
                >
                  {unreadUpdatesCount}
                </span>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Product Updates Feed */}
      {(filterType === 'Product Updates' || (filterType === 'All' && productUpdates.length > 0)) && (
        <div className="px-4 space-y-3 max-w-3xl mx-auto mb-6">
          {filterType === 'All' && (
            <div className="flex items-center justify-between pt-1">
              <h2 className="text-xs font-black uppercase tracking-widest text-text-secondary-light">
                Product Updates {unreadUpdatesCount > 0 ? `(${unreadUpdatesCount} unread)` : ''}
              </h2>
              <button
                onClick={() => setFilterType('Product Updates')}
                className="text-xs font-bold text-primary hover:underline"
              >
                View all updates
              </button>
            </div>
          )}

          {isLoadingUpdates ? (
            <div className="py-8 text-center text-xs font-semibold text-text-secondary-light">
              Loading product updates...
            </div>
          ) : productUpdates.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center opacity-60">
              <span className="material-symbols-outlined text-4xl mb-2 text-text-secondary-light">campaign</span>
              <p className="text-text-secondary-light font-medium">No product updates published yet</p>
              <p className="text-xs text-text-secondary-light">New features and release notes will appear here.</p>
            </div>
          ) : (
            (filterType === 'All' ? productUpdates.slice(0, 3) : productUpdates).map((item) => {
              const cat = ANNOUNCEMENT_CATEGORIES[item.category] || ANNOUNCEMENT_CATEGORIES.important_update;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleOpenProductUpdate(item)}
                  className="w-full text-left bg-surface-light dark:bg-surface-dark p-4 rounded-xl flex gap-3 shadow-sm border border-border-light dark:border-border-dark hover:border-primary/40 transition-all relative"
                >
                  {!item.is_read && (
                    <span className="absolute top-3 right-3 w-2.5 h-2.5 rounded-full bg-indigo-600" aria-label="Unread" />
                  )}
                  <div className="h-11 w-11 rounded-xl bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0">
                    <span className="material-symbols-outlined">{cat.icon}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-1 pr-4">
                      <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${cat.uiBadge}`}>
                        {cat.label}
                      </span>
                      <span className="text-[11px] text-text-secondary-light">
                        {formatTimeAgo(item.published_at || item.created_at)}
                      </span>
                    </div>
                    <h4 className={`font-bold text-sm truncate ${item.is_read ? 'text-text-secondary-light' : 'text-text-primary-light dark:text-text-primary-dark'}`}>
                      {item.title}
                    </h4>
                    <p className="text-xs text-text-secondary-light line-clamp-2 mt-0.5 leading-relaxed">
                      {item.summary}
                    </p>
                  </div>
                </button>
              );
            })
          )}
        </div>
      )}

      {/* Activity Notifications List */}
      {filterType !== 'Product Updates' && (
        <div className="px-4 space-y-3 max-w-3xl mx-auto">
          {filterType === 'All' && productUpdates.length > 0 && (
            <h2 className="text-xs font-black uppercase tracking-widest text-text-secondary-light pt-2">
              Activity &amp; Reminders
            </h2>
          )}
          {filteredNotifications.length > 0 ? (
            filteredNotifications.map((notif) => {
              const colorClass = getColorForType(notif.type);
              const iconColor = colorClass.split(' ')[0];
              const iconBg = colorClass.split(' ')[1];
              const borderColor = colorClass.split(' ')[2];

              return (
                <div
                  key={notif.id}
                  className={`bg-surface-light dark:bg-surface-dark p-4 rounded-xl flex gap-3 shadow-sm border-l-4 ${borderColor.replace('border-', 'border-')} animate-fade-in relative overflow-hidden`}
                >
                  {!notif.read && <div className="absolute top-2 right-2 w-2 h-2 rounded-full bg-red-500" />}
                  <div className={`h-12 w-12 rounded-full ${iconBg} flex items-center justify-center ${iconColor} shrink-0`}>
                    <span className="material-symbols-outlined">{getIconForType(notif.type)}</span>
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex justify-between items-start mb-1">
                      <h4 className={`font-bold text-sm truncate pr-4 ${notif.read ? 'text-text-secondary-light' : 'text-text-primary-light dark:text-text-primary-dark'}`}>
                        {notif.title}
                      </h4>
                      <span className="text-xs text-text-secondary-light whitespace-nowrap">{formatTimeAgo(notif.time)}</span>
                    </div>
                    <p className="text-sm text-text-secondary-light line-clamp-2 leading-relaxed">{notif.message}</p>
                  </div>
                </div>
              );
            })
          ) : (
            <div className="flex flex-col items-center justify-center py-12 text-center opacity-60">
              <span className="material-symbols-outlined text-4xl mb-2 text-text-secondary-light">notifications_paused</span>
              <p className="text-text-secondary-light font-medium">No notifications found</p>
              <p className="text-xs text-text-secondary-light">We&apos;ll let you know when something important happens.</p>
            </div>
          )}
        </div>
      )}

      {/* Product Update Detail Modal */}
      {selectedUpdate && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm"
          onClick={() => setSelectedUpdate(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-surface-light dark:bg-surface-dark rounded-2xl border border-border-light dark:border-border-dark max-w-xl w-full max-h-[85vh] overflow-y-auto p-6 shadow-2xl space-y-4"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="space-y-1.5">
                <span
                  className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                    (ANNOUNCEMENT_CATEGORIES[selectedUpdate.category] || ANNOUNCEMENT_CATEGORIES.important_update).uiBadge
                  }`}
                >
                  {(ANNOUNCEMENT_CATEGORIES[selectedUpdate.category] || ANNOUNCEMENT_CATEGORIES.important_update).label}
                </span>
                <h3 className="text-xl font-black tracking-tight text-text-primary-light dark:text-text-primary-dark">
                  {selectedUpdate.title}
                </h3>
                <p className="text-xs text-text-secondary-light">
                  Published {new Date(selectedUpdate.published_at || selectedUpdate.created_at).toLocaleDateString()}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedUpdate(null)}
                className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5"
                aria-label="Close"
              >
                <span className="material-symbols-outlined">close</span>
              </button>
            </div>

            {selectedUpdate.image_url && (
              <img
                src={selectedUpdate.image_url}
                alt={selectedUpdate.title}
                className="w-full rounded-xl border border-border-light dark:border-border-dark object-cover max-h-64"
              />
            )}

            <p className="text-sm font-semibold text-text-primary-light dark:text-text-primary-dark">
              {selectedUpdate.summary}
            </p>

            <div className="text-sm text-text-secondary-light whitespace-pre-line leading-relaxed">
              {selectedUpdate.content}
            </div>

            {selectedUpdate.release_notes && selectedUpdate.release_notes.length > 0 && (
              <div className="p-4 rounded-xl bg-black/5 dark:bg-white/5 space-y-2">
                <div className="text-[11px] font-black uppercase tracking-widest text-text-secondary-light">
                  Release Highlights
                </div>
                <ul className="list-disc pl-5 space-y-1 text-sm text-text-primary-light dark:text-text-primary-dark">
                  {selectedUpdate.release_notes.map((note, idx) => (
                    <li key={idx}>{note}</li>
                  ))}
                </ul>
              </div>
            )}

            <div className="flex items-center justify-end gap-3 pt-2">
              {selectedUpdate.action_label && selectedUpdate.action_url && (
                <button
                  type="button"
                  onClick={() => handleActionClick(selectedUpdate.action_url!)}
                  className="px-4 py-2.5 rounded-xl bg-primary text-white text-xs font-black uppercase tracking-wider hover:bg-primary-hover transition-colors"
                >
                  {selectedUpdate.action_label}
                </button>
              )}
              <button
                type="button"
                onClick={() => setSelectedUpdate(null)}
                className="px-4 py-2.5 rounded-xl bg-stone-200 dark:bg-stone-800 text-xs font-black uppercase tracking-wider"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Notifications;
