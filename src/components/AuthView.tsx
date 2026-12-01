import React, { useState } from 'react';
import { QrCode, ArrowRight, CheckCircle2, AlertCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Button } from './ui/Button';
import { InteractiveCard3D } from './InteractiveCard3D';
import { CARD_TEMPLATES } from '../lib/templates';
import type { FullCardBundle } from '../types/tapfolio';

interface AuthViewProps {
  onOpenScanner: () => void;
}

const DEMO_SHOWCASE_BUNDLE: FullCardBundle = {
  card: {
    id: 'tapfolio-showcase',
    userId: 'showcase',
    cardName: 'Tapfolio Identity',
    creationType: 'custom_design',
    slug: 'tapfolio-showcase',
    status: 'published',
    ownerName: 'Maya Chen',
    companyName: 'Atelier Grid',
    designation: 'Principal Product Designer',
    hasBackSide: true,
  },
  design: {
    cardId: 'tapfolio-showcase',
    userId: 'showcase',
    templateId: CARD_TEMPLATES[2].id,
    designData: {
      fullName: 'Maya Chen',
      designation: 'Principal Product Designer',
      companyName: 'Atelier Grid',
      phone: '+1 (415) 555-0148',
      email: 'maya@ateliergrid.co',
      website: 'https://ateliergrid.co',
      officeAddress: 'San Francisco, CA',
      profilePhoto: '',
      companyLogo: '',
      linkedinUrl: 'https://linkedin.com',
      instagramUrl: '',
      facebookUrl: '',
      otherSocialLinks: [],
    },
    frontDesignData: CARD_TEMPLATES[2].front,
    backDesignData: {
      ...CARD_TEMPLATES[2].back,
      headline: 'Your Identity. One Tap Away.',
      subtext: 'Click or swipe to flip this interactive 3D card.',
    },
  },
};

