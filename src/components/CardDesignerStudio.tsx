import React, { useState } from 'react';
import {
  ArrowLeft,
  Check,
  Plus,
  Trash2,
  Upload,
  AlignLeft,
  AlignCenter,
  AlignRight,
  RectangleHorizontal,
  RectangleVertical,
} from 'lucide-react';
import { Button } from './ui/Button';
import { InteractiveCard3D } from './InteractiveCard3D';
import { CardStageSaveAndQrPanel } from './CardStageSaveAndQrPanel';
import { CARD_TEMPLATES, DEFAULT_CONTACT_DATA } from '../lib/templates';
import { processCompactAsset } from '../lib/imageUtils';
import { ensureCardQrCode, saveCustomDesignedCard } from '../lib/cardService';
import { cn, generateCardSlug, getPublicCardUrl } from '../lib/utils';
import type {
  BackDesignConfig,
  BusinessCard,
  CardContactData,
  CardFontFamily,
  CardPatternStyle,
  CardStatus,
  FrontDesignConfig,
  FullCardBundle,
} from '../types/tapfolio';
import { useAuth } from '../context/AuthContext';
import { useToast } from './ui/Toast';

interface CardDesignerStudioProps {
  existingBundle?: FullCardBundle | null;
  onBack: () => void;
  onSaved: (cardId: string) => void;
}

const FONT_OPTIONS: CardFontFamily[] = [
  'Plus Jakarta Sans',
  'DM Sans',
  'Playfair Display',
  'Cormorant Garamond',
  'Bricolage Grotesque',
  'JetBrains Mono',
];

const PATTERN_OPTIONS: { id: CardPatternStyle; label: string }[] = [
  { id: 'clean', label: 'Clean' },
  { id: 'duotone', label: 'Duotone' },
  { id: 'grid', label: 'Grid' },
  { id: 'diagonal', label: 'Diagonal' },
  { id: 'orbit', label: 'Orbit' },
];

