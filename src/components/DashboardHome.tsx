import React from 'react';
import {
  ArrowRight,
  CreditCard,
  Plus,
  QrCode,
  Wallet,
} from 'lucide-react';
import type { BusinessCard, WalletContact } from '../types/tapfolio';
import { Button } from './ui/Button';
import { formatTimestamp } from '../lib/utils';

interface DashboardHomeProps {
  userName: string;
  cards: BusinessCard[];
  wallet: WalletContact[];
  onCreateCard: () => void;
  onScanQr: () => void;
  onGoToCards: () => void;
  onGoToWallet: () => void;
  onOpenPublicCard: (slug: string) => void;
}

export function DashboardHome({
  userName,
  cards,
  wallet,
  onCreateCard,
  onScanQr,
  onGoToCards,
  onGoToWallet,
  onOpenPublicCard,
}: DashboardHomeProps) {
  const publishedCount = cards.filter((c) => c.status === 'published').length;
  const recentCards = cards.slice(0, 4);
  const recentWallet = wallet.slice(0, 4);

  return (
    <div className="space-y-8">
      {/* Welcome Banner */}
      <div className="bg-white border border-[#E6E8F0] rounded-3xl p-6 sm:p-8 flex flex-col md:flex-row md:items-center justify-between gap-6">
        <div className="space-y-1.5">
          <p className="text-xs font-semibold text-[#6558D9]">Your Identity. One Tap Away.</p>
          <h1 className="text-2xl sm:text-3xl font-bold text-[#202234] tracking-tight">
            Welcome back, {userName}
          </h1>
          <p className="text-sm text-[#5B607A] max-w-xl">
            Create interactive 3D business cards, share via QR code, and organize contacts in your private wallet.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 shrink-0">
          <Button variant="outline" size="md" onClick={onScanQr}>
            <QrCode className="w-4 h-4 text-[#3285E8]" />
            Scan QR
          </Button>
          <Button variant="primary" size="md" onClick={onCreateCard}>
            <Plus className="w-4 h-4" />
            Create New Digital Card
          </Button>
        </div>
      </div>

      {/* Key Metrics Strip (Tabular Figures) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
        <div className="bg-white border border-[#E6E8F0] rounded-2xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-[#5B607A]">Total Digital Cards</p>
            <p className="text-3xl font-bold text-[#202234] tabular-nums mt-1">
              {cards.length}
            </p>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-[#6558D9]/10 text-[#6558D9] flex items-center justify-center">
            <CreditCard className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white border border-[#E6E8F0] rounded-2xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-[#5B607A]">Published Live Cards</p>
            <p className="text-3xl font-bold text-[#202234] tabular-nums mt-1">
              {publishedCount}
            </p>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-[#35B99B]/10 text-[#35B99B] flex items-center justify-center">
            <QrCode className="w-5 h-5" />
          </div>
        </div>

        <div className="bg-white border border-[#E6E8F0] rounded-2xl p-5 flex items-center justify-between">
          <div>
            <p className="text-xs font-medium text-[#5B607A]">Saved Contacts</p>
            <p className="text-3xl font-bold text-[#202234] tabular-nums mt-1">
              {wallet.length}
            </p>
          </div>
          <div className="w-11 h-11 rounded-2xl bg-[#FF9852]/15 text-[#D96A21] flex items-center justify-center">
            <Wallet className="w-5 h-5" />
          </div>
        </div>
      </div>

      {/* Recent Activity Columns */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Recently Created Cards */}
        <section className="bg-white border border-[#E6E8F0] rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#202234]">Recently Created Cards</h2>
            <button
              type="button"
              onClick={onGoToCards}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#6558D9] hover:underline cursor-pointer"
            >
              <span>View all</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {recentCards.length === 0 ? (
            <div className="py-8 text-center space-y-3">
              <p className="text-sm text-[#5B607A]">No cards created yet.</p>
              <Button variant="outline" size="sm" onClick={onCreateCard}>
                <Plus className="w-3.5 h-3.5" />
                Create Digital Card
              </Button>
            </div>
          ) : (
            <div className="divide-y divide-[#EEF0F6]">
              {recentCards.map((card) => (
                <div
                  key={card.id}
                  className="py-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#202234] truncate">
                      {card.cardName}
                    </p>
                    <p className="text-xs text-[#5B607A] mt-0.5 truncate">
                      {card.creationType === 'existing_upload' ? 'Physical Upload' : 'Custom Design'}
                      {' · '}
                      {card.status === 'published'
                        ? 'Published'
                        : card.status === 'draft'
                          ? 'Draft'
                          : 'Unpublished'}
                      {' · '}
                      {formatTimestamp(card.createdAt)}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      card.status === 'published'
                        ? onOpenPublicCard(card.slug)
                        : onGoToCards()
                    }
                  >
                    Open
                  </Button>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Recently Saved Cards */}
        <section className="bg-white border border-[#E6E8F0] rounded-2xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-bold text-[#202234]">Recently Saved Cards</h2>
            <button
              type="button"
              onClick={onGoToWallet}
              className="inline-flex items-center gap-1 text-xs font-semibold text-[#6558D9] hover:underline cursor-pointer"
            >
              <span>Open Wallet</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {recentWallet.length === 0 ? (
            <div className="py-8 text-center space-y-3">
              <p className="text-sm text-[#5B607A]">
                Scan another person’s Tapfolio QR code to save their card here.
              </p>
              <Button variant="outline" size="sm" onClick={onScanQr}>
                <QrCode className="w-3.5 h-3.5" />
                Scan QR Code
              </Button>
            </div>
          ) : (
            <div className="divide-y divide-[#EEF0F6]">
              {recentWallet.map((item) => (
                <div
                  key={item.id}
                  className="py-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[#202234] truncate">
                      {item.savedOwnerName || item.savedCardName}
                    </p>
                    <p className="text-xs text-[#5B607A] mt-0.5 truncate">
                      {[item.savedDesignation, item.savedCompanyName].filter(Boolean).join(' · ') ||
                        item.savedCardName}
                      {' · '}
                      {formatTimestamp(item.createdAt)}
                    </p>
                  </div>
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => onOpenPublicCard(item.savedCardId)}
                  >
                    View
                  </Button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
