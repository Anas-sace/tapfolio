import React, { useEffect, useRef, useState } from 'react';
import {
  Copy,
  Download,
  ExternalLink,
  FileDown,
  Globe,
  Mail,
  MapPin,
  Phone,
  QrCode,
  Share2,
  UserPlus,
  Check,
} from 'lucide-react';
import type { FullCardBundle } from '../types/tapfolio';
import { InteractiveCard3D } from './InteractiveCard3D';
import { CustomCardFace } from './CustomCardFace';
import { Button } from './ui/Button';
import { Dialog } from './ui/Dialog';
import {
  captureElementToPngDataUrl,
  convertImageUrlToPngDataUrl,
  downloadTwoSidedPdf,
  downloadVcfFile,
  generateQrCodeDataUrl,
  triggerDataUrlDownload,
} from '../lib/imageUtils';
import { getPublicCardUrl, normalizeUrl } from '../lib/utils';
import { CARD_TEMPLATES, DEFAULT_CONTACT_DATA } from '../lib/templates';
import { useToast } from './ui/Toast';

interface CardShowcasePanelProps {
  bundle: FullCardBundle;
  onOpenPublic?: (slug: string) => void;
  onSaveToWallet?: () => Promise<void>;
  isInWallet?: boolean;
  canSaveToWallet?: boolean;
  onRequireAuth?: () => void;
}

