import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, AnimatePresence } from 'framer-motion';
import Icon from '../../../components/ui/Icon';
import { useAuth } from '../../../contexts/AuthContext';
import { logAdminAction } from '../../../services/analytics/auditLogService';
import { triggerHaptic } from '../../../utils/haptics';
import {
  ANNOUNCEMENT_CATEGORIES,
  AnnouncementCategory,
  AnnouncementDeliveryRecord,
  DeliveryStatus,
  ProductAnnouncementInput,
  ProductAnnouncementRecord,
  renderProductAnnouncementEmail,
  validateAnnouncementPayload,
} from '../../../shared/productAnnouncementEmail';
import {
  AdminAnnouncementsSummary,
  EligibleAudienceEstimate,
  productAnnouncementService,
} from '../../../services/api/productAnnouncementService';

interface ProductUpdatesPanelProps {
  setToast: (toast: { message: string; type: 'success' | 'error' | 'info' } | null) => void;
}

const EMPTY_FORM: ProductAnnouncementInput = {
  title: '',
  category: 'new_feature',
  summary: '',
  content: '',
  release_notes: [],
  image_url: '',
  action_label: '',
  action_url: '',
  audience_type: 'all_users',
  is_essential: false,
  send_in_app: true,
  send_email: true,
};

const DELIVERY_STATUS_BADGE: Record<DeliveryStatus, string> = {
  pending: 'bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-500/20',
  processing: 'bg-sky-500/10 text-sky-600 dark:text-sky-400 border-sky-500/20',
  sent: 'bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 border-indigo-500/20',
  delivered: 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/20',
  failed: 'bg-red-500/10 text-red-600 dark:text-red-400 border-red-500/20',
  skipped: 'bg-amber-500/10 text-amber-600 dark:text-amber-400 border-amber-500/20',
};

const DELIVERY_STATUS_LABEL: Record<DeliveryStatus, string> = {
  pending: 'Pending',
  processing: 'Processing',
  sent: 'Accepted (Sent)',
  delivered: 'Delivered',
  failed: 'Failed',
  skipped: 'Skipped',
};

