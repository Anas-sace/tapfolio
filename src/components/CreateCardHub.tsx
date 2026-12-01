import React, { useState } from 'react';
import { Camera, Palette, ArrowRight } from 'lucide-react';
import { ExistingCardWizard } from './ExistingCardWizard';
import { CardDesignerStudio } from './CardDesignerStudio';
import type { FullCardBundle } from '../types/tapfolio';

interface CreateCardHubProps {
  editBundle?: FullCardBundle | null;
  onCancelEdit: () => void;
  onCardSaved: (cardId: string) => void;
}

export function CreateCardHub({
  editBundle,
  onCancelEdit,
  onCardSaved,
}: CreateCardHubProps) {
  const [mode, setMode] = useState<'select' | 'existing' | 'custom'>(() => {
    if (editBundle?.card.creationType === 'existing_upload') return 'existing';
    if (editBundle?.card.creationType === 'custom_design') return 'custom';
    return 'select';
  });

  if (mode === 'existing') {
    return (
      <ExistingCardWizard
        existingBundle={editBundle}
        onBack={() => {
          if (editBundle) onCancelEdit();
          else setMode('select');
        }}
        onSaved={onCardSaved}
      />
    );
  }

  if (mode === 'custom') {
    return (
      <CardDesignerStudio
        existingBundle={editBundle}
        onBack={() => {
          if (editBundle) onCancelEdit();
          else setMode('select');
        }}
        onSaved={onCardSaved}
      />
    );
  }

  return (
    <div className="max-w-5xl mx-auto space-y-8">
      <div className="space-y-2">
        <h1 className="text-2xl sm:text-3xl font-bold text-[#202234] tracking-tight">
          Create a Digital Business Card
        </h1>
        <p className="text-sm sm:text-base text-[#5B607A] max-w-2xl">
          Convert your existing printed business card into an interactive 3D card, or design a brand-new digital identity from scratch. Always 100% free.
        </p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Option A */}
        <button
          type="button"
          onClick={() => setMode('existing')}
          className="group text-left bg-white border border-[#E6E8F0] hover:border-[#6558D9]/50 rounded-3xl p-7 sm:p-8 shadow-sm hover:shadow-md transition-all cursor-pointer flex flex-col justify-between gap-6"
        >
          <div className="space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-[#6558D9]/10 text-[#6558D9] flex items-center justify-center">
              <Camera className="w-7 h-7" />
            </div>
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#6558D9]">Option A</p>
              <h2 className="text-xl font-bold text-[#202234]">
                Use My Existing Business Card
              </h2>
              <p className="text-sm text-[#5B607A] leading-relaxed">
                Upload a PDF (1 or 2 pages), SVG, or photos—or snap pictures—of your card’s front and back. Your exact artwork, colors, and logos are preserved inside a realistic 3D flip card.
              </p>
            </div>
          </div>

          <div className="pt-4 border-t border-[#EEF0F6] flex items-center justify-between text-sm font-semibold text-[#6558D9]">
            <span>Upload PDF, File or Photos</span>
            <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
          </div>
        </button>

        {/* Option B */}
        <button
          type="button"
          onClick={() => setMode('custom')}
          className="group text-left bg-white border border-[#E6E8F0] hover:border-[#3285E8]/50 rounded-3xl p-7 sm:p-8 shadow-sm hover:shadow-md transition-all cursor-pointer flex flex-col justify-between gap-6"
        >
          <div className="space-y-4">
            <div className="w-14 h-14 rounded-2xl bg-[#3285E8]/10 text-[#3285E8] flex items-center justify-center">
              <Palette className="w-7 h-7" />
            </div>
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#3285E8]">Option B</p>
              <h2 className="text-xl font-bold text-[#202234]">
                Design My Card From Scratch
              </h2>
              <p className="text-sm text-[#5B607A] leading-relaxed">
                Pick a minimalist, corporate, or creative template and customize colors, typography, profile photo, company logo, social links, and back-side QR.
              </p>
            </div>
          </div>

          <div className="pt-4 border-t border-[#EEF0F6] flex items-center justify-between text-sm font-semibold text-[#3285E8]">
            <span>Open Card Designer</span>
            <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />
          </div>
        </button>
      </div>
    </div>
  );
}
