import React, { useEffect, useMemo, useState } from 'react';
import {
  Download,
  Edit3,
  Eye,
  Globe,
  Lock,
  Plus,
  QrCode,
  Search,
  Share2,
  Trash2,
} from 'lucide-react';
import type { BusinessCard, CardStatus, FullCardBundle } from '../types/tapfolio';
import {
  deleteCardBundle,
  getCardBundle,
  updateCardStatus,
} from '../lib/cardService';
import { CustomCardFace } from './CustomCardFace';
import { CardDetailModal } from './CardDetailModal';
import { Button } from './ui/Button';
import { Dialog } from './ui/Dialog';
import { CARD_TEMPLATES, DEFAULT_CONTACT_DATA } from '../lib/templates';
import { cn, formatTimestamp, getPublicCardUrl, timestampToMillis } from '../lib/utils';
import { triggerDataUrlDownload } from '../lib/imageUtils';
import { useToast } from './ui/Toast';

interface MyCardsPageProps {
  cards: BusinessCard[];
  loading: boolean;
  onCreateNew: () => void;
  onEditCard: (bundle: FullCardBundle) => void;
  onOpenPublicCard: (slug: string) => void;
}

export function MyCardsPage({
  cards,
  loading,
  onCreateNew,
  onEditCard,
  onOpenPublicCard,
}: MyCardsPageProps) {
  const { notify } = useToast();
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | CardStatus>('all');
  const [bundlesById, setBundlesById] = useState<Record<string, FullCardBundle>>({});
  const [activeViewBundle, setActiveViewBundle] = useState<FullCardBundle | null>(null);
  const [qrModalBundle, setQrModalBundle] = useState<FullCardBundle | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<BusinessCard | null>(null);
  const [deleting, setDeleting] = useState(false);

  const isBundleStale = (card: BusinessCard, cached?: FullCardBundle): boolean => {
    if (!cached) return true;
    return (
      timestampToMillis(cached.card.updatedAt) !== timestampToMillis(card.updatedAt) ||
      cached.card.hasBackSide !== card.hasBackSide ||
      cached.card.status !== card.status ||
      cached.card.cardName !== card.cardName
    );
  };

  // Fetch card previews (sides/design/qr) for visible cards & refresh when edited
  useEffect(() => {
    let active = true;
    async function hydrate() {
      const toFetch = cards.filter((c) => isBundleStale(c, bundlesById[c.id]));
      if (!toFetch.length) return;
      const results = await Promise.all(toFetch.map((c) => getCardBundle(c.id)));
      if (!active) return;
      setBundlesById((prev) => {
        const next = { ...prev };
        for (const res of results) {
          if (res) next[res.card.id] = res;
        }
        return next;
      });
    }
    void hydrate();
    return () => {
      active = false;
    };
  }, [cards, bundlesById]);

  const filteredCards = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return cards.filter((c) => {
      if (statusFilter !== 'all' && c.status !== statusFilter) return false;
      if (!q) return true;
      return (
        c.cardName.toLowerCase().includes(q) ||
        c.ownerName.toLowerCase().includes(q) ||
        c.companyName.toLowerCase().includes(q)
      );
    });
  }, [cards, searchQuery, statusFilter]);

  const refreshBundle = async (cardId: string): Promise<FullCardBundle | null> => {
    const b = await getCardBundle(cardId);
    if (b) {
      setBundlesById((prev) => ({ ...prev, [cardId]: b }));
    }
    return b;
  };

  const handleView = async (card: BusinessCard) => {
    const cached = bundlesById[card.id];
    const b = !isBundleStale(card, cached) ? cached : await refreshBundle(card.id);
    if (b) setActiveViewBundle(b);
  };

  const handleEdit = async (card: BusinessCard) => {
    const b = await refreshBundle(card.id);
    if (b) onEditCard(b);
  };

  const handleViewQr = async (card: BusinessCard) => {
    const cached = bundlesById[card.id];
    const b = !isBundleStale(card, cached) ? cached : await refreshBundle(card.id);
    if (b) setQrModalBundle(b);
  };

  const handleShare = async (card: BusinessCard) => {
    const url = getPublicCardUrl(card.slug);
    if (card.status !== 'published') {
      notify('Publish card first to share publicly', {
        description: 'Only published cards can be opened without signing in.',
        variant: 'info',
      });
      return;
    }
    if (navigator.share) {
      try {
        await navigator.share({ title: card.cardName, url });
        return;
      } catch {
        // Fallback to clipboard
      }
    }
    await navigator.clipboard.writeText(url);
    notify('Public link copied to clipboard', { variant: 'success' });
  };

  const handleTogglePublish = async (card: BusinessCard) => {
    const nextStatus: CardStatus = card.status === 'published' ? 'unpublished' : 'published';
    try {
      await updateCardStatus(card.id, nextStatus);
      setBundlesById((prev) => {
        const existing = prev[card.id];
        if (!existing) return prev;
        return { ...prev, [card.id]: { ...existing, card: { ...existing.card, status: nextStatus } } };
      });
      notify(
        nextStatus === 'published' ? 'Card is now live publicly' : 'Card unpublished',
        { variant: 'success' }
      );
    } catch (err) {
      notify('Failed to update status', {
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    }
  };

  const confirmDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await deleteCardBundle(deleteTarget.id);
      setBundlesById((prev) => {
        const next = { ...prev };
        delete next[deleteTarget.id];
        return next;
      });
      notify('Digital card deleted', { variant: 'success' });
      setDeleteTarget(null);
    } catch (err) {
      notify('Delete failed', {
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    } finally {
      setDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#202234] tracking-tight">My Digital Cards</h1>
          <p className="text-sm text-[#5B607A] mt-0.5">
            Manage, publish, export, and share all of your interactive 3D cards.
          </p>
        </div>
        <Button variant="primary" size="md" onClick={onCreateNew}>
          <Plus className="w-4 h-4" />
          Create Digital Card
        </Button>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 p-1 bg-[#EEF0F7] rounded-xl self-start">
          {(['all', 'published', 'draft', 'unpublished'] as const).map((status) => (
            <button
              key={status}
              type="button"
              onClick={() => setStatusFilter(status)}
              className={cn(
                'px-3 py-1.5 rounded-lg text-xs font-semibold capitalize transition-all cursor-pointer whitespace-nowrap',
                statusFilter === status
                  ? 'bg-white text-[#202234] shadow-sm'
                  : 'text-[#5B607A] hover:text-[#202234]'
              )}
            >
              {status}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[#5B607A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search cards..."
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-[#E2E5F0] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#6558D9]/25"
          />
        </div>
      </div>

      {/* States */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="bg-white border border-[#E6E8F0] rounded-2xl p-5 space-y-4 animate-pulse"
            >
              <div className="aspect-[1.75/1] rounded-xl bg-[#EEF0F7]" />
              <div className="h-4 w-2/3 bg-[#EEF0F7] rounded" />
              <div className="h-3 w-1/2 bg-[#EEF0F7] rounded" />
            </div>
          ))}
        </div>
      ) : filteredCards.length === 0 ? (
        <div className="bg-white border border-[#E6E8F0] rounded-2xl p-10 text-center space-y-4">
          <p className="text-base font-bold text-[#202234]">
            {cards.length === 0 ? 'No digital cards created yet' : 'No cards match your filter'}
          </p>
          <p className="text-sm text-[#5B607A] max-w-md mx-auto">
            {cards.length === 0
              ? 'Upload an existing physical business card or design a custom card from scratch in minutes.'
              : 'Try clearing your search term or switching the status filter.'}
          </p>
          {cards.length === 0 && (
            <Button variant="primary" size="md" onClick={onCreateNew}>
              <Plus className="w-4 h-4" />
              Create Your First Card
            </Button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-6">
          {filteredCards.map((card) => {
            const bundle = bundlesById[card.id];
            const fallbackTpl = CARD_TEMPLATES[0];
            return (
              <div
                key={card.id}
                className="bg-white border border-[#E6E8F0] rounded-2xl p-5 flex flex-col justify-between gap-4 hover:border-[#CFD4E8] transition-colors"
              >
                <div className="space-y-4">
                  {/* Live Card Thumbnail */}
                  <button
                    type="button"
                    onClick={() => void handleView(card)}
                    className="w-full aspect-[1.75/1] rounded-xl overflow-hidden border border-black/10 bg-[#F4F5FA] block cursor-pointer text-left hover:opacity-95 transition-opacity"
                  >
                    {card.creationType === 'existing_upload' ? (
                      bundle?.frontSide?.imageUrl ? (
                        <img
                          src={bundle.frontSide.imageUrl}
                          alt={card.cardName}
                          className="w-full h-full object-contain"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-xs text-[#5B607A]">
                          Loading preview...
                        </div>
                      )
                    ) : bundle?.design ? (
                      <CustomCardFace
                        side="front"
                        contact={bundle.design.designData || DEFAULT_CONTACT_DATA}
                        front={bundle.design.frontDesignData || fallbackTpl.front}
                        back={bundle.design.backDesignData || fallbackTpl.back}
                        compact
                        className="h-full"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-xs text-[#5B607A]">
                        Loading design...
                      </div>
                    )}
                  </button>

                  {/* Title & Clean Unboxed Metadata */}
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-base font-bold text-[#202234] truncate">
                        {card.cardName}
                      </h3>
                      <div className="flex flex-wrap items-center gap-1.5 text-xs text-[#5B607A] mt-0.5">
                        <span>
                          {card.creationType === 'existing_upload' ? 'Physical Upload' : 'Custom Design'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{formatTimestamp(card.createdAt)}</span>
                      </div>
                    </div>

                    {bundle?.qrCode?.qrImageUrl && (
                      <button
                        type="button"
                        onClick={() => void handleViewQr(card)}
                        className="p-1.5 rounded-lg border border-[#E6E8F0] hover:border-[#6558D9] transition-colors shrink-0 cursor-pointer"
                        title="View QR Code"
                        aria-label={`View QR code for ${card.cardName}`}
                      >
                        <img
                          src={bundle.qrCode.qrImageUrl}
                          alt="QR thumbnail"
                          className="w-8 h-8 object-contain"
                        />
                      </button>
                    )}
                  </div>

                  {/* Status Line (Icon + Explicit Text, never hue-only) */}
                  <div className="flex items-center justify-between text-xs pt-1">
                    <span
                      className={cn(
                        'inline-flex items-center gap-1.5 font-semibold',
                        card.status === 'published'
                          ? 'text-[#248A73]'
                          : card.status === 'draft'
                            ? 'text-[#B55C18]'
                            : 'text-[#5B607A]'
                      )}
                    >
                      {card.status === 'published' ? (
                        <Globe className="w-3.5 h-3.5" />
                      ) : (
                        <Lock className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {card.status === 'published'
                          ? 'Published'
                          : card.status === 'draft'
                            ? 'Draft'
                            : 'Unpublished'}
                      </span>
                    </span>

                    <button
                      type="button"
                      onClick={() => void handleTogglePublish(card)}
                      className="font-semibold text-[#6558D9] hover:underline cursor-pointer"
                    >
                      {card.status === 'published' ? 'Unpublish' : 'Publish'}
                    </button>
                  </div>
                </div>

                {/* Action Bar */}
                <div className="pt-3 border-t border-[#EEF0F6] flex flex-wrap items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => void handleView(card)}
                      className="p-2 rounded-lg text-[#5B607A] hover:text-[#202234] hover:bg-[#F4F5FA] transition-colors cursor-pointer"
                      title="View 3D Card & Export"
                      aria-label="View 3D Card"
                    >
                      <Eye className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleEdit(card)}
                      className="p-2 rounded-lg text-[#5B607A] hover:text-[#6558D9] hover:bg-[#F4F5FA] transition-colors cursor-pointer"
                      title="Edit Card"
                      aria-label="Edit Card"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleViewQr(card)}
                      className="p-2 rounded-lg text-[#5B607A] hover:text-[#3285E8] hover:bg-[#F4F5FA] transition-colors cursor-pointer"
                      title="View QR Code"
                      aria-label="View QR Code"
                    >
                      <QrCode className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleView(card)}
                      className="p-2 rounded-lg text-[#5B607A] hover:text-[#35B99B] hover:bg-[#F4F5FA] transition-colors cursor-pointer"
                      title="Download PNG / PDF"
                      aria-label="Download Card"
                    >
                      <Download className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleShare(card)}
                      className="p-2 rounded-lg text-[#5B607A] hover:text-[#202234] hover:bg-[#F4F5FA] transition-colors cursor-pointer"
                      title="Share Link"
                      aria-label="Share Card"
                    >
                      <Share2 className="w-4 h-4" />
                    </button>
                  </div>

                  <button
                    type="button"
                    onClick={() => setDeleteTarget(card)}
                    className="p-2 rounded-lg text-[#5B607A] hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                    title="Delete Card"
                    aria-label="Delete Card"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Full 3D & Export Modal */}
      <CardDetailModal
        bundle={activeViewBundle}
        open={activeViewBundle !== null}
        onClose={() => setActiveViewBundle(null)}
        onOpenPublic={onOpenPublicCard}
      />

      {/* Quick QR Modal */}
      <Dialog
        open={qrModalBundle !== null}
        onClose={() => setQrModalBundle(null)}
        title={qrModalBundle?.card.cardName || 'Card QR Code'}
        description="Anyone who scans this QR code can view your published card and add it to their wallet."
        maxWidthClass="max-w-sm"
      >
        {qrModalBundle && (
          <div className="flex flex-col items-center text-center space-y-4">
            <div className="p-4 rounded-2xl border border-[#E6E8F0] bg-white">
              {qrModalBundle.qrCode?.qrImageUrl && (
                <img
                  src={qrModalBundle.qrCode.qrImageUrl}
                  alt="Card QR Code"
                  className="w-48 h-48 object-contain"
                />
              )}
            </div>
            <p className="text-xs font-mono text-[#5B607A] break-all">
              {qrModalBundle.qrCode?.publicUrl || getPublicCardUrl(qrModalBundle.card.slug)}
            </p>
            <div className="flex flex-wrap justify-center gap-2 w-full">
              {qrModalBundle.qrCode?.qrImageUrl && (
                <Button
                  variant="primary"
                  size="sm"
                  onClick={() =>
                    triggerDataUrlDownload(
                      qrModalBundle.qrCode!.qrImageUrl,
                      `${qrModalBundle.card.slug}-qr.png`
                    )
                  }
                >
                  <Download className="w-3.5 h-3.5" />
                  Download PNG
                </Button>
              )}
              <Button
                variant="outline"
                size="sm"
                onClick={() => void handleShare(qrModalBundle.card)}
              >
                <Share2 className="w-3.5 h-3.5" />
                Share
              </Button>
            </div>
          </div>
        )}
      </Dialog>

      {/* Delete Confirmation Modal */}
      <Dialog
        open={deleteTarget !== null}
        onClose={() => setDeleteTarget(null)}
        title="Delete Digital Card"
        description={`Are you sure you want to permanently delete "${deleteTarget?.cardName}"? Its public QR link will stop working.`}
        maxWidthClass="max-w-md"
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" size="md" onClick={() => setDeleteTarget(null)}>
            Cancel
          </Button>
          <Button
            variant="danger"
            size="md"
            onClick={() => void confirmDelete()}
            disabled={deleting}
          >
            {deleting ? 'Deleting...' : 'Delete Card'}
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
