import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookmarkCheck,
  Check,
  Copy,
  Download,
  QrCode,
  RefreshCw,
  Save,
  Share2,
} from 'lucide-react';
import { Button } from './ui/Button';
import { generateQrCodeDataUrl, triggerDataUrlDownload } from '../lib/imageUtils';
import { cn, getPublicCardUrl } from '../lib/utils';
import type { CardStatus } from '../types/tapfolio';
import { useToast } from './ui/Toast';

const QR_INK_OPTIONS = [
  { label: 'Classic Ink', hex: '#202234' },
  { label: 'Violet', hex: '#6558D9' },
  { label: 'Blue', hex: '#3285E8' },
  { label: 'Mint', hex: '#35B99B' },
  { label: 'Black', hex: '#111827' },
] as const;

interface CardStageSaveAndQrPanelProps {
  cardId: string;
  cardName: string;
  canSave: boolean;
  isBusy?: boolean;
  savingStatus: CardStatus | null;
  savedStatus: CardStatus | null;
  isPersisted: boolean;
  qrDataUrl: string;
  onQrGenerated: (dataUrl: string) => void;
  onSaveCard: (status: CardStatus, stayOnStage?: boolean) => Promise<void> | void;
  onSaveQrOnly?: (qrDataUrl: string) => Promise<void>;
  onGoToMyCards?: () => void;
}

