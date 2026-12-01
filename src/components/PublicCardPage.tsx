import React, { useEffect, useState } from 'react';
import { ArrowLeft, Lock } from 'lucide-react';
import { getCardBundle, isCardInWallet, saveCardToWallet } from '../lib/cardService';
import type { FullCardBundle } from '../types/tapfolio';
import { CardShowcasePanel } from './CardDetailModal';
import { Button } from './ui/Button';
import { useAuth } from '../context/AuthContext';
import { useToast } from './ui/Toast';

interface PublicCardPageProps {
  slug: string;
  onBackToApp: () => void;
  onPromptSignIn: () => void;
}

export function PublicCardPage({
  slug,
  onBackToApp,
  onPromptSignIn,
}: PublicCardPageProps) {
  const { user } = useAuth();
  const { notify } = useToast();
  const [bundle, setBundle] = useState<FullCardBundle | null>(null);
  const [loading, setLoading] = useState(true);
  const [inWallet, setInWallet] = useState(false);

  useEffect(() => {
    let active = true;
    async function load() {
      setLoading(true);
      try {
        const res = await getCardBundle(slug);
        if (!active) return;
        setBundle(res);
        if (res && user) {
          const saved = await isCardInWallet(user.uid, res.card.id);
          if (active) setInWallet(saved);
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    void load();
    return () => {
      active = false;
    };
  }, [slug, user]);

  const handleSaveToWallet = async () => {
    if (!user) {
      onPromptSignIn();
      return;
    }
    if (!bundle) return;
    if (bundle.card.userId === user.uid) {
      notify('This is your own card', {
        description: 'Cards you created live in My Digital Cards.',
        variant: 'info',
      });
      return;
    }
    try {
      const result = await saveCardToWallet(user.uid, bundle.card);
      setInWallet(true);
      notify(
        result === 'already_saved' ? 'Already in your wallet' : 'Added to My Wallet',
        { variant: 'success' }
      );
    } catch (err) {
      notify('Could not save to wallet', {
        description: err instanceof Error ? err.message : undefined,
        variant: 'error',
      });
    }
  };

  const isVisible =
    bundle && (bundle.card.status === 'published' || bundle.card.userId === user?.uid);

  return (
    <div className="min-h-screen bg-[#F8F9FC] text-[#202234] flex flex-col">
      {/* Clean Public Header */}
      <header className="bg-white border-b border-[#E6E8F0] px-4 sm:px-8 py-3.5">
        <div className="max-w-5xl mx-auto flex items-center justify-between gap-4">
          <button
            type="button"
            onClick={onBackToApp}
            className="text-lg font-extrabold tracking-tight text-[#202234] font-display whitespace-nowrap cursor-pointer"
          >
            Tap<span className="text-[#6558D9]">folio</span>
          </button>

          <div className="flex items-center gap-2">
            {user ? (
              <Button variant="outline" size="sm" onClick={onBackToApp}>
                <ArrowLeft className="w-4 h-4" />
                Dashboard
              </Button>
            ) : (
              <Button variant="primary" size="sm" onClick={onPromptSignIn}>
                Sign In / Create Free Card
              </Button>
            )}
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-3xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12">
        {loading ? (
          <div className="bg-white border border-[#E6E8F0] rounded-3xl p-8 space-y-6 animate-pulse">
            <div className="aspect-[1.75/1] max-w-[440px] mx-auto rounded-2xl bg-[#EEF0F7]" />
            <div className="h-6 w-48 mx-auto bg-[#EEF0F7] rounded" />
          </div>
        ) : !isVisible || !bundle ? (
          <div className="bg-white border border-[#E6E8F0] rounded-3xl p-10 text-center space-y-4">
            <div className="w-12 h-12 rounded-2xl bg-[#F4F5FA] text-[#5B607A] flex items-center justify-center mx-auto">
              <Lock className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-bold text-[#202234]">Card Unavailable</h1>
            <p className="text-sm text-[#5B607A] max-w-md mx-auto">
              This digital business card is either private, unpublished, or does not exist.
            </p>
            <Button variant="primary" size="md" onClick={onBackToApp}>
              Go to Tapfolio
            </Button>
          </div>
        ) : (
          <div className="space-y-6">
            <div className="text-center space-y-1">
              <h1 className="text-2xl font-bold text-[#202234] tracking-tight">
                {bundle.card.ownerName || bundle.card.cardName}
              </h1>
              {(bundle.card.designation || bundle.card.companyName) && (
                <p className="text-sm text-[#5B607A]">
                  {[bundle.card.designation, bundle.card.companyName].filter(Boolean).join(' · ')}
                </p>
              )}
              {bundle.card.status !== 'published' && (
                <p className="text-xs font-semibold text-[#B55C18] pt-1">
                  Owner Preview ({bundle.card.status} — not publicly visible)
                </p>
              )}
            </div>

            <CardShowcasePanel
              bundle={bundle}
              onSaveToWallet={
                bundle.card.userId !== user?.uid ? handleSaveToWallet : undefined
              }
              isInWallet={inWallet}
              canSaveToWallet={Boolean(user)}
              onRequireAuth={onPromptSignIn}
            />
          </div>
        )}
      </main>
    </div>
  );
}
