import React, { useMemo, useState } from 'react';
import {
  Building2,
  Eye,
  QrCode,
  Search,
  Trash2,
  User,
} from 'lucide-react';
import type { FullCardBundle, WalletContact } from '../types/tapfolio';
import { getCardBundle, removeWalletContact } from '../lib/cardService';
import { CardDetailModal } from './CardDetailModal';
import { Button } from './ui/Button';
import { Dialog } from './ui/Dialog';
import { formatTimestamp, timestampToMillis } from '../lib/utils';
import { useToast } from './ui/Toast';

interface WalletPageProps {
  contacts: WalletContact[];
  loading: boolean;
  onGoToScanner: () => void;
  onOpenPublicCard: (slug: string) => void;
}

export function WalletPage({
  contacts,
  loading,
  onGoToScanner,
  onOpenPublicCard,
}: WalletPageProps) {
  const { notify } = useToast();
  const [searchQuery, setSearchQuery] = useState('');
  const [sortBy, setSortBy] = useState<'recent' | 'name'>('recent');
  const [selectedBundle, setSelectedBundle] = useState<FullCardBundle | null>(null);
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<WalletContact | null>(null);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = contacts.filter((c) => {
      if (!q) return true;
      return (
        c.savedOwnerName.toLowerCase().includes(q) ||
        c.savedCompanyName.toLowerCase().includes(q) ||
        c.savedCardName.toLowerCase().includes(q) ||
        c.savedDesignation.toLowerCase().includes(q)
      );
    });
    return [...list].sort((a, b) => {
      if (sortBy === 'name') {
        return (a.savedOwnerName || a.savedCardName).localeCompare(
          b.savedOwnerName || b.savedCardName
        );
      }
      return timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt);
    });
  }, [contacts, searchQuery, sortBy]);

  const handleOpenContact = async (contact: WalletContact) => {
    setLoadingId(contact.id);
    try {
      const bundle = await getCardBundle(contact.savedCardId);
      if (!bundle) {
        notify('Card unavailable', {
          description: 'The owner may have unpublished or deleted this digital card.',
          variant: 'info',
        });
        return;
      }
      setSelectedBundle(bundle);
    } finally {
      setLoadingId(null);
    }
  };

  const confirmRemove = async () => {
    if (!removeTarget) return;
    try {
      await removeWalletContact(removeTarget.id);
      notify('Removed from your wallet', { variant: 'success' });
      setRemoveTarget(null);
    } catch (err) {
      notify('Could not remove contact', {
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-[#202234] tracking-tight">My Wallet</h1>
          <p className="text-sm text-[#5B607A] mt-0.5">
            Your private collection of digital business cards saved from QR scans.
          </p>
        </div>
        <Button variant="primary" size="md" onClick={onGoToScanner}>
          <QrCode className="w-4 h-4" />
          Scan QR to Add
        </Button>
      </div>

      {/* Search & Sort Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search className="w-4 h-4 text-[#5B607A] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search saved people or companies..."
            className="w-full pl-10 pr-4 py-2 rounded-xl border border-[#E2E5F0] bg-white text-sm focus:outline-none focus:ring-2 focus:ring-[#6558D9]/25"
          />
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-[#EEF0F7] rounded-xl self-start">
          <button
            type="button"
            onClick={() => setSortBy('recent')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
              sortBy === 'recent' ? 'bg-white text-[#202234] shadow-sm' : 'text-[#5B607A]'
            }`}
          >
            Recently Added
          </button>
          <button
            type="button"
            onClick={() => setSortBy('name')}
            className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all ${
              sortBy === 'name' ? 'bg-white text-[#202234] shadow-sm' : 'text-[#5B607A]'
            }`}
          >
            Name A–Z
          </button>
        </div>
      </div>

      {/* Wallet List */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {[1, 2, 3].map((i) => (
            <div
              key={i}
              className="bg-white border border-[#E6E8F0] rounded-2xl p-5 space-y-3 animate-pulse"
            >
              <div className="h-5 w-1/2 bg-[#EEF0F7] rounded" />
              <div className="h-4 w-2/3 bg-[#EEF0F7] rounded" />
              <div className="h-8 w-full bg-[#EEF0F7] rounded-xl" />
            </div>
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white border border-[#E6E8F0] rounded-2xl p-10 text-center space-y-4">
          <p className="text-base font-bold text-[#202234]">
            {contacts.length === 0 ? 'Your wallet is empty' : 'No matching saved cards'}
          </p>
          <p className="text-sm text-[#5B607A] max-w-md mx-auto">
            {contacts.length === 0
              ? 'Scan another person’s Tapfolio QR code and tap "Add to My Wallet" to keep their interactive 3D card here.'
              : 'Try searching a different name or company.'}
          </p>
          {contacts.length === 0 && (
            <Button variant="primary" size="md" onClick={onGoToScanner}>
              <QrCode className="w-4 h-4" />
              Open QR Scanner
            </Button>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
          {filtered.map((contact) => (
            <div
              key={contact.id}
              className="bg-white border border-[#E6E8F0] rounded-2xl p-5 flex flex-col justify-between gap-4 hover:border-[#CFD4E8] transition-colors"
            >
              <div className="space-y-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="w-11 h-11 rounded-2xl bg-[#6558D9]/10 text-[#6558D9] flex items-center justify-center shrink-0">
                    <User className="w-5 h-5" />
                  </div>
                  <span className="text-xs text-[#5B607A] tabular-nums">
                    Added {formatTimestamp(contact.createdAt)}
                  </span>
                </div>

                <div>
                  <h3 className="text-base font-bold text-[#202234] truncate">
                    {contact.savedOwnerName || contact.savedCardName}
                  </h3>
                  <p className="text-xs text-[#5B607A] truncate mt-0.5">
                    {contact.savedDesignation || contact.savedCardName}
                  </p>
                  {contact.savedCompanyName && (
                    <p className="inline-flex items-center gap-1.5 text-xs font-medium text-[#3285E8] mt-1.5 truncate max-w-full">
                      <Building2 className="w-3.5 h-3.5 shrink-0" />
                      <span className="truncate">{contact.savedCompanyName}</span>
                    </p>
                  )}
                </div>
              </div>

              <div className="pt-3 border-t border-[#EEF0F6] flex items-center justify-between gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void handleOpenContact(contact)}
                  disabled={loadingId === contact.id}
                >
                  <Eye className="w-3.5 h-3.5" />
                  {loadingId === contact.id ? 'Opening...' : 'View 3D Card'}
                </Button>
                <button
                  type="button"
                  onClick={() => setRemoveTarget(contact)}
                  className="p-2 rounded-lg text-[#5B607A] hover:text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                  title="Remove from Wallet"
                  aria-label="Remove saved card"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      <CardDetailModal
        bundle={selectedBundle}
        open={selectedBundle !== null}
        onClose={() => setSelectedBundle(null)}
        onOpenPublic={onOpenPublicCard}
      />

      <Dialog
        open={removeTarget !== null}
        onClose={() => setRemoveTarget(null)}
        title="Remove from Wallet"
        description={`Remove ${removeTarget?.savedOwnerName || removeTarget?.savedCardName} from your saved wallet?`}
        maxWidthClass="max-w-md"
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" size="md" onClick={() => setRemoveTarget(null)}>
            Cancel
          </Button>
          <Button variant="danger" size="md" onClick={() => void confirmRemove()}>
            Remove Card
          </Button>
        </div>
      </Dialog>
    </div>
  );
}