export function CardStageSaveAndQrPanel({
  cardId,
  cardName,
  canSave,
  isBusy = false,
  savingStatus,
  savedStatus,
  isPersisted,
  qrDataUrl,
  onQrGenerated,
  onSaveCard,
  onSaveQrOnly,
  onGoToMyCards,
}: CardStageSaveAndQrPanelProps) {
  const { notify } = useToast();
  const [qrColor, setQrColor] = useState<string>('#202234');
  const [generatingQr, setGeneratingQr] = useState(false);
  const [savingQr, setSavingQr] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [qrDirty, setQrDirty] = useState(false);

  const publicUrl = getPublicCardUrl(cardId);

  const generateQr = async (inkHex: string, markDirty = false): Promise<string> => {
    setGeneratingQr(true);
    try {
      const nextUrl = await generateQrCodeDataUrl(publicUrl, { darkColor: inkHex });
      onQrGenerated(nextUrl);
      if (markDirty) setQrDirty(true);
      return nextUrl;
    } catch {
      notify('Could not generate QR code', { variant: 'error' });
      return '';
    } finally {
      setGeneratingQr(false);
    }
  };

  // Auto-generate initial QR preview whenever cardId changes and no QR image exists yet
  useEffect(() => {
    if (!qrDataUrl) {
      void generateQr(qrColor, false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [cardId]);

  const handleSelectColor = async (hex: string) => {
    setQrColor(hex);
    await generateQr(hex, true);
  };

  const handleDownloadQr = async () => {
    const targetUrl = qrDataUrl || (await generateQr(qrColor, false));
    if (!targetUrl) return;
    const slug = (cardName || cardId || 'tapfolio-card')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
    triggerDataUrlDownload(targetUrl, `${slug || 'tapfolio-card'}-qr.png`);
    notify('QR code downloaded to your device', {
      description: isPersisted
        ? 'Your QR code is active and linked to your card.'
        : 'Click Save My Digital Card so people scanning this QR can open your card.',
      variant: 'success',
    });
  };

  const handleSaveQr = async () => {
    const targetUrl = qrDataUrl || (await generateQr(qrColor, false));
    if (!targetUrl) return;
    if (isPersisted && onSaveQrOnly) {
      setSavingQr(true);
      try {
        await onSaveQrOnly(targetUrl);
        setQrDirty(false);
        notify('QR code saved to your digital card', { variant: 'success' });
      } catch (err) {
        notify('Failed to save QR code', {
          description: err instanceof Error ? err.message : undefined,
          variant: 'error',
        });
      } finally {
        setSavingQr(false);
      }
    } else {
      await onSaveCard('published', true);
      setQrDirty(false);
    }
  };

  const handleCopyLink = async () => {
    await navigator.clipboard.writeText(publicUrl);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
    notify('Card link copied', { variant: 'success' });
  };

  const handleShareQr = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: cardName || 'My Tapfolio Card',
          text: `Open ${cardName || 'my digital business card'} on Tapfolio`,
          url: publicUrl,
        });
        return;
      } catch {
        // Fallback to copy
      }
    }
    await handleCopyLink();
  };

  return (
    <div className="space-y-4 pt-4 border-t border-[#E6E8F0]">
      {/* Save Card Bar directly below the 3D Stage */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-2.5">
          <Button
            variant="primary"
            size="md"
            className="flex-1 min-w-[180px]"
            onClick={() => void onSaveCard('published', true)}
            disabled={!canSave || savingStatus !== null || isBusy}
          >
            <Save className="w-4 h-4" />
            {savingStatus === 'published'
              ? 'Saving Card...'
              : isPersisted && savedStatus === 'published'
                ? 'Update Saved Card'
                : 'Save My Digital Card'}
          </Button>

          <Button
            variant="outline"
            size="md"
            onClick={() => void onSaveCard('draft', true)}
            disabled={!canSave || savingStatus !== null || isBusy}
          >
            {savingStatus === 'draft' ? 'Saving...' : 'Save Draft'}
          </Button>
        </div>

        {isPersisted && savedStatus && (
          <div className="rounded-xl border border-[#35B99B]/35 bg-[#35B99B]/10 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-semibold text-[#1D7864]">
              <BookmarkCheck className="w-4 h-4 shrink-0" />
              <span>
                {savedStatus === 'published'
                  ? 'Saved & live! Your 3D card and QR are ready.'
                  : 'Saved as draft in My Cards.'}
              </span>
            </div>
            {onGoToMyCards && (
              <button
                type="button"
                onClick={onGoToMyCards}
                className="inline-flex items-center gap-1 text-xs font-bold text-[#6558D9] hover:text-[#5246C2] cursor-pointer"
              >
                Open My Cards
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        )}
      </div>

      {/* QR Code Generator to Keep & Save */}
      <div className="bg-[#F8F9FC] border border-[#E2E5F0] rounded-2xl p-4 space-y-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-[#6558D9]/10 text-[#6558D9] flex items-center justify-center">
              <QrCode className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-xs font-bold text-[#202234]">QR Code Generator</h3>
              <p className="text-[11px] text-[#5B607A]">
                Generate, style, download to keep, or save with your card
              </p>
            </div>
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => void generateQr(qrColor, true)}
            disabled={generatingQr}
          >
            <RefreshCw className={cn('w-3.5 h-3.5', generatingQr && 'animate-spin')} />
            Generate QR
          </Button>
        </div>

        <div className="flex flex-col sm:flex-row items-center gap-4">
          <div className="p-2.5 bg-white border border-[#E2E5F0] rounded-xl shadow-xs shrink-0">
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="Generated card QR code"
                className="w-28 h-28 object-contain"
              />
            ) : (
              <div className="w-28 h-28 flex items-center justify-center text-[#5B607A]">
                <QrCode className="w-8 h-8 opacity-40" />
              </div>
            )}
          </div>

          <div className="flex-1 min-w-0 w-full space-y-2.5 text-center sm:text-left">
            <div className="flex items-center justify-center sm:justify-start gap-1.5">
              <span className="text-[11px] font-semibold text-[#5B607A] mr-1">QR Ink:</span>
              {QR_INK_OPTIONS.map((opt) => (
                <button
                  key={opt.hex}
                  type="button"
                  title={opt.label}
                  aria-label={`Set QR color to ${opt.label}`}
                  onClick={() => void handleSelectColor(opt.hex)}
                  className={cn(
                    'w-5 h-5 rounded-full border transition-transform cursor-pointer',
                    qrColor === opt.hex
                      ? 'ring-2 ring-offset-1 ring-[#6558D9] scale-110 border-white'
                      : 'border-black/15 hover:scale-105'
                  )}
                  style={{ backgroundColor: opt.hex }}
                />
              ))}
            </div>

            <p className="text-[11px] font-mono text-[#5B607A] truncate bg-white border border-[#E6E8F0] rounded-lg px-2.5 py-1.5">
              {publicUrl}
            </p>

            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-1.5">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => void handleDownloadQr()}
                disabled={generatingQr}
              >
                <Download className="w-3.5 h-3.5" />
                Download QR PNG
              </Button>

              <Button
                variant="outline"
                size="sm"
                onClick={() => void handleSaveQr()}
                disabled={!canSave || savingQr || savingStatus !== null || isBusy}
              >
                {qrDirty || !isPersisted ? (
                  <Save className="w-3.5 h-3.5 text-[#6558D9]" />
                ) : (
                  <Check className="w-3.5 h-3.5 text-[#35B99B]" />
                )}
                {savingQr
                  ? 'Saving QR...'
                  : isPersisted
                    ? qrDirty
                      ? 'Save QR Changes'
                      : 'QR Saved'
                    : 'Save Card & QR'}
              </Button>

              <Button variant="ghost" size="sm" onClick={() => void handleCopyLink()}>
                {copiedLink ? (
                  <Check className="w-3.5 h-3.5 text-[#35B99B]" />
                ) : (
                  <Copy className="w-3.5 h-3.5" />
                )}
                {copiedLink ? 'Copied' : 'Copy'}
              </Button>

              <Button variant="ghost" size="sm" onClick={() => void handleShareQr()}>
                <Share2 className="w-3.5 h-3.5" />
                Share
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