export function CardShowcasePanel({
  bundle,
  onOpenPublic,
  onSaveToWallet,
  isInWallet = false,
  canSaveToWallet = true,
  onRequireAuth,
}: CardShowcasePanelProps) {
  const { notify } = useToast();
  const [qrUrl, setQrUrl] = useState<string>(bundle.qrCode?.qrImageUrl || '');
  const [exporting, setExporting] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const exportFrontRef = useRef<HTMLDivElement | null>(null);
  const exportBackRef = useRef<HTMLDivElement | null>(null);

  const publicUrl = bundle.qrCode?.publicUrl || getPublicCardUrl(bundle.card.slug);
  const contact = bundle.design?.designData ?? DEFAULT_CONTACT_DATA;
  const fallbackTemplate = CARD_TEMPLATES[0];
  const frontDesign = bundle.design?.frontDesignData ?? fallbackTemplate.front;
  const backDesign = bundle.design?.backDesignData ?? fallbackTemplate.back;

  useEffect(() => {
    let active = true;
    if (!qrUrl) {
      void generateQrCodeDataUrl(publicUrl).then((url) => {
        if (active) setQrUrl(url);
      });
    }
    return () => {
      active = false;
    };
  }, [publicUrl, qrUrl]);

  const safeSlug = bundle.card.slug || 'tapfolio-card';

  const getFrontAndBackPng = async (): Promise<{ front: string; back: string | null }> => {
    if (bundle.card.creationType === 'existing_upload') {
      const front = bundle.frontSide?.imageUrl
        ? await convertImageUrlToPngDataUrl(bundle.frontSide.imageUrl)
        : '';
      const back = bundle.backSide?.imageUrl
        ? await convertImageUrlToPngDataUrl(bundle.backSide.imageUrl)
        : null;
      return { front, back };
    }
    const frontEl = exportFrontRef.current;
    const backEl = exportBackRef.current;
    if (!frontEl) throw new Error('Card render surface not ready');
    const front = await captureElementToPngDataUrl(frontEl);
    const back = backEl ? await captureElementToPngDataUrl(backEl) : null;
    return { front, back };
  };

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(publicUrl);
      setCopied(true);
      notify('Public card link copied', { variant: 'success' });
      setTimeout(() => setCopied(false), 2000);
    } catch {
      notify('Could not copy link automatically', { description: publicUrl, variant: 'info' });
    }
  };

  const handleShareCard = async () => {
    if (navigator.share) {
      try {
        await navigator.share({
          title: `${bundle.card.cardName} — Tapfolio`,
          text: `View ${bundle.card.ownerName || bundle.card.cardName}'s digital business card on Tapfolio`,
          url: publicUrl,
        });
        return;
      } catch {
        // Fallback to copy
      }
    }
    await handleCopyLink();
  };

  const handleShareQr = async () => {
    if (navigator.share && qrUrl) {
      try {
        const res = await fetch(qrUrl);
        const blob = await res.blob();
        const file = new File([blob], `${safeSlug}-qr.png`, { type: 'image/png' });
        if (navigator.canShare?.({ files: [file] })) {
          await navigator.share({
            title: `${bundle.card.cardName} QR Code`,
            files: [file],
            url: publicUrl,
          });
          return;
        }
      } catch {
        // Fallback below
      }
    }
    await handleShareCard();
  };

  const handleDownloadQrPng = () => {
    if (!qrUrl) return;
    triggerDataUrlDownload(qrUrl, `${safeSlug}-qr.png`);
    notify('QR code PNG downloaded', { variant: 'success' });
  };

  const handleDownloadSidePng = async (side: 'front' | 'back') => {
    setExporting(side);
    try {
      const { front, back } = await getFrontAndBackPng();
      const target = side === 'front' ? front : back;
      if (!target) {
        notify(`No ${side} side available to download`, { variant: 'info' });
        return;
      }
      triggerDataUrlDownload(target, `${safeSlug}-${side}.png`);
      notify(`${side === 'front' ? 'Front' : 'Back'} side PNG downloaded`, { variant: 'success' });
    } catch (err) {
      notify('Export failed', {
        description: err instanceof Error ? err.message : 'Unable to export PNG',
        variant: 'error',
      });
    } finally {
      setExporting(null);
    }
  };

  const handleDownloadPdf = async () => {
    setExporting('pdf');
    try {
      const { front, back } = await getFrontAndBackPng();
      if (!front) throw new Error('Front side image unavailable');
      await downloadTwoSidedPdf(front, back, `${safeSlug}-card.pdf`);
      notify('Two-sided card PDF downloaded', { variant: 'success' });
    } catch (err) {
      notify('PDF export failed', {
        description: err instanceof Error ? err.message : 'Unable to create PDF',
        variant: 'error',
      });
    } finally {
      setExporting(null);
    }
  };

  const hasContactInfo = Boolean(
    contact.phone ||
      contact.email ||
      contact.website ||
      contact.officeAddress ||
      contact.linkedinUrl ||
      contact.instagramUrl ||
      contact.facebookUrl ||
      contact.otherSocialLinks?.length
  );

  return (
    <div className="space-y-8">
      {/* Offscreen crisp export containers for custom cards */}
      {bundle.card.creationType === 'custom_design' && (() => {
        const frontVert = (frontDesign.orientation ?? 'horizontal') === 'vertical';
        const backVert =
          (backDesign.orientation ?? frontDesign.orientation ?? 'horizontal') === 'vertical';
        return (
          <div
            aria-hidden="true"
            className="fixed -left-[9999px] top-0 pointer-events-none opacity-100"
            style={{ width: 700 }}
          >
            <div
              ref={exportFrontRef}
              style={{ width: frontVert ? 400 : 700, height: frontVert ? 700 : 400 }}
            >
              <CustomCardFace
                side="front"
                contact={contact}
                front={frontDesign}
                back={backDesign}
                qrImageUrl={qrUrl}
                className="w-full h-full"
              />
            </div>
            <div
              ref={exportBackRef}
              style={{ width: backVert ? 400 : 700, height: backVert ? 700 : 400 }}
            >
              <CustomCardFace
                side="back"
                contact={contact}
                front={frontDesign}
                back={backDesign}
                qrImageUrl={qrUrl}
                className="w-full h-full"
              />
            </div>
          </div>
        );
      })()}

      {/* Interactive 3D Card */}
      <InteractiveCard3D bundle={bundle} />

      {/* Primary Action Strip */}
      <div className="flex flex-wrap items-center justify-center gap-2.5">
        {onSaveToWallet && (
          <Button
            variant={isInWallet ? 'outline' : 'mint'}
            size="md"
            onClick={() => {
              if (!canSaveToWallet && onRequireAuth) {
                onRequireAuth();
              } else {
                void onSaveToWallet();
              }
            }}
            disabled={isInWallet}
          >
            {isInWallet ? <Check className="w-4 h-4 text-[#35B99B]" /> : <UserPlus className="w-4 h-4" />}
            {isInWallet ? 'Saved in Wallet' : 'Add to My Wallet'}
          </Button>
        )}

        {hasContactInfo && (
          <Button
            variant="primary"
            size="md"
            onClick={() => downloadVcfFile(contact, bundle.card.cardName)}
          >
            <Download className="w-4 h-4" />
            Save Contact (VCF)
          </Button>
        )}

        <Button variant="outline" size="md" onClick={handleShareCard}>
          <Share2 className="w-4 h-4" />
          Share Card
        </Button>

        {onOpenPublic && bundle.card.status === 'published' && (
          <Button variant="ghost" size="md" onClick={() => onOpenPublic(bundle.card.slug)}>
            <ExternalLink className="w-4 h-4" />
            Open Public Page
          </Button>
        )}
      </div>

      {/* Clickable Contact Actions */}
      {hasContactInfo && (
        <div className="bg-white border border-[#E6E8F0] rounded-2xl p-5 sm:p-6">
          <h3 className="text-sm font-bold text-[#202234] mb-4">Direct Contact & Links</h3>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {contact.phone && (
              <a
                href={`tel:${contact.phone}`}
                className="flex items-center gap-3 p-3 rounded-xl border border-[#EEF0F6] hover:border-[#6558D9]/40 hover:bg-[#F8F9FC] transition-colors"
              >
                <div className="w-9 h-9 rounded-lg bg-[#6558D9]/10 text-[#6558D9] flex items-center justify-center shrink-0">
                  <Phone className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-[#5B607A]">Call</p>
                  <p className="text-sm font-semibold text-[#202234] truncate">{contact.phone}</p>
                </div>
              </a>
            )}
            {contact.email && (
              <a
                href={`mailto:${contact.email}`}
                className="flex items-center gap-3 p-3 rounded-xl border border-[#EEF0F6] hover:border-[#3285E8]/40 hover:bg-[#F8F9FC] transition-colors"
              >
                <div className="w-9 h-9 rounded-lg bg-[#3285E8]/10 text-[#3285E8] flex items-center justify-center shrink-0">
                  <Mail className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-[#5B607A]">Email</p>
                  <p className="text-sm font-semibold text-[#202234] truncate">{contact.email}</p>
                </div>
              </a>
            )}
            {contact.website && (
              <a
                href={normalizeUrl(contact.website)}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-3 p-3 rounded-xl border border-[#EEF0F6] hover:border-[#35B99B]/40 hover:bg-[#F8F9FC] transition-colors"
              >
                <div className="w-9 h-9 rounded-lg bg-[#35B99B]/10 text-[#35B99B] flex items-center justify-center shrink-0">
                  <Globe className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-[#5B607A]">Website</p>
                  <p className="text-sm font-semibold text-[#202234] truncate">
                    {contact.website.replace(/^https?:\/\//i, '')}
                  </p>
                </div>
              </a>
            )}
            {contact.officeAddress && (
              <div className="flex items-center gap-3 p-3 rounded-xl border border-[#EEF0F6]">
                <div className="w-9 h-9 rounded-lg bg-[#FF9852]/15 text-[#D96A21] flex items-center justify-center shrink-0">
                  <MapPin className="w-4 h-4" />
                </div>
                <div className="min-w-0">
                  <p className="text-xs text-[#5B607A]">Office</p>
                  <p className="text-sm font-semibold text-[#202234] truncate">{contact.officeAddress}</p>
                </div>
              </div>
            )}
          </div>

          {(contact.linkedinUrl ||
            contact.instagramUrl ||
            contact.facebookUrl ||
            (contact.otherSocialLinks && contact.otherSocialLinks.length > 0)) && (
            <div className="mt-4 pt-4 border-t border-[#EEF0F6] flex flex-wrap gap-2">
              {contact.linkedinUrl && (
                <a
                  href={normalizeUrl(contact.linkedinUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#F4F5FA] hover:bg-[#EAEBF5] text-[#202234] transition-colors"
                >
                  Open LinkedIn
                </a>
              )}
              {contact.instagramUrl && (
                <a
                  href={normalizeUrl(contact.instagramUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#F4F5FA] hover:bg-[#EAEBF5] text-[#202234] transition-colors"
                >
                  Open Instagram
                </a>
              )}
              {contact.facebookUrl && (
                <a
                  href={normalizeUrl(contact.facebookUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#F4F5FA] hover:bg-[#EAEBF5] text-[#202234] transition-colors"
                >
                  Open Facebook
                </a>
              )}
              {contact.otherSocialLinks?.map((s, idx) =>
                s.url ? (
                  <a
                    key={idx}
                    href={normalizeUrl(s.url)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#F4F5FA] hover:bg-[#EAEBF5] text-[#202234] transition-colors"
                  >
                    {s.label || 'Visit Link'}
                  </a>
                ) : null
              )}
            </div>
          )}
        </div>
      )}

      {/* QR Code & Export Section */}
      <div className="bg-white border border-[#E6E8F0] rounded-2xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row items-center gap-6">
          <div className="p-3 bg-white border border-[#E6E8F0] rounded-2xl shrink-0">
            {qrUrl ? (
              <img src={qrUrl} alt={`QR code for ${bundle.card.cardName}`} className="w-36 h-36 object-contain" />
            ) : (
              <div className="w-36 h-36 flex items-center justify-center text-[#5B607A]">
                <QrCode className="w-8 h-8" />
              </div>
            )}
          </div>

          <div className="flex-1 min-w-0 text-center sm:text-left space-y-3">
            <div>
              <h3 className="text-sm font-bold text-[#202234]">Card QR Code & Downloads</h3>
              <p className="text-xs text-[#5B607A] mt-0.5 font-mono truncate">{publicUrl}</p>
            </div>

            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
              <Button variant="outline" size="sm" onClick={handleDownloadQrPng} disabled={!qrUrl}>
                <Download className="w-3.5 h-3.5" />
                Download QR PNG
              </Button>
              <Button variant="outline" size="sm" onClick={handleShareQr}>
                <Share2 className="w-3.5 h-3.5" />
                Share QR
              </Button>
              <Button variant="outline" size="sm" onClick={handleCopyLink}>
                {copied ? <Check className="w-3.5 h-3.5 text-[#35B99B]" /> : <Copy className="w-3.5 h-3.5" />}
                {copied ? 'Copied' : 'Copy Public Link'}
              </Button>
            </div>

            <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 pt-1">
              <Button
                variant="secondary"
                size="sm"
                onClick={() => handleDownloadSidePng('front')}
                disabled={exporting !== null}
              >
                <FileDown className="w-3.5 h-3.5" />
                {exporting === 'front' ? 'Exporting...' : 'Front PNG'}
              </Button>
              {(bundle.card.creationType === 'custom_design' || bundle.backSide?.imageUrl) && (
                <Button
                  variant="secondary"
                  size="sm"
                  onClick={() => handleDownloadSidePng('back')}
                  disabled={exporting !== null}
                >
                  <FileDown className="w-3.5 h-3.5" />
                  {exporting === 'back' ? 'Exporting...' : 'Back PNG'}
                </Button>
              )}
              <Button
                variant="primary"
                size="sm"
                onClick={handleDownloadPdf}
                disabled={exporting !== null}
              >
                <FileDown className="w-3.5 h-3.5" />
                {exporting === 'pdf' ? 'Generating PDF...' : 'Download PDF'}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

interface CardDetailModalProps {
  bundle: FullCardBundle | null;
  open: boolean;
  onClose: () => void;
  onOpenPublic?: (slug: string) => void;
  onSaveToWallet?: () => Promise<void>;
  isInWallet?: boolean;
}

export function CardDetailModal({
  bundle,
  open,
  onClose,
  onOpenPublic,
  onSaveToWallet,
  isInWallet,
}: CardDetailModalProps) {
  if (!bundle) return null;

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title={bundle.card.cardName}
      description={[
        bundle.card.creationType === 'existing_upload' ? 'Physical Card Upload' : 'Custom Card Design',
        bundle.card.status === 'published' ? 'Published' : bundle.card.status === 'draft' ? 'Draft' : 'Unpublished',
      ].join(' · ')}
      maxWidthClass="max-w-3xl"
    >
      <CardShowcasePanel
        bundle={bundle}
        onOpenPublic={onOpenPublic}
        onSaveToWallet={onSaveToWallet}
        isInWallet={isInWallet}
      />
    </Dialog>
  );
}