export function AuthView({ onOpenScanner }: AuthViewProps) {
  const { signInWithGoogle, signInWithEmail, signUpWithEmail, requestPasswordReset } =
    useAuth();

  const [mode, setMode] = useState<'login' | 'signup' | 'reset'>('login');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  const handleGoogle = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      await signInWithGoogle();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Google sign-in failed.');
    } finally {
      setLoading(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);
    try {
      if (mode === 'reset') {
        await requestPasswordReset(email);
        setInfoMsg('Password reset link sent. Please check your inbox.');
      } else if (mode === 'signup') {
        if (!name.trim()) {
          throw new Error('Please enter your full name.');
        }
        const res = await signUpWithEmail(name, email, password);
        if (res.needsVerification) {
          setInfoMsg(
            'Account created. Please verify your email address via the link sent to your inbox.'
          );
        }
      } else {
        await signInWithEmail(email, password);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Authentication failed.';
      if (msg.includes('operation-not-allowed')) {
        setErrorMsg(
          'Email/Password sign-in is not yet enabled in Firebase Console (Authentication → Sign-in method). Use Continue with Google below for instant access.'
        );
      } else {
        setErrorMsg(msg);
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F9FC] text-[#202234] flex flex-col">
      {/* Top Bar */}
      <header className="px-6 sm:px-10 py-5 flex items-center justify-between gap-8 max-w-7xl w-full mx-auto">
        <span className="text-xl font-extrabold tracking-tight font-display whitespace-nowrap shrink-0">
          Tap<span className="text-[#6558D9]">folio</span>
        </span>

        <Button variant="outline" size="sm" onClick={onOpenScanner}>
          <QrCode className="w-4 h-4 text-[#3285E8]" />
          Scan QR Code
        </Button>
      </header>

      {/* Split Hero & Auth */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-6 sm:px-10 py-8 lg:py-12 grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
        {/* Left Auth Column */}
        <div className="lg:col-span-5 space-y-6">
          <div className="space-y-3">
            <p className="text-xs font-semibold text-[#6558D9]">
              Free Digital Business Card Platform
            </p>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-[#202234] tracking-tight leading-[1.15] [text-wrap:balance]">
              Your Identity. One Tap Away.
            </h1>
            <p className="text-sm sm:text-base text-[#5B607A] leading-relaxed">
              Convert physical cards into interactive 3D digital cards, design custom templates, share QR codes, and build your personal wallet.
            </p>
          </div>

          <div className="bg-white border border-[#E6E8F0] rounded-3xl p-6 sm:p-7 space-y-5 shadow-sm">
            <Button
              variant="primary"
              size="lg"
              className="w-full"
              onClick={() => void handleGoogle()}
              disabled={loading}
            >
              <span>Continue with Google</span>
              <ArrowRight className="w-4 h-4" />
            </Button>

            <div className="relative flex items-center justify-center">
              <div className="border-t border-[#EEF0F6] w-full" />
              <span className="bg-white px-3 text-xs text-[#5B607A] shrink-0">
                or use email
              </span>
              <div className="border-t border-[#EEF0F6] w-full" />
            </div>

            {errorMsg && (
              <div className="rounded-xl bg-red-50 border border-red-200 p-3 flex items-start gap-2.5 text-xs text-red-700">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{errorMsg}</span>
              </div>
            )}

            {infoMsg && (
              <div className="rounded-xl bg-[#35B99B]/10 border border-[#35B99B]/40 p-3 flex items-start gap-2.5 text-xs text-[#1F6E5C]">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{infoMsg}</span>
              </div>
            )}

            <form onSubmit={handleEmailSubmit} className="space-y-3">
              {mode === 'signup' && (
                <div>
                  <label className="block text-xs font-semibold text-[#202234] mb-1">
                    Full Name
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Maya Chen"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E5F0] text-sm focus:outline-none focus:ring-2 focus:ring-[#6558D9]/25"
                  />
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-[#202234] mb-1">
                  Email Address
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@company.com"
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E5F0] text-sm focus:outline-none focus:ring-2 focus:ring-[#6558D9]/25"
                />
              </div>

              {mode !== 'reset' && (
                <div>
                  <label className="block text-xs font-semibold text-[#202234] mb-1">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    minLength={6}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E5F0] text-sm focus:outline-none focus:ring-2 focus:ring-[#6558D9]/25"
                  />
                </div>
              )}

              <Button
                type="submit"
                variant="outline"
                size="md"
                className="w-full"
                disabled={loading}
              >
                {mode === 'login'
                  ? 'Sign In'
                  : mode === 'signup'
                    ? 'Create Free Account'
                    : 'Send Reset Link'}
              </Button>
            </form>

            <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5B607A] pt-1">
              {mode === 'login' ? (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('signup');
                      setErrorMsg(null);
                      setInfoMsg(null);
                    }}
                    className="font-semibold text-[#6558D9] hover:underline cursor-pointer"
                  >
                    Create an account
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMode('reset');
                      setErrorMsg(null);
                      setInfoMsg(null);
                    }}
                    className="hover:text-[#202234] cursor-pointer"
                  >
                    Forgot password?
                  </button>
                </>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setErrorMsg(null);
                    setInfoMsg(null);
                  }}
                  className="font-semibold text-[#6558D9] hover:underline cursor-pointer"
                >
                  Back to Sign In
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right Interactive 3D Card Showcase */}
        <div className="lg:col-span-7 bg-white border border-[#E6E8F0] rounded-3xl p-6 sm:p-10 space-y-8">
          <div className="space-y-1 text-center">
            <p className="text-xs font-semibold text-[#3285E8]">Interactive 3D Preview</p>
            <h2 className="text-lg font-bold text-[#202234]">
              Drag, tilt, or tap to flip
            </h2>
          </div>

          <InteractiveCard3D bundle={DEMO_SHOWCASE_BUNDLE} />

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pt-4 border-t border-[#EEF0F6] text-left">
            <div>
              <p className="text-sm font-bold text-[#202234]">Exact Card Preservation</p>
              <p className="text-xs text-[#5B607A] mt-0.5 leading-relaxed">
                Physical card uploads retain original artwork, colors, and typography.
              </p>
            </div>
            <div>
              <p className="text-sm font-bold text-[#202234]">QR-First Networking</p>
              <p className="text-xs text-[#5B607A] mt-0.5 leading-relaxed">
                Private wallet saving via direct QR scans—no public feeds or spam.
              </p>
            </div>
            <div>
              <p className="text-sm font-bold text-[#202234]">100% Free Forever</p>
              <p className="text-xs text-[#5B607A] mt-0.5 leading-relaxed">
                Unlimited cards, PNG & PDF exports, and VCF downloads at zero cost.
              </p>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
