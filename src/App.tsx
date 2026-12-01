import React, { useEffect, useState } from 'react';
import {
  CreditCard,
  LayoutDashboard,
  LogOut,
  PlusSquare,
  QrCode,
  Settings,
  User as UserIcon,
  Wallet,
  AlertCircle,
} from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ToastProvider, useToast } from './components/ui/Toast';
import { ErrorBoundary } from './components/ErrorBoundary';
import { AuthView } from './components/AuthView';
import { DashboardHome } from './components/DashboardHome';
import { CreateCardHub } from './components/CreateCardHub';
import { MyCardsPage } from './components/MyCardsPage';
import { QrScannerPage } from './components/QrScannerPage';
import { WalletPage } from './components/WalletPage';
import { SettingsPage } from './components/SettingsPage';
import { PublicCardPage } from './components/PublicCardPage';
import { subscribeUserCards, subscribeWalletContacts } from './lib/cardService';
import { cn } from './lib/utils';
import type { BusinessCard, FullCardBundle, WalletContact } from './types/tapfolio';
import { Button } from './components/ui/Button';

type NavTab = 'dashboard' | 'create' | 'cards' | 'scan' | 'wallet' | 'settings';

function parseRouteFromLocation(): {
  publicSlug: string | null;
  tab: NavTab;
} {
  if (typeof window === 'undefined') return { publicSlug: null, tab: 'dashboard' };
  const path = window.location.pathname;
  const cardMatch = path.match(/^\/card\/([a-zA-Z0-9_-]+)\/?$/);
  if (cardMatch?.[1]) {
    return { publicSlug: cardMatch[1], tab: 'dashboard' };
  }
  const routeMap: Record<string, NavTab> = {
    '/': 'dashboard',
    '/dashboard': 'dashboard',
    '/create': 'create',
    '/cards': 'cards',
    '/scan': 'scan',
    '/wallet': 'wallet',
    '/settings': 'settings',
  };
  return { publicSlug: null, tab: routeMap[path] || 'dashboard' };
}