export function CardDesignerStudio({
  existingBundle,
  onBack,
  onSaved,
}: CardDesignerStudioProps) {
  const { user, profile } = useAuth();
  const { notify } = useToast();
  const isEdit = Boolean(existingBundle);

  const defaultPreset = CARD_TEMPLATES[0];

  const [activeTab, setActiveTab] = useState<'templates' | 'details' | 'style' | 'back'>(
    isEdit ? 'details' : 'templates'
  );
  const [previewSide, setPreviewSide] = useState<'front' | 'back'>('front');

  const [cardName, setCardName] = useState(
    existingBundle?.card.cardName || 'My Digital Card'
  );
  const [templateId, setTemplateId] = useState(
    existingBundle?.design?.templateId || defaultPreset.id
  );
  const [contact, setContact] = useState<CardContactData>(() => {
    if (existingBundle?.design?.designData) {
      return {
        ...DEFAULT_CONTACT_DATA,
        ...existingBundle.design.designData,
      };
    }
    return {
      ...DEFAULT_CONTACT_DATA,
      fullName: profile?.fullName || user?.displayName || '',
      email: profile?.email || user?.email || '',
    };
  });

  const [frontDesign, setFrontDesign] = useState<FrontDesignConfig>(
    existingBundle?.design?.frontDesignData || defaultPreset.front
  );
  const [backDesign, setBackDesign] = useState<BackDesignConfig>(
    existingBundle?.design?.backDesignData || defaultPreset.back
  );

  const [savingStatus, setSavingStatus] = useState<CardStatus | null>(null);
  const [cardId] = useState<string>(
    () => existingBundle?.card.id || generateCardSlug(existingBundle?.card.cardName || 'card')
  );
  const [persistedId, setPersistedId] = useState<string | null>(existingBundle?.card.id || null);
  const [lastSavedStatus, setLastSavedStatus] = useState<CardStatus | null>(
    existingBundle?.card.status || null
  );
  const [qrDataUrl, setQrDataUrl] = useState<string>(
    existingBundle?.qrCode?.qrImageUrl || ''
  );

  const applyTemplate = (id: string) => {
    const preset = CARD_TEMPLATES.find((t) => t.id === id);
    if (!preset) return;
    setTemplateId(preset.id);
    setFrontDesign({ ...preset.front });
    setBackDesign({ ...preset.back });
  };

  const handleUploadAsset = async (
    target: 'profilePhoto' | 'companyLogo',
    file: File
  ) => {
    try {
      const dataUrl = await processCompactAsset(file, 480, 180000);
      setContact((prev) => ({ ...prev, [target]: dataUrl }));
      notify(target === 'profilePhoto' ? 'Profile photo updated' : 'Company logo updated', {
        variant: 'success',
      });
    } catch (err) {
      notify('Image upload failed', {
        description: err instanceof Error ? err.message : 'Try a smaller image.',
        variant: 'error',
      });
    }
  };

  const handleSave = async (status: CardStatus, stayOnStage = false) => {
    if (!user) return;
    if (!cardName.trim()) {
      notify('Please name your card', { variant: 'error' });
      return;
    }
    if (!contact.fullName.trim()) {
      notify('Please enter your full name in Card Details', { variant: 'error' });
      setActiveTab('details');
      return;
    }

    setSavingStatus(status);
    try {
      const effectiveIsEdit = Boolean(existingBundle || persistedId);
      await saveCustomDesignedCard({
        cardId,
        userId: user.uid,
        cardName: cardName.trim(),
        status,
        isEdit: effectiveIsEdit,
        templateId,
        contactData: contact,
        frontDesign,
        backDesign,
        qrImageUrl: qrDataUrl || undefined,
      });
      setPersistedId(cardId);
      setLastSavedStatus(status);
      notify(
        status === 'published' ? 'Custom card & QR saved' : 'Design & QR saved as draft',
        { variant: 'success' }
      );
      if (!stayOnStage) {
        onSaved(cardId);
      }
    } catch (err) {
      notify('Could not save design', {
        description: err instanceof Error ? err.message : 'Please try again.',
        variant: 'error',
      });
    } finally {
      setSavingStatus(null);
    }
  };

  const previewCard: BusinessCard = {
    id: cardId,
    userId: user?.uid || 'preview',
    cardName: cardName || 'Custom Card',
    creationType: 'custom_design',
    slug: existingBundle?.card.slug || cardId,
    status: lastSavedStatus || existingBundle?.card.status || 'draft',
    ownerName: contact.fullName,
    companyName: contact.companyName,
    designation: contact.designation,
    hasBackSide: true,
  };

  const previewBundle: FullCardBundle = {
    card: previewCard,
    design: {
      cardId: previewCard.id,
      userId: previewCard.userId,
      templateId,
      designData: contact,
      frontDesignData: frontDesign,
      backDesignData: backDesign,
    },
    qrCode: qrDataUrl
      ? {
          cardId,
          userId: previewCard.userId,
          publicUrl: getPublicCardUrl(cardId),
          qrImageUrl: qrDataUrl,
        }
      : existingBundle?.qrCode || null,
  };

  return (
    <div className="space-y-6">
      {/* Top Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" onClick={onBack}>
            <ArrowLeft className="w-4 h-4" />
            Back
          </Button>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#202234]">
              {isEdit ? 'Edit Custom Card Design' : 'Custom Card Studio'}
            </h1>
            <p className="text-xs sm:text-sm text-[#5B607A]">
              Customize front and back sides with live interactive 3D preview.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="md"
            onClick={() => handleSave('draft')}
            disabled={savingStatus !== null}
          >
            {savingStatus === 'draft' ? 'Saving...' : 'Save Draft'}
          </Button>
          <Button
            variant="primary"
            size="md"
            onClick={() => handleSave('published')}
            disabled={savingStatus !== null}
          >
            <Check className="w-4 h-4" />
            {savingStatus === 'published' ? 'Publishing...' : 'Publish Card'}
          </Button>
        </div>
      </div>

      {/* Studio Split Workspace */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Control Panel */}
        <div className="lg:col-span-6 bg-white border border-[#E6E8F0] rounded-2xl overflow-hidden">
          {/* Segmented Section Tabs */}
          <div className="p-2 border-b border-[#EEF0F6] bg-[#F8F9FC] flex flex-wrap gap-1">
            {(
              [
                { id: 'templates', label: 'Templates' },
                { id: 'details', label: 'Details' },
                { id: 'style', label: 'Style & Layout' },
                { id: 'back', label: 'Back Side' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setActiveTab(tab.id);
                  setPreviewSide(tab.id === 'back' ? 'back' : 'front');
                }}
                className={cn(
                  'px-3.5 py-2 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap',
                  activeTab === tab.id
                    ? 'bg-white text-[#6558D9] shadow-sm'
                    : 'text-[#5B607A] hover:text-[#202234]'
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="p-5 sm:p-6 space-y-5 max-h-[680px] overflow-y-auto">
            {/* Card Name always visible at top */}
            <div>
              <label className="block text-xs font-semibold text-[#202234] mb-1.5">
                Card Label (Internal Name)
              </label>
              <input
                type="text"
                value={cardName}
                onChange={(e) => setCardName(e.target.value)}
                placeholder="e.g., Design Director Card"
                maxLength={120}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E5F0] bg-[#F8F9FC] text-sm focus:outline-none focus:ring-2 focus:ring-[#6558D9]/30 focus:bg-white"
              />
            </div>

            {activeTab === 'templates' && (
              <div className="space-y-3">
                <p className="text-xs text-[#5B607A]">
                  Select a curated layout preset, then customize every color, font, and detail.
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {CARD_TEMPLATES.map((tpl) => {
                    const selected = templateId === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        type="button"
                        onClick={() => applyTemplate(tpl.id)}
                        className={cn(
                          'text-left rounded-2xl border p-3.5 transition-all cursor-pointer',
                          selected
                            ? 'border-[#6558D9] ring-2 ring-[#6558D9]/20 bg-[#F8F7FF]'
                            : 'border-[#E6E8F0] hover:border-[#C9CFE3] bg-white'
                        )}
                      >
                        <div
                          className="h-14 rounded-xl mb-3 flex items-center justify-between px-3 border border-black/5"
                          style={{ backgroundColor: tpl.front.backgroundColor }}
                        >
                          <span
                            className="text-xs font-bold truncate"
                            style={{
                              color: tpl.front.textColor,
                              fontFamily: `'${tpl.front.fontFamily}', sans-serif`,
                            }}
                          >
                            {tpl.name}
                          </span>
                          <span
                            className="w-4 h-4 rounded-full shrink-0"
                            style={{ backgroundColor: tpl.front.accentColor }}
                          />
                        </div>
                        <p className="text-xs font-bold text-[#202234]">{tpl.name}</p>
                        <p className="text-[11px] text-[#5B607A] mt-0.5">
                          {tpl.category} · {tpl.description}
                        </p>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {activeTab === 'details' && (
              <div className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#202234] mb-1">
                      Full Name *
                    </label>
                    <input
                      type="text"
                      value={contact.fullName}
                      onChange={(e) => setContact({ ...contact, fullName: e.target.value })}
                      placeholder="Alex Rivera"
                      className="w-full px-3 py-2 rounded-xl border border-[#E2E5F0] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#202234] mb-1">
                      Designation
                    </label>
                    <input
                      type="text"
                      value={contact.designation}
                      onChange={(e) => setContact({ ...contact, designation: e.target.value })}
                      placeholder="Product Architect"
                      className="w-full px-3 py-2 rounded-xl border border-[#E2E5F0] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#202234] mb-1">
                      Company Name
                    </label>
                    <input
                      type="text"
                      value={contact.companyName}
                      onChange={(e) => setContact({ ...contact, companyName: e.target.value })}
                      placeholder="Northstar Studio"
                      className="w-full px-3 py-2 rounded-xl border border-[#E2E5F0] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#202234] mb-1">
                      Phone Number
                    </label>
                    <input
                      type="tel"
                      value={contact.phone}
                      onChange={(e) => setContact({ ...contact, phone: e.target.value })}
                      placeholder="+1 (415) 555-0192"
                      className="w-full px-3 py-2 rounded-xl border border-[#E2E5F0] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#202234] mb-1">
                      Email Address
                    </label>
                    <input
                      type="email"
                      value={contact.email}
                      onChange={(e) => setContact({ ...contact, email: e.target.value })}
                      placeholder="alex@studio.co"
                      className="w-full px-3 py-2 rounded-xl border border-[#E2E5F0] text-sm"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-[#202234] mb-1">
                      Website
                    </label>
                    <input
                      type="url"
                      value={contact.website}
                      onChange={(e) => setContact({ ...contact, website: e.target.value })}
                      placeholder="https://northstar.studio"
                      className="w-full px-3 py-2 rounded-xl border border-[#E2E5F0] text-sm"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#202234] mb-1">
                    Office Address
                  </label>
                  <input
                    type="text"
                    value={contact.officeAddress}
                    onChange={(e) => setContact({ ...contact, officeAddress: e.target.value })}
                    placeholder="548 Market St, San Francisco, CA"
                    className="w-full px-3 py-2 rounded-xl border border-[#E2E5F0] text-sm"
                  />
                </div>

                {/* Profile Photo & Company Logo */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                  <div className="border border-[#E6E8F0] rounded-xl p-3 space-y-2">
                    <p className="text-xs font-semibold text-[#202234]">Profile Photograph</p>
                    <div className="flex items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F4F5FA] hover:bg-[#EAEBF5] text-xs font-medium cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        Upload
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleUploadAsset('profilePhoto', f);
                          }}
                        />
                      </label>
                      {contact.profilePhoto && (
                        <button
                          type="button"
                          onClick={() => setContact({ ...contact, profilePhoto: '' })}
                          className="text-xs text-red-600 hover:underline cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="border border-[#E6E8F0] rounded-xl p-3 space-y-2">
                    <p className="text-xs font-semibold text-[#202234]">Company Logo</p>
                    <div className="flex items-center gap-2">
                      <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#F4F5FA] hover:bg-[#EAEBF5] text-xs font-medium cursor-pointer">
                        <Upload className="w-3.5 h-3.5" />
                        Upload
                        <input
                          type="file"
                          accept="image/*"
                          className="hidden"
                          onChange={(e) => {
                            const f = e.target.files?.[0];
                            if (f) void handleUploadAsset('companyLogo', f);
                          }}
                        />
                      </label>
                      {contact.companyLogo && (
                        <button
                          type="button"
                          onClick={() => setContact({ ...contact, companyLogo: '' })}
                          className="text-xs text-red-600 hover:underline cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                </div>

                {/* Social Links */}
                <div className="space-y-2.5 pt-2 border-t border-[#EEF0F6]">
                  <p className="text-xs font-bold text-[#202234]">Social Profiles</p>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                    <input
                      type="url"
                      placeholder="LinkedIn URL"
                      value={contact.linkedinUrl}
                      onChange={(e) => setContact({ ...contact, linkedinUrl: e.target.value })}
                      className="px-3 py-2 rounded-xl border border-[#E2E5F0] text-xs"
                    />
                    <input
                      type="url"
                      placeholder="Instagram URL"
                      value={contact.instagramUrl}
                      onChange={(e) => setContact({ ...contact, instagramUrl: e.target.value })}
                      className="px-3 py-2 rounded-xl border border-[#E2E5F0] text-xs"
                    />
                    <input
                      type="url"
                      placeholder="Facebook URL"
                      value={contact.facebookUrl}
                      onChange={(e) => setContact({ ...contact, facebookUrl: e.target.value })}
                      className="px-3 py-2 rounded-xl border border-[#E2E5F0] text-xs"
                    />
                  </div>

                  {contact.otherSocialLinks.map((link, idx) => (
                    <div key={idx} className="flex items-center gap-2">
                      <input
                        type="text"
                        placeholder="Platform (e.g., X, Behance)"
                        value={link.label}
                        onChange={(e) => {
                          const next = [...contact.otherSocialLinks];
                          next[idx] = { ...next[idx], label: e.target.value };
                          setContact({ ...contact, otherSocialLinks: next });
                        }}
                        className="w-1/3 px-3 py-2 rounded-xl border border-[#E2E5F0] text-xs"
                      />
                      <input
                        type="url"
                        placeholder="https://..."
                        value={link.url}
                        onChange={(e) => {
                          const next = [...contact.otherSocialLinks];
                          next[idx] = { ...next[idx], url: e.target.value };
                          setContact({ ...contact, otherSocialLinks: next });
                        }}
                        className="flex-1 px-3 py-2 rounded-xl border border-[#E2E5F0] text-xs"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const next = contact.otherSocialLinks.filter((_, i) => i !== idx);
                          setContact({ ...contact, otherSocialLinks: next });
                        }}
                        className="p-2 text-red-500 hover:bg-red-50 rounded-lg cursor-pointer"
                        aria-label="Remove link"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}

                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() =>
                      setContact({
                        ...contact,
                        otherSocialLinks: [...contact.otherSocialLinks, { label: '', url: '' }],
                      })
                    }
                  >
                    <Plus className="w-3.5 h-3.5" />
                    Add Other Social Link
                  </Button>
                </div>
              </div>
            )}

            {activeTab === 'style' && (
              <div className="space-y-5">
                {/* Front Card Orientation */}
                <div>
                  <label className="block text-xs font-semibold text-[#202234] mb-1.5">
                    Front Side Orientation
                  </label>
                  <div className="inline-flex items-center gap-1 p-1 bg-[#F4F5FA] border border-[#E6E8F0] rounded-xl">
                    <button
                      type="button"
                      onClick={() =>
                        setFrontDesign({ ...frontDesign, orientation: 'horizontal' })
                      }
                      className={cn(
                        'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all whitespace-nowrap',
                        (frontDesign.orientation ?? 'horizontal') === 'horizontal'
                          ? 'bg-white text-[#6558D9] shadow-sm'
                          : 'text-[#5B607A] hover:text-[#202234]'
                      )}
                    >
                      <RectangleHorizontal className="w-3.5 h-3.5" />
                      Horizontal
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setFrontDesign({ ...frontDesign, orientation: 'vertical' })
                      }
                      className={cn(
                        'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all whitespace-nowrap',
                        frontDesign.orientation === 'vertical'
                          ? 'bg-white text-[#6558D9] shadow-sm'
                          : 'text-[#5B607A] hover:text-[#202234]'
                      )}
                    >
                      <RectangleVertical className="w-3.5 h-3.5" />
                      Vertical
                    </button>
                  </div>
                </div>

                {/* Colors */}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <label className="space-y-1 text-xs font-medium text-[#202234]">
                    <span>Background</span>
                    <input
                      type="color"
                      value={frontDesign.backgroundColor}
                      onChange={(e) =>
                        setFrontDesign({ ...frontDesign, backgroundColor: e.target.value })
                      }
                      className="w-full h-10 rounded-xl border border-[#E2E5F0] cursor-pointer p-1 bg-white"
                    />
                  </label>
                  <label className="space-y-1 text-xs font-medium text-[#202234]">
                    <span>Accent</span>
                    <input
                      type="color"
                      value={frontDesign.accentColor}
                      onChange={(e) =>
                        setFrontDesign({ ...frontDesign, accentColor: e.target.value })
                      }
                      className="w-full h-10 rounded-xl border border-[#E2E5F0] cursor-pointer p-1 bg-white"
                    />
                  </label>
                  <label className="space-y-1 text-xs font-medium text-[#202234]">
                    <span>Primary Text</span>
                    <input
                      type="color"
                      value={frontDesign.textColor}
                      onChange={(e) =>
                        setFrontDesign({ ...frontDesign, textColor: e.target.value })
                      }
                      className="w-full h-10 rounded-xl border border-[#E2E5F0] cursor-pointer p-1 bg-white"
                    />
                  </label>
                  <label className="space-y-1 text-xs font-medium text-[#202234]">
                    <span>Secondary Text</span>
                    <input
                      type="color"
                      value={frontDesign.mutedTextColor}
                      onChange={(e) =>
                        setFrontDesign({ ...frontDesign, mutedTextColor: e.target.value })
                      }
                      className="w-full h-10 rounded-xl border border-[#E2E5F0] cursor-pointer p-1 bg-white"
                    />
                  </label>
                </div>

                {/* Font & Pattern */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#202234] mb-1">
                      Typography
                    </label>
                    <select
                      value={frontDesign.fontFamily}
                      onChange={(e) =>
                        setFrontDesign({
                          ...frontDesign,
                          fontFamily: e.target.value as CardFontFamily,
                        })
                      }
                      className="w-full px-3 py-2.5 rounded-xl border border-[#E2E5F0] text-sm bg-white"
                    >
                      {FONT_OPTIONS.map((f) => (
                        <option key={f} value={f}>
                          {f}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#202234] mb-1">
                      Background Pattern
                    </label>
                    <select
                      value={frontDesign.patternStyle}
                      onChange={(e) =>
                        setFrontDesign({
                          ...frontDesign,
                          patternStyle: e.target.value as CardPatternStyle,
                        })
                      }
                      className="w-full px-3 py-2.5 rounded-xl border border-[#E2E5F0] text-sm bg-white"
                    >
                      {PATTERN_OPTIONS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Alignment & Logo Position */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#202234] mb-1">
                      Text Alignment
                    </label>
                    <div className="flex items-center gap-1 p-1 bg-[#F4F5FA] rounded-xl">
                      {(
                        [
                          { id: 'left', icon: AlignLeft },
                          { id: 'center', icon: AlignCenter },
                          { id: 'right', icon: AlignRight },
                        ] as const
                      ).map(({ id, icon: Icon }) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setFrontDesign({ ...frontDesign, textAlign: id })}
                          className={cn(
                            'flex-1 py-1.5 rounded-lg flex items-center justify-center cursor-pointer transition-colors',
                            frontDesign.textAlign === id
                              ? 'bg-white text-[#6558D9] shadow-sm'
                              : 'text-[#5B607A]'
                          )}
                          aria-label={`Align ${id}`}
                        >
                          <Icon className="w-4 h-4" />
                        </button>
                      ))}
                    </div>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#202234] mb-1">
                      Logo Placement
                    </label>
                    <select
                      value={frontDesign.logoAlign}
                      onChange={(e) =>
                        setFrontDesign({
                          ...frontDesign,
                          logoAlign: e.target.value as FrontDesignConfig['logoAlign'],
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-[#E2E5F0] text-sm bg-white"
                    >
                      <option value="top-left">Top Left</option>
                      <option value="top-center">Top Center</option>
                      <option value="top-right">Top Right</option>
                    </select>
                  </div>
                </div>

                {/* Size & Position Sliders */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
                  <label className="space-y-1">
                    <div className="flex justify-between font-medium">
                      <span>Name Size</span>
                      <span className="tabular-nums text-[#5B607A]">{frontDesign.nameSize}px</span>
                    </div>
                    <input
                      type="range"
                      min={16}
                      max={30}
                      value={frontDesign.nameSize}
                      onChange={(e) =>
                        setFrontDesign({ ...frontDesign, nameSize: Number(e.target.value) })
                      }
                      className="w-full accent-[#6558D9]"
                    />
                  </label>
                  <label className="space-y-1">
                    <div className="flex justify-between font-medium">
                      <span>Contact Font Size</span>
                      <span className="tabular-nums text-[#5B607A]">{frontDesign.bodySize}px</span>
                    </div>
                    <input
                      type="range"
                      min={10}
                      max={15}
                      value={frontDesign.bodySize}
                      onChange={(e) =>
                        setFrontDesign({ ...frontDesign, bodySize: Number(e.target.value) })
                      }
                      className="w-full accent-[#6558D9]"
                    />
                  </label>
                  <label className="space-y-1">
                    <div className="flex justify-between font-medium">
                      <span>Name Vertical Offset</span>
                      <span className="tabular-nums text-[#5B607A]">{frontDesign.nameOffsetY}px</span>
                    </div>
                    <input
                      type="range"
                      min={-16}
                      max={16}
                      value={frontDesign.nameOffsetY}
                      onChange={(e) =>
                        setFrontDesign({ ...frontDesign, nameOffsetY: Number(e.target.value) })
                      }
                      className="w-full accent-[#6558D9]"
                    />
                  </label>
                  <label className="space-y-1">
                    <div className="flex justify-between font-medium">
                      <span>Logo Scale</span>
                      <span className="tabular-nums text-[#5B607A]">
                        {Math.round(frontDesign.logoScale * 100)}%
                      </span>
                    </div>
                    <input
                      type="range"
                      min={60}
                      max={140}
                      value={Math.round(frontDesign.logoScale * 100)}
                      onChange={(e) =>
                        setFrontDesign({
                          ...frontDesign,
                          logoScale: Number(e.target.value) / 100,
                        })
                      }
                      className="w-full accent-[#6558D9]"
                    />
                  </label>
                </div>

                {/* Element Visibility Toggles */}
                <div className="grid grid-cols-2 gap-2.5 pt-2 border-t border-[#EEF0F6]">
                  {(
                    [
                      { key: 'showAvatar', label: 'Show Profile Photo' },
                      { key: 'showLogo', label: 'Show Company Logo' },
                      { key: 'showAddress', label: 'Show Office Address' },
                      { key: 'showSocials', label: 'Show Social Summary' },
                    ] as const
                  ).map(({ key, label }) => (
                    <label
                      key={key}
                      className="flex items-center gap-2 text-xs font-medium text-[#202234] cursor-pointer p-2 rounded-xl hover:bg-[#F8F9FC]"
                    >
                      <input
                        type="checkbox"
                        checked={frontDesign[key]}
                        onChange={(e) =>
                          setFrontDesign({ ...frontDesign, [key]: e.target.checked })
                        }
                        className="rounded accent-[#6558D9]"
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            {activeTab === 'back' && (
              <div className="space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[#202234] mb-1.5">
                    Back Side Orientation
                  </label>
                  <div className="inline-flex items-center gap-1 p-1 bg-[#F4F5FA] border border-[#E6E8F0] rounded-xl">
                    <button
                      type="button"
                      onClick={() =>
                        setBackDesign({ ...backDesign, orientation: 'horizontal' })
                      }
                      className={cn(
                        'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all whitespace-nowrap',
                        (backDesign.orientation ?? frontDesign.orientation ?? 'horizontal') ===
                          'horizontal'
                          ? 'bg-white text-[#6558D9] shadow-sm'
                          : 'text-[#5B607A] hover:text-[#202234]'
                      )}
                    >
                      <RectangleHorizontal className="w-3.5 h-3.5" />
                      Horizontal
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setBackDesign({ ...backDesign, orientation: 'vertical' })
                      }
                      className={cn(
                        'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer transition-all whitespace-nowrap',
                        (backDesign.orientation ?? frontDesign.orientation ?? 'horizontal') ===
                          'vertical'
                          ? 'bg-white text-[#6558D9] shadow-sm'
                          : 'text-[#5B607A] hover:text-[#202234]'
                      )}
                    >
                      <RectangleVertical className="w-3.5 h-3.5" />
                      Vertical
                    </button>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#202234] mb-1">
                    Back Headline
                  </label>
                  <input
                    type="text"
                    value={backDesign.headline}
                    onChange={(e) => setBackDesign({ ...backDesign, headline: e.target.value })}
                    placeholder="Let’s connect."
                    className="w-full px-3 py-2 rounded-xl border border-[#E2E5F0] text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#202234] mb-1">
                    Back Subtitle
                  </label>
                  <input
                    type="text"
                    value={backDesign.subtext}
                    onChange={(e) => setBackDesign({ ...backDesign, subtext: e.target.value })}
                    placeholder="Scan to save my digital card."
                    className="w-full px-3 py-2 rounded-xl border border-[#E2E5F0] text-sm"
                  />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <label className="space-y-1 text-xs font-medium">
                    <span>Background</span>
                    <input
                      type="color"
                      value={backDesign.backgroundColor}
                      onChange={(e) =>
                        setBackDesign({ ...backDesign, backgroundColor: e.target.value })
                      }
                      className="w-full h-10 rounded-xl border border-[#E2E5F0] cursor-pointer p-1 bg-white"
                    />
                  </label>
                  <label className="space-y-1 text-xs font-medium">
                    <span>Accent</span>
                    <input
                      type="color"
                      value={backDesign.accentColor}
                      onChange={(e) =>
                        setBackDesign({ ...backDesign, accentColor: e.target.value })
                      }
                      className="w-full h-10 rounded-xl border border-[#E2E5F0] cursor-pointer p-1 bg-white"
                    />
                  </label>
                  <label className="space-y-1 text-xs font-medium">
                    <span>Primary Text</span>
                    <input
                      type="color"
                      value={backDesign.textColor}
                      onChange={(e) =>
                        setBackDesign({ ...backDesign, textColor: e.target.value })
                      }
                      className="w-full h-10 rounded-xl border border-[#E2E5F0] cursor-pointer p-1 bg-white"
                    />
                  </label>
                  <label className="space-y-1 text-xs font-medium">
                    <span>Muted Text</span>
                    <input
                      type="color"
                      value={backDesign.mutedTextColor}
                      onChange={(e) =>
                        setBackDesign({ ...backDesign, mutedTextColor: e.target.value })
                      }
                      className="w-full h-10 rounded-xl border border-[#E2E5F0] cursor-pointer p-1 bg-white"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-semibold text-[#202234] mb-1">
                      Back Pattern
                    </label>
                    <select
                      value={backDesign.patternStyle}
                      onChange={(e) =>
                        setBackDesign({
                          ...backDesign,
                          patternStyle: e.target.value as CardPatternStyle,
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl border border-[#E2E5F0] text-sm bg-white"
                    >
                      {PATTERN_OPTIONS.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#202234] mb-1">
                      Alignment
                    </label>
                    <div className="flex items-center gap-1 p-1 bg-[#F4F5FA] rounded-xl">
                      {(
                        [
                          { id: 'left', icon: AlignLeft },
                          { id: 'center', icon: AlignCenter },
                          { id: 'right', icon: AlignRight },
                        ] as const
                      ).map(({ id, icon: Icon }) => (
                        <button
                          key={id}
                          type="button"
                          onClick={() => setBackDesign({ ...backDesign, textAlign: id })}
                          className={cn(
                            'flex-1 py-1.5 rounded-lg flex items-center justify-center cursor-pointer',
                            backDesign.textAlign === id
                              ? 'bg-white text-[#6558D9] shadow-sm'
                              : 'text-[#5B607A]'
                          )}
                        >
                          <Icon className="w-4 h-4" />
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 pt-2 border-t border-[#EEF0F6]">
                  {(
                    [
                      { key: 'showLogo', label: 'Show Logo' },
                      { key: 'showQrCode', label: 'Embed QR on back' },
                      { key: 'showWebsite', label: 'Show Website' },
                    ] as const
                  ).map(({ key, label }) => (
                    <label
                      key={key}
                      className="flex items-center gap-2 text-xs font-medium cursor-pointer p-2 rounded-xl hover:bg-[#F8F9FC]"
                    >
                      <input
                        type="checkbox"
                        checked={backDesign[key]}
                        onChange={(e) =>
                          setBackDesign({ ...backDesign, [key]: e.target.checked })
                        }
                        className="rounded accent-[#6558D9]"
                      />
                      <span>{label}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Live Interactive 3D Preview */}
        <div className="lg:col-span-6 lg:sticky lg:top-6 bg-white border border-[#E6E8F0] rounded-2xl p-6 sm:p-8 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#202234]">Live 3D Preview</h2>
            <span className="text-xs text-[#5B607A]">
              {previewSide === 'front' ? 'Front Face' : 'Back Face'}
            </span>
          </div>
          <InteractiveCard3D
            bundle={previewBundle}
            controlledSide={previewSide}
            onSideChange={setPreviewSide}
          />

          <CardStageSaveAndQrPanel
            cardId={cardId}
            cardName={cardName}
            canSave={Boolean(cardName.trim() && contact.fullName.trim())}
            savingStatus={savingStatus}
            savedStatus={lastSavedStatus}
            isPersisted={Boolean(persistedId)}
            qrDataUrl={qrDataUrl}
            onQrGenerated={setQrDataUrl}
            onSaveCard={(status, stayOnStage) => handleSave(status, stayOnStage)}
            onSaveQrOnly={async (nextQrUrl) => {
              if (!user) return;
              await ensureCardQrCode(cardId, user.uid, nextQrUrl);
            }}
            onGoToMyCards={() => onSaved(cardId)}
          />
        </div>
      </div>
    </div>
  );
}