const ProductUpdatesPanel: React.FC<ProductUpdatesPanelProps> = ({ setToast }) => {
  const { user: adminUser } = useAuth();

  const [viewMode, setViewMode] = useState<'compose' | 'history'>('compose');
  const [form, setForm] = useState<ProductAnnouncementInput>(EMPTY_FORM);
  const [releaseNoteDraft, setReleaseNoteDraft] = useState('');

  const [announcements, setAnnouncements] = useState<ProductAnnouncementRecord[]>([]);
  const [summary, setSummary] = useState<AdminAnnouncementsSummary | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [isSavingDraft, setIsSavingDraft] = useState(false);
  const [isSending, setIsSending] = useState(false);

  // Preview Modal
  const [showPreviewModal, setShowPreviewModal] = useState(false);
  const [previewViewport, setPreviewViewport] = useState<'desktop' | 'mobile' | 'text'>('desktop');

  // Confirmation Modal
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [audienceEstimate, setAudienceEstimate] = useState<EligibleAudienceEstimate | null>(null);
  const [isLoadingAudience, setIsLoadingAudience] = useState(false);

  // Delivery Inspector Modal
  const [inspectAnnouncement, setInspectAnnouncement] = useState<ProductAnnouncementRecord | null>(null);
  const [deliveries, setDeliveries] = useState<AnnouncementDeliveryRecord[]>([]);
  const [deliveryFilter, setDeliveryFilter] = useState<string>('all');
  const [isLoadingDeliveries, setIsLoadingDeliveries] = useState(false);
  const [isRetrying, setIsRetrying] = useState(false);

  const loadData = async () => {
    setIsLoading(true);
    try {
      const res = await productAnnouncementService.listAdminAnnouncements();
      setAnnouncements(res.announcements);
      setSummary(res.summary);
    } catch (err: any) {
      setToast({ message: err?.message || 'Failed to load product updates', type: 'error' });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const renderedPreview = useMemo(() => {
    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://relearn.ai';
    return renderProductAnnouncementEmail({
      announcement: form,
      appBaseUrl: origin,
      unsubscribeUrl: `${origin}/#/settings/notifications`,
      preferencesUrl: `${origin}/#/settings/notifications`,
    });
  }, [form]);

  const handleAddReleaseNote = () => {
    const trimmed = releaseNoteDraft.trim();
    if (!trimmed) return;
    setForm((prev) => ({
      ...prev,
      release_notes: [...(prev.release_notes || []), trimmed],
    }));
    setReleaseNoteDraft('');
  };

  const handleRemoveReleaseNote = (idx: number) => {
    setForm((prev) => ({
      ...prev,
      release_notes: (prev.release_notes || []).filter((_, i) => i !== idx),
    }));
  };

  const handleSaveDraft = async () => {
    const validation = validateAnnouncementPayload(form);
    if (!validation.valid) {
      setToast({ message: validation.errors[0], type: 'error' });
      return;
    }

    setIsSavingDraft(true);
    triggerHaptic('light');
    try {
      const saved = await productAnnouncementService.saveDraft(form);
      setForm({
        id: saved.id,
        title: saved.title,
        category: saved.category,
        summary: saved.summary,
        content: saved.content,
        release_notes: saved.release_notes || [],
        image_url: saved.image_url || '',
        action_label: saved.action_label || '',
        action_url: saved.action_url || '',
        audience_type: saved.audience_type,
        is_essential: saved.is_essential,
        send_in_app: saved.send_in_app,
        send_email: saved.send_email,
      });

      if (adminUser) {
        logAdminAction(
          adminUser.id,
          adminUser.email,
          'product_announcement.save_draft',
          'announcement',
          saved.id,
          saved.title,
          { category: saved.category }
        ).catch(() => {});
      }

      setToast({ message: 'Draft saved successfully', type: 'success' });
      await loadData();
    } catch (err: any) {
      setToast({ message: err?.message || 'Failed to save draft', type: 'error' });
    } finally {
      setIsSavingDraft(false);
    }
  };

  const handleOpenPreview = () => {
    const validation = validateAnnouncementPayload(form);
    if (!validation.valid) {
      setToast({ message: validation.errors[0], type: 'error' });
      return;
    }
    triggerHaptic('light');
    setShowPreviewModal(true);
  };

  const handleRequestSend = async () => {
    const validation = validateAnnouncementPayload(form);
    if (!validation.valid) {
      setToast({ message: validation.errors[0], type: 'error' });
      return;
    }

    setShowConfirmModal(true);
    setIsLoadingAudience(true);
    try {
      const estimate = await productAnnouncementService.getEligibleRecipientCount(Boolean(form.is_essential));
      setAudienceEstimate(estimate);
    } catch (err: any) {
      setAudienceEstimate(null);
      setToast({ message: err?.message || 'Could not load recipient count', type: 'error' });
    } finally {
      setIsLoadingAudience(false);
    }
  };

  const handleConfirmPublishAndSend = async () => {
    setIsSending(true);
    triggerHaptic('heavy');
    try {
      const res = await productAnnouncementService.publishAndSend(form);
      if (adminUser) {
        logAdminAction(
          adminUser.id,
          adminUser.email,
          'product_announcement.publish',
          'announcement',
          res.announcement.id,
          res.announcement.title,
          {
            category: res.announcement.category,
            send_email: res.announcement.send_email,
            send_in_app: res.announcement.send_in_app,
            acceptedCount: res.delivery.acceptedCount,
            failedCount: res.delivery.failedCount,
            skippedCount: res.delivery.skippedCount,
          }
        ).catch(() => {});
      }

      setShowConfirmModal(false);
      setForm(EMPTY_FORM);
      setReleaseNoteDraft('');
      setViewMode('history');
      await loadData();

      if (res.announcement.send_email && !res.delivery.providerConfigured) {
        setToast({
          message: 'Published in-app. Email delivery requires RESEND_API_KEY & RESEND_FROM_EMAIL.',
          type: 'info',
        });
      } else if (res.delivery.failedCount > 0) {
        setToast({
          message: `Published: ${res.delivery.acceptedCount} accepted, ${res.delivery.failedCount} failed.`,
          type: 'info',
        });
      } else {
        triggerHaptic('success');
        setToast({
          message: res.announcement.send_email
            ? `Announcement published & queued to ${res.delivery.acceptedCount} recipients`
            : 'In-app announcement published',
          type: 'success',
        });
      }
    } catch (err: any) {
      setToast({ message: err?.message || 'Failed to publish announcement', type: 'error' });
    } finally {
      setIsSending(false);
    }
  };

  const handleEditDraft = (item: ProductAnnouncementRecord) => {
    setForm({
      id: item.id,
      title: item.title,
      category: item.category,
      summary: item.summary,
      content: item.content,
      release_notes: item.release_notes || [],
      image_url: item.image_url || '',
      action_label: item.action_label || '',
      action_url: item.action_url || '',
      audience_type: item.audience_type,
      is_essential: item.is_essential,
      send_in_app: item.send_in_app,
      send_email: item.send_email,
    });
    setViewMode('compose');
    triggerHaptic('light');
  };

  const handleDeleteDraft = async (id: string) => {
    try {
      await productAnnouncementService.deleteDraft(id);
      setAnnouncements((prev) => prev.filter((a) => a.id !== id));
      if (form.id === id) setForm(EMPTY_FORM);
      setToast({ message: 'Draft deleted', type: 'success' });
      await loadData();
    } catch (err: any) {
      setToast({ message: err?.message || 'Failed to delete draft', type: 'error' });
    }
  };

  const openDeliveryInspector = async (announcement: ProductAnnouncementRecord, status = 'all') => {
    setInspectAnnouncement(announcement);
    setDeliveryFilter(status);
    setIsLoadingDeliveries(true);
    try {
      const rows = await productAnnouncementService.getAnnouncementDeliveries(announcement.id, status);
      setDeliveries(rows);
    } catch (err: any) {
      setToast({ message: err?.message || 'Failed to load deliveries', type: 'error' });
    } finally {
      setIsLoadingDeliveries(false);
    }
  };

  const handleRetryFailed = async (announcementId: string, deliveryIds?: string[]) => {
    setIsRetrying(true);
    triggerHaptic('medium');
    try {
      const res = await productAnnouncementService.retryFailedDeliveries(announcementId, deliveryIds);
      if (!res.providerConfigured && res.configError) {
        setToast({ message: res.configError, type: 'error' });
      } else {
        setToast({
          message: `Retried ${res.retriedCount}: ${res.acceptedCount} accepted, ${res.failedCount} failed`,
          type: res.failedCount > 0 ? 'info' : 'success',
        });
      }
      await loadData();
      if (inspectAnnouncement?.id === announcementId) {
        const rows = await productAnnouncementService.getAnnouncementDeliveries(announcementId, deliveryFilter);
        setDeliveries(rows);
      }
    } catch (err: any) {
      setToast({ message: err?.message || 'Retry failed', type: 'error' });
    } finally {
      setIsRetrying(false);
    }
  };

  return (
    <div className="space-y-6 sm:space-y-8">
      {/* Provider Config Notice */}
      {summary && !summary.providerConfigured && (
        <div className="rounded-2xl border border-amber-300/60 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-950/30 p-4 flex items-start gap-3">
          <Icon name="warning" className="text-amber-600 dark:text-amber-400 text-xl shrink-0 mt-0.5" />
          <div className="text-xs text-amber-900 dark:text-amber-200 leading-relaxed">
            <span className="font-black uppercase tracking-wider block mb-0.5">Email Provider Setup Required</span>
            <span>
              Set <code className="px-1.5 py-0.5 rounded bg-amber-200/60 dark:bg-amber-900/50 font-mono">RESEND_API_KEY</code> and{' '}
              <code className="px-1.5 py-0.5 rounded bg-amber-200/60 dark:bg-amber-900/50 font-mono">RESEND_FROM_EMAIL</code> in your server environment to enable live email dispatch. Drafts, previews, and in-app publishing work immediately.
            </span>
          </div>
        </div>
      )}

      {/* Analytics KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 sm:gap-4">
        {[
          { label: 'Total', value: summary?.totalAnnouncements ?? 0, icon: 'campaign', color: 'text-indigo-600 bg-indigo-500/10' },
          { label: 'Published', value: summary?.publishedAnnouncements ?? 0, icon: 'check_circle', color: 'text-emerald-600 bg-emerald-500/10' },
          { label: 'Drafts', value: summary?.draftAnnouncements ?? 0, icon: 'edit_note', color: 'text-amber-600 bg-amber-500/10' },
          { label: 'Recipients', value: summary?.totalRecipients ?? 0, icon: 'group', color: 'text-slate-600 dark:text-slate-300 bg-slate-500/10' },
          { label: 'Accepted', value: summary?.acceptedEmails ?? 0, icon: 'mark_email_read', color: 'text-indigo-600 bg-indigo-500/10' },
          { label: 'Failed', value: summary?.failedEmails ?? 0, icon: 'error_outline', color: 'text-red-600 bg-red-500/10' },
          { label: 'Pending', value: summary?.pendingEmails ?? 0, icon: 'schedule', color: 'text-sky-600 bg-sky-500/10' },
        ].map((kpi) => (
          <div
            key={kpi.label}
            className="bg-white dark:bg-surface-dark rounded-2xl border border-border-light dark:border-border-dark p-4 shadow-sm flex flex-col justify-between gap-2"
          >
            <div className="flex items-center justify-between">
              <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">{kpi.label}</span>
              <span className={`w-7 h-7 rounded-lg flex items-center justify-center ${kpi.color}`}>
                <Icon name={kpi.icon} className="text-sm" />
              </span>
            </div>
            <div className="text-xl sm:text-2xl font-black tracking-tight tabular-nums">{kpi.value}</div>
          </div>
        ))}
      </div>

      {/* Sub-navigation: Compose vs History */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex p-1.5 rounded-2xl bg-white dark:bg-surface-dark border border-border-light dark:border-border-dark shadow-sm">
          <button
            type="button"
            onClick={() => setViewMode('compose')}
            className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-widest transition-all flex items-center gap-2 ${
              viewMode === 'compose'
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20'
                : 'text-slate-500 hover:text-indigo-600'
            }`}
          >
            <Icon name="edit_square" className="text-sm" />
            <span>{form.id ? 'Edit Draft' : 'New Announcement'}</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('history')}
            className={`px-4 py-2 rounded-xl text-xs font-black uppercase tracking-widest transition-all flex items-center gap-2 ${
              viewMode === 'history'
                ? 'bg-indigo-600 text-white shadow-md shadow-indigo-600/20'
                : 'text-slate-500 hover:text-indigo-600'
            }`}
          >
            <Icon name="history" className="text-sm" />
            <span>Previous Announcements ({announcements.length})</span>
          </button>
        </div>

        {viewMode === 'compose' && form.id && (
          <button
            type="button"
            onClick={() => {
              setForm(EMPTY_FORM);
              setReleaseNoteDraft('');
            }}
            className="px-3.5 py-2 rounded-xl border border-border-light dark:border-border-dark text-xs font-bold text-slate-500 hover:text-slate-900 dark:hover:text-white transition-colors"
          >
            + Start Fresh Draft
          </button>
        )}
      </div>

      {/* Compose View */}
      {viewMode === 'compose' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 sm:gap-8">
          <div className="lg:col-span-7 bg-white dark:bg-surface-dark rounded-[2rem] sm:rounded-[2.5rem] border border-border-light dark:border-border-dark p-5 sm:p-8 shadow-xl shadow-black/[0.02] space-y-5">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-black uppercase tracking-widest flex items-center gap-2">
                <Icon name="campaign" className="text-indigo-600" />
                <span>Announcement Composer</span>
              </h3>
              <span className="px-3 py-1 rounded-full bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 text-[10px] font-black uppercase tracking-wider">
                Audience: All Registered Users
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div className="sm:col-span-2 space-y-1.5">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                  Announcement Title *
                </label>
                <input
                  type="text"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  placeholder="e.g., Introducing Interactive Study Workspaces 2.0"
                  maxLength={200}
                  className="w-full bg-slate-50 dark:bg-stone-900/50 border border-border-light dark:border-border-dark rounded-2xl px-4 py-3 text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-600/20"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                  Category *
                </label>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value as AnnouncementCategory })}
                  className="w-full bg-slate-50 dark:bg-stone-900/50 border border-border-light dark:border-border-dark rounded-2xl px-4 py-3 text-sm font-bold outline-none focus:ring-2 focus:ring-indigo-600/20"
                >
                  {Object.entries(ANNOUNCEMENT_CATEGORIES).map(([key, meta]) => (
                    <option key={key} value={key}>
                      {meta.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                Short Summary *
              </label>
              <input
                type="text"
                value={form.summary}
                onChange={(e) => setForm({ ...form, summary: e.target.value })}
                placeholder="One-sentence summary shown in email preview and in-app feed..."
                maxLength={500}
                className="w-full bg-slate-50 dark:bg-stone-900/50 border border-border-light dark:border-border-dark rounded-2xl px-4 py-3 text-sm font-semibold outline-none focus:ring-2 focus:ring-indigo-600/20"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                Full Announcement Description *
              </label>
              <textarea
                value={form.content}
                onChange={(e) => setForm({ ...form, content: e.target.value })}
                placeholder="Describe what changed, why it matters, and how learners can use it. Use blank lines between paragraphs."
                className="w-full bg-slate-50 dark:bg-stone-900/50 border border-border-light dark:border-border-dark rounded-2xl p-4 text-sm font-medium min-h-[160px] outline-none focus:ring-2 focus:ring-indigo-600/20"
              />
            </div>

            {/* Release Notes / Bullet Points */}
            <div className="space-y-2">
              <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                Release Notes / Bullet Points (Optional)
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={releaseNoteDraft}
                  onChange={(e) => setReleaseNoteDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddReleaseNote();
                    }
                  }}
                  placeholder="Add a highlight bullet and press Enter..."
                  className="flex-1 bg-slate-50 dark:bg-stone-900/50 border border-border-light dark:border-border-dark rounded-xl px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-600/20"
                />
                <button
                  type="button"
                  onClick={handleAddReleaseNote}
                  className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-stone-800 text-xs font-black uppercase tracking-wider hover:bg-indigo-600 hover:text-white transition-colors"
                >
                  Add
                </button>
              </div>
              {(form.release_notes || []).length > 0 && (
                <ul className="space-y-1.5 pt-1">
                  {(form.release_notes || []).map((note, idx) => (
                    <li
                      key={idx}
                      className="flex items-center justify-between gap-2 px-3.5 py-2 rounded-xl bg-slate-50 dark:bg-stone-900/40 border border-border-light dark:border-border-dark text-xs font-medium"
                    >
                      <span className="truncate">• {note}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveReleaseNote(idx)}
                        className="text-slate-400 hover:text-red-500 shrink-0"
                        aria-label="Remove bullet"
                      >
                        <Icon name="close" className="text-sm" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Optional Image + CTA */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="sm:col-span-2 space-y-1.5">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                  Feature Image URL (Optional, HTTPS)
                </label>
                <input
                  type="url"
                  value={form.image_url || ''}
                  onChange={(e) => setForm({ ...form, image_url: e.target.value })}
                  placeholder="https://..."
                  className="w-full bg-slate-50 dark:bg-stone-900/50 border border-border-light dark:border-border-dark rounded-2xl px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-600/20"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                  Action Button Label (Optional)
                </label>
                <input
                  type="text"
                  value={form.action_label || ''}
                  onChange={(e) => setForm({ ...form, action_label: e.target.value })}
                  placeholder="e.g., Explore Workspace"
                  maxLength={60}
                  className="w-full bg-slate-50 dark:bg-stone-900/50 border border-border-light dark:border-border-dark rounded-2xl px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-600/20"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                  Action Destination URL (Optional)
                </label>
                <input
                  type="text"
                  value={form.action_url || ''}
                  onChange={(e) => setForm({ ...form, action_url: e.target.value })}
                  placeholder="/dashboard or https://..."
                  className="w-full bg-slate-50 dark:bg-stone-900/50 border border-border-light dark:border-border-dark rounded-2xl px-4 py-2.5 text-sm outline-none focus:ring-2 focus:ring-indigo-600/20"
                />
              </div>
            </div>

            {/* Delivery Channels & Essential Flag */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
              <label className="flex items-center gap-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-stone-900/40 border border-border-light dark:border-border-dark cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.send_email !== false}
                  onChange={(e) => setForm({ ...form, send_email: e.target.checked })}
                  className="rounded text-indigo-600 focus:ring-indigo-500"
                />
                <div>
                  <div className="text-xs font-black">Send Email</div>
                  <div className="text-[10px] text-slate-400">Via Resend batch</div>
                </div>
              </label>

              <label className="flex items-center gap-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-stone-900/40 border border-border-light dark:border-border-dark cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.send_in_app !== false}
                  onChange={(e) => setForm({ ...form, send_in_app: e.target.checked })}
                  className="rounded text-indigo-600 focus:ring-indigo-500"
                />
                <div>
                  <div className="text-xs font-black">In-App Feed</div>
                  <div className="text-[10px] text-slate-400">Visible in Updates</div>
                </div>
              </label>

              <label className="flex items-center gap-3 p-3.5 rounded-2xl bg-slate-50 dark:bg-stone-900/40 border border-border-light dark:border-border-dark cursor-pointer">
                <input
                  type="checkbox"
                  checked={Boolean(form.is_essential)}
                  onChange={(e) => setForm({ ...form, is_essential: e.target.checked })}
                  className="rounded text-red-600 focus:ring-red-500"
                />
                <div>
                  <div className="text-xs font-black">Essential Notice</div>
                  <div className="text-[10px] text-slate-400">Security / critical</div>
                </div>
              </label>
            </div>

            {/* Action Buttons */}
            <div className="flex flex-col sm:flex-row gap-3 pt-3">
              <button
                type="button"
                onClick={handleSaveDraft}
                disabled={isSavingDraft || isSending}
                className="flex-1 py-3.5 px-4 rounded-2xl bg-slate-100 dark:bg-stone-800 text-xs font-black uppercase tracking-widest hover:bg-slate-200 dark:hover:bg-stone-700 transition-colors disabled:opacity-50 flex items-center justify-center gap-2"
              >
                <Icon name="save" className="text-base" />
                <span>{isSavingDraft ? 'Saving...' : 'Save Draft'}</span>
              </button>

              <button
                type="button"
                onClick={handleOpenPreview}
                className="flex-1 py-3.5 px-4 rounded-2xl border border-indigo-600/30 bg-indigo-500/10 text-indigo-600 dark:text-indigo-400 text-xs font-black uppercase tracking-widest hover:bg-indigo-500/20 transition-colors flex items-center justify-center gap-2"
              >
                <Icon name="visibility" className="text-base" />
                <span>Preview Email</span>
              </button>

              <button
                type="button"
                onClick={handleRequestSend}
                disabled={isSending || isSavingDraft}
                className="flex-1 py-3.5 px-4 rounded-2xl bg-indigo-600 text-white text-xs font-black uppercase tracking-widest shadow-lg shadow-indigo-600/20 hover:bg-indigo-700 transition-all disabled:opacity-50 flex items-center justify-center gap-2"
              >
                <Icon name="send" className="text-base" />
                <span>Send Announcement</span>
              </button>
            </div>
          </div>

          {/* Live Inline Email Card Preview (5 cols on desktop) */}
          <div className="lg:col-span-5 bg-white dark:bg-surface-dark rounded-[2rem] sm:rounded-[2.5rem] border border-border-light dark:border-border-dark p-5 sm:p-6 shadow-xl shadow-black/[0.02] flex flex-col">
            <div className="flex items-center justify-between mb-4">
              <div>
                <h3 className="text-xs font-black uppercase tracking-widest">Live Email Template</h3>
                <p className="text-[11px] text-slate-400 mt-0.5 truncate max-w-[260px]">
                  Subject: {renderedPreview.subject}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowPreviewModal(true)}
                className="px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-stone-800 text-[10px] font-black uppercase tracking-wider hover:bg-indigo-600 hover:text-white transition-colors"
              >
                Expand
              </button>
            </div>

            <div className="flex-1 rounded-2xl overflow-hidden border border-border-light dark:border-border-dark bg-zinc-100 min-h-[420px]">
              <iframe
                title="Announcement Email Live Preview"
                srcDoc={renderedPreview.html}
                sandbox=""
                className="w-full h-full min-h-[460px] border-0 bg-zinc-100"
              />
            </div>
          </div>
        </div>
      )}

      {/* History & Management View */}
      {viewMode === 'history' && (
        <div className="bg-white dark:bg-surface-dark rounded-[2rem] sm:rounded-[2.5rem] border border-border-light dark:border-border-dark p-5 sm:p-8 shadow-xl shadow-black/[0.02]">
          <div className="flex items-center justify-between mb-6">
            <h3 className="text-xs font-black uppercase tracking-widest flex items-center gap-2">
              <Icon name="inventory_2" className="text-indigo-600" />
              <span>Announcement History & Delivery Analytics</span>
            </h3>
            <button
              type="button"
              onClick={loadData}
              disabled={isLoading}
              className="p-2 rounded-xl border border-border-light dark:border-border-dark hover:bg-slate-50 dark:hover:bg-stone-900 transition-colors"
              aria-label="Refresh announcements"
            >
              <Icon name="refresh" className={`text-sm ${isLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>

          {isLoading ? (
            <div className="py-12 flex flex-col items-center gap-3">
              <div className="w-7 h-7 border-2 border-indigo-600 border-t-transparent rounded-full animate-spin" />
              <span className="text-[10px] font-black uppercase tracking-widest text-slate-400">Loading Announcements...</span>
            </div>
          ) : announcements.length === 0 ? (
            <div className="py-16 text-center space-y-2">
              <Icon name="campaign" className="text-4xl text-slate-300 dark:text-stone-700 mx-auto" />
              <p className="text-xs font-black uppercase tracking-widest text-slate-400">No announcements yet</p>
              <p className="text-xs text-slate-400">Create your first product update draft or announcement.</p>
            </div>
          ) : (
            <div className="space-y-4">
              {announcements.map((item) => {
                const cat = ANNOUNCEMENT_CATEGORIES[item.category] || ANNOUNCEMENT_CATEGORIES.important_update;
                const ds = item.delivery_stats || {
                  total: 0,
                  pending: 0,
                  processing: 0,
                  sent: 0,
                  delivered: 0,
                  failed: 0,
                  skipped: 0,
                };
                const acceptedTotal = ds.sent + ds.delivered;

                return (
                  <div
                    key={item.id}
                    className="p-4 sm:p-5 rounded-2xl bg-slate-50/70 dark:bg-stone-900/40 border border-border-light dark:border-border-dark flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                  >
                    <div className="space-y-1.5 min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${cat.uiBadge}`}>
                          {cat.label}
                        </span>
                        <span
                          className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                            item.status === 'published'
                              ? 'bg-emerald-500/10 text-emerald-600 dark:text-emerald-400'
                              : item.status === 'publishing'
                              ? 'bg-sky-500/10 text-sky-600'
                              : item.status === 'failed'
                              ? 'bg-red-500/10 text-red-600'
                              : 'bg-amber-500/10 text-amber-600'
                          }`}
                        >
                          {item.status}
                        </span>
                        {item.is_essential && (
                          <span className="px-2 py-0.5 rounded-full bg-red-500/10 text-red-600 text-[10px] font-black uppercase tracking-wider">
                            Essential
                          </span>
                        )}
                      </div>

                      <h4 className="text-sm sm:text-base font-black tracking-tight truncate">{item.title}</h4>
                      <p className="text-xs text-slate-500 dark:text-stone-400 line-clamp-1">{item.summary}</p>
                      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-slate-400 font-semibold pt-1">
                        <span>Created: {new Date(item.created_at).toLocaleString()}</span>
                        {item.published_at && <span>Published: {new Date(item.published_at).toLocaleString()}</span>}
                      </div>
                    </div>

                    {/* Delivery Metrics & Actions */}
                    <div className="flex flex-col sm:flex-row sm:items-center gap-3 shrink-0">
                      {item.status !== 'draft' && (
                        <div className="grid grid-cols-4 gap-2 text-center bg-white dark:bg-surface-dark p-2.5 rounded-xl border border-border-light dark:border-border-dark">
                          <div className="px-2">
                            <div className="text-xs font-black tabular-nums">{ds.total}</div>
                            <div className="text-[9px] uppercase tracking-wider text-slate-400">Total</div>
                          </div>
                          <div className="px-2">
                            <div className="text-xs font-black text-indigo-600 tabular-nums">{acceptedTotal}</div>
                            <div className="text-[9px] uppercase tracking-wider text-slate-400">Sent</div>
                          </div>
                          <div className="px-2">
                            <div className="text-xs font-black text-emerald-600 tabular-nums">{ds.delivered}</div>
                            <div className="text-[9px] uppercase tracking-wider text-slate-400">Delivered</div>
                          </div>
                          <div className="px-2">
                            <div className="text-xs font-black text-red-600 tabular-nums">{ds.failed}</div>
                            <div className="text-[9px] uppercase tracking-wider text-slate-400">Failed</div>
                          </div>
                        </div>
                      )}

                      <div className="flex items-center gap-2">
                        {item.status === 'draft' ? (
                          <>
                            <button
                              type="button"
                              onClick={() => handleEditDraft(item)}
                              className="px-3.5 py-2 rounded-xl bg-indigo-600 text-white text-[11px] font-black uppercase tracking-wider hover:bg-indigo-700 transition-colors"
                            >
                              Edit
                            </button>
                            <button
                              type="button"
                              onClick={() => handleDeleteDraft(item.id)}
                              className="px-3 py-2 rounded-xl bg-red-500/10 text-red-600 text-[11px] font-black uppercase tracking-wider hover:bg-red-500/20 transition-colors"
                            >
                              Delete
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() => openDeliveryInspector(item, 'all')}
                              className="px-3.5 py-2 rounded-xl bg-slate-200/70 dark:bg-stone-800 text-[11px] font-black uppercase tracking-wider hover:bg-indigo-600 hover:text-white transition-colors"
                            >
                              Deliveries
                            </button>
                            {ds.failed > 0 && (
                              <button
                                type="button"
                                disabled={isRetrying}
                                onClick={() => handleRetryFailed(item.id)}
                                className="px-3.5 py-2 rounded-xl bg-red-600 text-white text-[11px] font-black uppercase tracking-wider hover:bg-red-700 transition-colors disabled:opacity-50"
                              >
                                Retry Failed
                              </button>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Email Preview Modal */}
      <AnimatePresence>
        {showPreviewModal &&
          createPortal(
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-6 bg-slate-900/70 backdrop-blur-md"
              onClick={() => setShowPreviewModal(false)}
            >
              <motion.div
                initial={{ scale: 0.96, y: 16 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0.96, y: 16 }}
                onClick={(e) => e.stopPropagation()}
                className="bg-white dark:bg-surface-dark rounded-[2rem] border border-border-light dark:border-border-dark shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden"
              >
                <div className="p-4 sm:p-6 border-b border-border-light dark:border-border-dark flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-black tracking-tight">Email Template Preview</h3>
                    <p className="text-xs text-slate-400 truncate max-w-md">{renderedPreview.subject}</p>
                  </div>

                  <div className="flex items-center gap-2">
                    <div className="inline-flex p-1 rounded-xl bg-slate-100 dark:bg-stone-800">
                      {(['desktop', 'mobile', 'text'] as const).map((mode) => (
                        <button
                          key={mode}
                          type="button"
                          onClick={() => setPreviewViewport(mode)}
                          className={`px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all ${
                            previewViewport === mode
                              ? 'bg-indigo-600 text-white'
                              : 'text-slate-500 hover:text-slate-900 dark:hover:text-white'
                          }`}
                        >
                          {mode}
                        </button>
                      ))}
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowPreviewModal(false)}
                      className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-stone-800"
                      aria-label="Close preview"
                    >
                      <Icon name="close" />
                    </button>
                  </div>
                </div>

                <div className="flex-1 overflow-auto p-4 sm:p-6 bg-zinc-100 dark:bg-stone-950 flex justify-center">
                  {previewViewport === 'text' ? (
                    <pre className="w-full max-w-2xl bg-white dark:bg-surface-dark p-6 rounded-2xl border border-border-light dark:border-border-dark text-xs font-mono whitespace-pre-wrap leading-relaxed">
                      {renderedPreview.text}
                    </pre>
                  ) : (
                    <iframe
                      title="Full Email Preview"
                      srcDoc={renderedPreview.html}
                      sandbox=""
                      className={`border border-border-light rounded-2xl bg-zinc-100 transition-all ${
                        previewViewport === 'mobile' ? 'w-[375px] h-[640px]' : 'w-full max-w-[680px] h-[640px]'
                      }`}
                    />
                  )}
                </div>
              </motion.div>
            </motion.div>,
            document.body
          )}
      </AnimatePresence>

      {/* Send Confirmation Modal */}
      <AnimatePresence>
        {showConfirmModal &&
          createPortal(
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[9999] flex items-center justify-center p-4 sm:p-6 bg-slate-900/70 backdrop-blur-md"
            >
              <motion.div
                initial={{ scale: 0.94, y: 16 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0.94, y: 16 }}
                className="bg-white dark:bg-surface-dark rounded-[2rem] border border-border-light dark:border-border-dark p-6 sm:p-8 max-w-lg w-full shadow-2xl space-y-5"
              >
                <div className="flex items-center gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-indigo-600/10 text-indigo-600 flex items-center justify-center shrink-0">
                    <Icon name="send" className="text-xl" />
                  </div>
                  <div>
                    <h3 className="text-lg font-black tracking-tight">Confirm Announcement Dispatch</h3>
                    <p className="text-xs text-slate-400">
                      This will publish and distribute to all eligible registered users.
                    </p>
                  </div>
                </div>

                <div className="p-4 rounded-2xl bg-slate-50 dark:bg-stone-900/50 border border-border-light dark:border-border-dark space-y-2 text-xs">
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400 font-bold">Title</span>
                    <span className="font-black text-right truncate max-w-[260px]">{form.title}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400 font-bold">Category</span>
                    <span className="font-black">{ANNOUNCEMENT_CATEGORIES[form.category]?.label}</span>
                  </div>
                  <div className="flex justify-between gap-2">
                    <span className="text-slate-400 font-bold">Channels</span>
                    <span className="font-black">
                      {[form.send_email ? 'Email' : null, form.send_in_app ? 'In-App Feed' : null]
                        .filter(Boolean)
                        .join(' + ')}
                    </span>
                  </div>
                  <div className="flex justify-between gap-2 pt-2 border-t border-border-light dark:border-border-dark">
                    <span className="text-slate-400 font-bold">Eligible Email Recipients</span>
                    <span className="font-black text-indigo-600">
                      {isLoadingAudience
                        ? 'Calculating...'
                        : audienceEstimate
                        ? `${audienceEstimate.eligibleCount} of ${audienceEstimate.totalUsers} users`
                        : 'Unavailable'}
                    </span>
                  </div>
                  {audienceEstimate && !form.is_essential && audienceEstimate.optedOutCount > 0 && (
                    <p className="text-[11px] text-amber-600 dark:text-amber-400 font-semibold">
                      {audienceEstimate.optedOutCount} opted-out user(s) will be excluded automatically.
                    </p>
                  )}
                </div>

                <div className="flex gap-3 pt-1">
                  <button
                    type="button"
                    disabled={isSending}
                    onClick={() => setShowConfirmModal(false)}
                    className="flex-1 py-3.5 rounded-2xl bg-slate-100 dark:bg-stone-800 text-xs font-black uppercase tracking-widest"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    disabled={isSending || isLoadingAudience}
                    onClick={handleConfirmPublishAndSend}
                    className="flex-1 py-3.5 rounded-2xl bg-indigo-600 text-white text-xs font-black uppercase tracking-widest shadow-lg shadow-indigo-600/20 hover:bg-indigo-700 disabled:opacity-50"
                  >
                    {isSending ? 'Publishing...' : 'Publish & Send'}
                  </button>
                </div>
              </motion.div>
            </motion.div>,
            document.body
          )}
      </AnimatePresence>

      {/* Delivery Inspector Modal */}
      <AnimatePresence>
        {inspectAnnouncement &&
          createPortal(
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              className="fixed inset-0 z-[9999] flex items-center justify-center p-3 sm:p-6 bg-slate-900/70 backdrop-blur-md"
              onClick={() => setInspectAnnouncement(null)}
            >
              <motion.div
                initial={{ scale: 0.96, y: 16 }}
                animate={{ scale: 1, y: 0 }}
                exit={{ scale: 0.96, y: 16 }}
                onClick={(e) => e.stopPropagation()}
                className="bg-white dark:bg-surface-dark rounded-[2rem] border border-border-light dark:border-border-dark shadow-2xl w-full max-w-4xl max-h-[90vh] flex flex-col overflow-hidden"
              >
                <div className="p-5 sm:p-6 border-b border-border-light dark:border-border-dark flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <h3 className="text-base font-black tracking-tight truncate">
                      Deliveries: {inspectAnnouncement.title}
                    </h3>
                    <p className="text-xs text-slate-400">
                      Provider acceptance (&ldquo;Accepted&rdquo;) is tracked separately from webhook delivery confirmation.
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      value={deliveryFilter}
                      onChange={(e) => openDeliveryInspector(inspectAnnouncement, e.target.value)}
                      className="bg-slate-100 dark:bg-stone-800 rounded-xl px-3 py-1.5 text-xs font-bold outline-none"
                    >
                      <option value="all">All Statuses</option>
                      <option value="failed">Failed</option>
                      <option value="sent">Accepted (Sent)</option>
                      <option value="delivered">Delivered</option>
                      <option value="pending">Pending</option>
                      <option value="skipped">Skipped</option>
                    </select>
                    <button
                      type="button"
                      disabled={isRetrying}
                      onClick={() => handleRetryFailed(inspectAnnouncement.id)}
                      className="px-3.5 py-1.5 rounded-xl bg-red-600 text-white text-xs font-black uppercase tracking-wider hover:bg-red-700 disabled:opacity-50"
                    >
                      {isRetrying ? 'Retrying...' : 'Retry Failed'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setInspectAnnouncement(null)}
                      className="p-2 rounded-xl hover:bg-slate-100 dark:hover:bg-stone-800"
                      aria-label="Close delivery inspector"
                    >
                      <Icon name="close" />
                    </button>
                  </div>
                </div>

                <div className="flex-1 overflow-auto p-4 sm:p-6 space-y-2.5">
                  {isLoadingDeliveries ? (
                    <div className="py-12 text-center text-xs font-bold text-slate-400">Loading deliveries...</div>
                  ) : deliveries.length === 0 ? (
                    <div className="py-12 text-center text-xs font-bold text-slate-400">
                      No delivery records match this filter.
                    </div>
                  ) : (
                    deliveries.map((d) => (
                      <div
                        key={d.id}
                        className="p-3.5 rounded-2xl bg-slate-50 dark:bg-stone-900/40 border border-border-light dark:border-border-dark flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                      >
                        <div className="min-w-0 space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="text-xs font-black truncate">{d.recipient_email}</span>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                                DELIVERY_STATUS_BADGE[d.delivery_status]
                              }`}
                            >
                              {DELIVERY_STATUS_LABEL[d.delivery_status]}
                            </span>
                            <span className="text-[10px] text-slate-400 font-semibold">
                              Attempts: {d.attempt_count}
                            </span>
                          </div>
                          {d.error_message && (
                            <p className="text-[11px] text-red-600 dark:text-red-400 font-medium break-words">
                              {d.error_message}
                            </p>
                          )}
                          {d.provider_message_id && (
                            <p className="text-[10px] text-slate-400 font-mono truncate">
                              Provider ID: {d.provider_message_id}
                            </p>
                          )}
                        </div>

                        {d.delivery_status === 'failed' && (
                          <button
                            type="button"
                            disabled={isRetrying}
                            onClick={() => handleRetryFailed(inspectAnnouncement.id, [d.id])}
                            className="px-3 py-1.5 rounded-xl bg-red-500/10 text-red-600 text-[10px] font-black uppercase tracking-wider hover:bg-red-500/20 shrink-0"
                          >
                            Retry
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </motion.div>
            </motion.div>,
            document.body
          )}
      </AnimatePresence>
    </div>
  );
};

export default ProductUpdatesPanel;