function TapfolioShell() {
  const { user, profile, loading: authLoading, logout, refreshProfile } = useAuth();
  const { notify } = useToast();

  const initialRoute = parseRouteFromLocation();
  const [publicSlug, setPublicSlug] = useState<string | null>(initialRoute.publicSlug);
  const [activeTab, setActiveTab] = useState<NavTab>(initialRoute.tab);
  const [guestScannerOpen, setGuestScannerOpen] = useState(false);

  const [cards, setCards] = useState<BusinessCard[]>([]);
  const [cardsLoading, setCardsLoading] = useState(true);
  const [wallet, setWallet] = useState<WalletContact[]>([]);
  const [walletLoading, setWalletLoading] = useState(true);
  const [editBundle, setEditBundle] = useState<FullCardBundle | null>(null);

  // Sync browser back/forward history
  useEffect(() => {
    const onPopState = () => {
      const next = parseRouteFromLocation();
      setPublicSlug(next.publicSlug);
      setActiveTab(next.tab);
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const navigateTab = (tab: NavTab) => {
    setPublicSlug(null);
    setGuestScannerOpen(false);
    if (tab !== 'create') setEditBundle(null);
    setActiveTab(tab);
    const targetPath = tab === 'dashboard' ? '/' : `/${tab}`;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
  };

  const navigatePublicCard = (slug: string) => {
    setPublicSlug(slug);
    setGuestScannerOpen(false);
    const targetPath = `/card/${slug}`;
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
  };

  // Subscribe to user's cards and private wallet when authenticated
  useEffect(() => {
    if (!user) {
      setCards([]);
      setWallet([]);
      setCardsLoading(false);
      setWalletLoading(false);
      return;
    }

    setCardsLoading(true);
    setWalletLoading(true);

    const unsubCards = subscribeUserCards(
      user.uid,
      (list) => {
        setCards(list);
        setCardsLoading(false);
      },
      () => setCardsLoading(false)
    );

    const unsubWallet = subscribeWalletContacts(
      user.uid,
      (list) => {
        setWallet(list);
        setWalletLoading(false);
      },
      () => setWalletLoading(false)
    );

    return () => {
      unsubCards();
      unsubWallet();
    };
  }, [user]);

  // Public card page (/card/:slug) is accessible without login
  if (publicSlug) {
    return (
      <PublicCardPage
        slug={publicSlug}
        onBackToApp={() => navigateTab('dashboard')}
        onPromptSignIn={() => {
          setPublicSlug(null);
          window.history.pushState({}, '', '/');
        }}
      />
    );
  }

  // Allow unauthenticated users to scan a QR code immediately
  if (!user && guestScannerOpen) {
    return (
      <div className="min-h-screen bg-[#F8F9FC] text-[#202234] flex flex-col">
        <header className="bg-white border-b border-[#E6E8F0] px-6 py-4 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setGuestScannerOpen(false)}
            className="text-lg font-extrabold tracking-tight font-display cursor-pointer"
          >
            Tap<span className="text-[#6558D9]">folio</span>
          </button>
          <Button variant="outline" size="sm" onClick={() => setGuestScannerOpen(false)}>
            Back to Sign In
          </Button>
        </header>
        <main className="flex-1 p-6">
          <QrScannerPage onCardScanned={(slug) => navigatePublicCard(slug)} />
        </main>
      </div>
    );
  }

  if (authLoading) {
    return (
      <div className="min-h-screen bg-[#F8F9FC] flex items-center justify-center p-6">
        <div className="text-center space-y-2">
          <p className="text-xl font-extrabold font-display text-[#202234]">
            Tap<span className="text-[#6558D9]">folio</span>
          </p>
          <p className="text-xs text-[#5B607A]">Loading your workspace...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthView onOpenScanner={() => setGuestScannerOpen(true)} />;
  }

  const navItems: { id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'create', label: 'Create Digital Card', icon: PlusSquare },
    { id: 'cards', label: 'My Digital Cards', icon: CreditCard },
    { id: 'scan', label: 'Scan QR', icon: QrCode },
    { id: 'wallet', label: 'My Wallet', icon: Wallet },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const displayName =
    profile?.fullName || user.displayName || user.email?.split('@')[0] || 'Creator';

  return (
    <div className="min-h-screen bg-[#F8F9FC] text-[#202234] flex flex-col md:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-64 lg:w-72 md:flex-col md:fixed md:inset-y-0 bg-white border-r border-[#E6E8F0] z-30">
        <div className="px-6 py-5 border-b border-[#EEF0F6]">
          <button
            type="button"
            onClick={() => navigateTab('dashboard')}
            className="text-xl font-extrabold tracking-tight font-display whitespace-nowrap cursor-pointer"
          >
            Tap<span className="text-[#6558D9]">folio</span>
          </button>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1 overflow-y-auto" aria-label="Primary">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigateTab(item.id)}
                className={cn(
                  'w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-colors cursor-pointer whitespace-nowrap',
                  active
                    ? 'bg-[#6558D9]/10 text-[#6558D9] font-semibold'
                    : 'text-[#5B607A] hover:text-[#202234] hover:bg-[#F4F5FA]'
                )}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span className="truncate">{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#EEF0F6] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => navigateTab('settings')}
            className="flex items-center gap-2.5 min-w-0 text-left hover:opacity-80 cursor-pointer"
          >
            <div className="w-9 h-9 rounded-xl bg-[#F4F5FA] border border-[#E2E5F0] overflow-hidden flex items-center justify-center shrink-0">
              {profile?.profilePhoto ? (
                <img
                  src={profile.profilePhoto}
                  alt={displayName}
                  className="w-full h-full object-cover"
                />
              ) : (
                <UserIcon className="w-4 h-4 text-[#5B607A]" />
              )}
            </div>
            <div className="min-w-0">
              <p className="text-xs font-bold text-[#202234] truncate">{displayName}</p>
              <p className="text-[11px] text-[#5B607A] truncate">{user.email}</p>
            </div>
          </button>

          <button
            type="button"
            onClick={() => void logout()}
            className="p-2 rounded-lg text-[#5B607A] hover:text-red-600 hover:bg-red-50 transition-colors shrink-0 cursor-pointer"
            title="Log out"
            aria-label="Log out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* Mobile Compact Header (under 15% cap with bottom tab bar) */}
      <header className="md:hidden sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-[#E6E8F0] px-4 h-12 flex items-center justify-between">
        <button
          type="button"
          onClick={() => navigateTab('dashboard')}
          className="text-base font-extrabold tracking-tight font-display"
        >
          Tap<span className="text-[#6558D9]">folio</span>
        </button>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => navigateTab('create')}
            className="px-3 py-1.5 rounded-lg bg-[#6558D9] text-white text-xs font-semibold whitespace-nowrap"
          >
            New Card
          </button>
          <button
            type="button"
            onClick={() => navigateTab('settings')}
            className="w-8 h-8 rounded-lg bg-[#F4F5FA] border border-[#E2E5F0] overflow-hidden flex items-center justify-center"
            aria-label="Settings"
          >
            {profile?.profilePhoto ? (
              <img src={profile.profilePhoto} alt={displayName} className="w-full h-full object-cover" />
            ) : (
              <UserIcon className="w-4 h-4 text-[#5B607A]" />
            )}
          </button>
        </div>
      </header>

      {/* Main Content Viewport */}
      <main className="flex-1 md:pl-64 lg:pl-72 pb-20 md:pb-10">
        <div className="max-w-6xl mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6">
          {!user.emailVerified && (
            <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900">
              <div className="flex items-center gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>
                  Please verify your email address ({user.email}) using the link in your inbox before saving cards.
                </span>
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={async () => {
                  await refreshProfile();
                  notify('Checked email verification status', { variant: 'info' });
                }}
              >
                I’ve Verified
              </Button>
            </div>
          )}

          {activeTab === 'dashboard' && (
            <DashboardHome
              userName={displayName}
              cards={cards}
              wallet={wallet}
              onCreateCard={() => navigateTab('create')}
              onScanQr={() => navigateTab('scan')}
              onGoToCards={() => navigateTab('cards')}
              onGoToWallet={() => navigateTab('wallet')}
              onOpenPublicCard={(slug) => navigatePublicCard(slug)}
            />
          )}

          {activeTab === 'create' && (
            <CreateCardHub
              key={editBundle?.card.id || 'new-card'}
              editBundle={editBundle}
              onCancelEdit={() => {
                setEditBundle(null);
                navigateTab('cards');
              }}
              onCardSaved={() => {
                setEditBundle(null);
                navigateTab('cards');
              }}
            />
          )}

          {activeTab === 'cards' && (
            <MyCardsPage
              cards={cards}
              loading={cardsLoading}
              onCreateNew={() => {
                setEditBundle(null);
                navigateTab('create');
              }}
              onEditCard={(bundle) => {
                setEditBundle(bundle);
                navigateTab('create');
              }}
              onOpenPublicCard={(slug) => navigatePublicCard(slug)}
            />
          )}

          {activeTab === 'scan' && (
            <QrScannerPage onCardScanned={(slug) => navigatePublicCard(slug)} />
          )}

          {activeTab === 'wallet' && (
            <WalletPage
              contacts={wallet}
              loading={walletLoading}
              onGoToScanner={() => navigateTab('scan')}
              onOpenPublicCard={(slug) => navigatePublicCard(slug)}
            />
          )}

          {activeTab === 'settings' && <SettingsPage />}
        </div>
      </main>

      {/* Mobile Bottom Tab Bar (5 primary thumb destinations) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-[#E6E8F0] grid grid-cols-5 h-16"
      >
        {(
          [
            { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
            { id: 'cards', label: 'Cards', icon: CreditCard },
            { id: 'scan', label: 'Scan', icon: QrCode },
            { id: 'wallet', label: 'Wallet', icon: Wallet },
            { id: 'settings', label: 'Settings', icon: Settings },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => navigateTab(item.id)}
              className={cn(
                'flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors',
                active ? 'text-[#6558D9] font-semibold' : 'text-[#5B607A]'
              )}
            >
              <Icon className="w-5 h-5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <ToastProvider>
        <AuthProvider>
          <TapfolioShell />
        </AuthProvider>
      </ToastProvider>
    </ErrorBoundary>
  );
}
