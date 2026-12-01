import React from 'react';
import { Globe, Mail, MapPin, Phone } from 'lucide-react';
import type {
  BackDesignConfig,
  CardContactData,
  CardPatternStyle,
  FrontDesignConfig,
} from '../types/tapfolio';
import { cn } from '../lib/utils';

interface CustomCardFaceProps {
  side: 'front' | 'back';
  contact: CardContactData;
  front: FrontDesignConfig;
  back: BackDesignConfig;
  qrImageUrl?: string;
  compact?: boolean;
  className?: string;
}

function CardPatternLayer({
  pattern,
  accentColor,
  secondaryColor,
}: {
  pattern: CardPatternStyle;
  accentColor: string;
  secondaryColor?: string;
}) {
  if (pattern === 'clean') return null;

  if (pattern === 'duotone') {
    return (
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none"
        style={{
          background: `linear-gradient(135deg, transparent 0%, ${secondaryColor || accentColor}40 100%)`,
        }}
      />
    );
  }

  if (pattern === 'grid') {
    return (
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none opacity-15"
        style={{
          backgroundImage: `linear-gradient(to right, ${accentColor} 1px, transparent 1px), linear-gradient(to bottom, ${accentColor} 1px, transparent 1px)`,
          backgroundSize: '24px 24px',
        }}
      />
    );
  }

  if (pattern === 'diagonal') {
    return (
      <div
        aria-hidden="true"
        className="absolute inset-0 pointer-events-none opacity-15"
        style={{
          backgroundImage: `repeating-linear-gradient(135deg, ${accentColor} 0px, ${accentColor} 1px, transparent 1px, transparent 16px)`,
        }}
      />
    );
  }

  // orbit
  return (
    <svg
      aria-hidden="true"
      className="absolute -right-10 -bottom-10 w-56 h-56 pointer-events-none opacity-20"
      viewBox="0 0 200 200"
      fill="none"
    >
      <circle cx="100" cy="100" r="90" stroke={accentColor} strokeWidth="1.25" />
      <circle cx="100" cy="100" r="64" stroke={accentColor} strokeWidth="1.25" />
      <circle cx="100" cy="100" r="38" stroke={accentColor} strokeWidth="1.25" />
    </svg>
  );
}

export const CustomCardFace = React.forwardRef<HTMLDivElement, CustomCardFaceProps>(
  ({ side, contact, front, back, qrImageUrl, compact = false, className }, ref) => {
    const scaleFactor = compact ? 0.68 : 1;
    const isBackVertical = (back.orientation ?? front.orientation ?? 'horizontal') === 'vertical';
    const isFrontVertical = (front.orientation ?? 'horizontal') === 'vertical';

    if (side === 'back') {
      const alignClass =
        back.textAlign === 'center'
          ? 'items-center text-center'
          : back.textAlign === 'right'
            ? 'items-end text-right'
            : 'items-start text-left';

      return (
        <div
          ref={ref}
          className={cn(
            'relative w-full overflow-hidden select-none flex flex-col justify-between p-5 sm:p-6',
            isBackVertical ? 'aspect-[1/1.75]' : 'aspect-[1.75/1]',
            className
          )}
          style={{
            backgroundColor: back.backgroundColor,
            color: back.textColor,
            fontFamily: `'${front.fontFamily}', sans-serif`,
          }}
        >
          <CardPatternLayer pattern={back.patternStyle} accentColor={back.accentColor} />
          <div
            className="absolute top-0 left-0 right-0 h-1"
            style={{ backgroundColor: back.accentColor }}
          />

          <div className="relative z-10 flex items-center justify-between gap-3 w-full">
            {back.showLogo && contact.companyLogo ? (
              <img
                src={contact.companyLogo}
                alt={contact.companyName || 'Company logo'}
                referrerPolicy="no-referrer"
                className="object-contain max-h-8 max-w-[110px]"
                style={{
                  transform: `scale(${compact ? 0.8 : front.logoScale})`,
                  transformOrigin: 'left center',
                }}
              />
            ) : (
              <span
                className="font-semibold tracking-tight truncate"
                style={{
                  fontSize: `${Math.round(13 * scaleFactor)}px`,
                  color: back.accentColor,
                }}
              >
                {contact.companyName || contact.fullName || 'Tapfolio'}
              </span>
            )}

            {back.showQrCode && qrImageUrl && !compact && (
              <div className="bg-white p-1.5 rounded-lg shadow-sm shrink-0">
                <img
                  src={qrImageUrl}
                  alt="Card QR Code"
                  className="w-14 h-14 object-contain"
                />
              </div>
            )}
          </div>

          <div className={cn('relative z-10 flex flex-col gap-1 my-auto', alignClass)}>
            <h3
              className="font-bold tracking-tight leading-tight max-w-full truncate"
              style={{ fontSize: `${Math.round(20 * scaleFactor)}px` }}
            >
              {back.headline || contact.companyName || 'Let’s connect.'}
            </h3>
            {back.subtext && (
              <p
                className="leading-snug max-w-[85%]"
                style={{
                  color: back.mutedTextColor,
                  fontSize: `${Math.round(12 * scaleFactor)}px`,
                }}
              >
                {back.subtext}
              </p>
            )}
          </div>

          <div className="relative z-10 flex items-center justify-between gap-2 w-full">
            <span
              className="truncate font-medium"
              style={{
                color: back.mutedTextColor,
                fontSize: `${Math.round(11 * scaleFactor)}px`,
              }}
            >
              {back.showWebsite && contact.website
                ? contact.website.replace(/^https?:\/\//i, '')
                : contact.email || ''}
            </span>
            <span
              className="text-[10px] tracking-tight opacity-65 shrink-0"
              style={{ color: back.mutedTextColor }}
            >
              Tapfolio
            </span>
          </div>
        </div>
      );
    }

    // Front Side
    const textAlignClass =
      front.textAlign === 'center'
        ? 'text-center items-center'
        : front.textAlign === 'right'
          ? 'text-right items-end'
          : 'text-left items-start';

    const logoJustify =
      front.logoAlign === 'top-center'
        ? 'justify-center'
        : front.logoAlign === 'top-right'
          ? 'justify-between'
          : 'justify-start';

    const socials: string[] = [];
    if (contact.linkedinUrl) socials.push('LinkedIn');
    if (contact.instagramUrl) socials.push('Instagram');
    if (contact.facebookUrl) socials.push('Facebook');
    if (contact.otherSocialLinks?.length) {
      socials.push(...contact.otherSocialLinks.map((s) => s.label).filter(Boolean));
    }

    return (
      <div
        ref={ref}
        className={cn(
          'relative w-full overflow-hidden select-none flex flex-col justify-between p-5 sm:p-6',
          isFrontVertical ? 'aspect-[1/1.75]' : 'aspect-[1.75/1]',
          className
        )}
        style={{
          backgroundColor: front.backgroundColor,
          color: front.textColor,
          fontFamily: `'${front.fontFamily}', sans-serif`,
        }}
      >
        <CardPatternLayer
          pattern={front.patternStyle}
          accentColor={front.accentColor}
          secondaryColor={front.secondaryColor}
        />

        {/* Subtle accent rule at top */}
        <div
          className="absolute top-0 left-0 right-0 h-1"
          style={{ backgroundColor: front.accentColor }}
        />

        {/* Top Row: Avatar + Company Logo */}
        <div className={cn('relative z-10 flex items-center gap-3 w-full', logoJustify)}>
          {front.logoAlign === 'top-right' && (
            <div className="flex items-center gap-2.5 min-w-0">
              {front.showAvatar && contact.profilePhoto && (
                <img
                  src={contact.profilePhoto}
                  alt={contact.fullName || 'Profile'}
                  referrerPolicy="no-referrer"
                  className="rounded-full object-cover shrink-0 border"
                  style={{
                    width: `${Math.round(42 * scaleFactor)}px`,
                    height: `${Math.round(42 * scaleFactor)}px`,
                    borderColor: `${front.accentColor}55`,
                  }}
                />
              )}
              {contact.companyName && (
                <span
                  className="font-semibold tracking-tight truncate"
                  style={{
                    color: front.accentColor,
                    fontSize: `${Math.round(12 * scaleFactor)}px`,
                  }}
                >
                  {contact.companyName}
                </span>
              )}
            </div>
          )}

          {front.showLogo && contact.companyLogo ? (
            <img
              src={contact.companyLogo}
              alt={contact.companyName || 'Logo'}
              referrerPolicy="no-referrer"
              className="object-contain shrink-0"
              style={{
                maxHeight: `${Math.round(30 * scaleFactor)}px`,
                maxWidth: `${Math.round(105 * scaleFactor)}px`,
                transform: `scale(${front.logoScale})`,
                transformOrigin:
                  front.logoAlign === 'top-center'
                    ? 'center'
                    : front.logoAlign === 'top-right'
                      ? 'right center'
                      : 'left center',
              }}
            />
          ) : front.logoAlign !== 'top-right' && contact.companyName ? (
            <span
              className="font-semibold tracking-tight truncate"
              style={{
                color: front.accentColor,
                fontSize: `${Math.round(12 * scaleFactor)}px`,
              }}
            >
              {contact.companyName}
            </span>
          ) : null}
        </div>

        {/* Middle Identity Block */}
        <div
          className={cn('relative z-10 flex flex-col gap-0.5 my-auto', textAlignClass)}
          style={{ transform: `translateY(${front.nameOffsetY * scaleFactor}px)` }}
        >
          <h2
            className="font-bold tracking-tight leading-tight max-w-full truncate"
            style={{
              fontSize: `${Math.round(front.nameSize * scaleFactor)}px`,
              color: front.textColor,
            }}
          >
            {contact.fullName || 'Your Name'}
          </h2>
          <p
            className="font-medium leading-snug max-w-full truncate"
            style={{
              fontSize: `${Math.round((front.bodySize + 1) * scaleFactor)}px`,
              color: front.mutedTextColor,
            }}
          >
            {[contact.designation, front.logoAlign !== 'top-right' ? contact.companyName : '']
              .filter(Boolean)
              .join(' · ') || 'Role & Title'}
          </p>
        </div>

        {/* Bottom Contact Metadata */}
        <div
          className={cn('relative z-10 flex flex-col gap-1', textAlignClass)}
          style={{
            transform: `translateY(${front.contactOffsetY * scaleFactor}px)`,
            fontSize: `${Math.round(front.bodySize * scaleFactor)}px`,
            color: front.mutedTextColor,
          }}
        >
          <div
            className={cn(
              'flex flex-wrap items-center gap-x-3 gap-y-0.5',
              front.textAlign === 'center' && 'justify-center',
              front.textAlign === 'right' && 'justify-end'
            )}
          >
            {contact.phone && (
              <span className="inline-flex items-center gap-1 truncate max-w-[48%]">
                <Phone className="w-3 h-3 shrink-0" style={{ color: front.accentColor }} />
                <span className="truncate">{contact.phone}</span>
              </span>
            )}
            {contact.email && (
              <span className="inline-flex items-center gap-1 truncate max-w-[60%]">
                <Mail className="w-3 h-3 shrink-0" style={{ color: front.accentColor }} />
                <span className="truncate">{contact.email}</span>
              </span>
            )}
          </div>

          <div
            className={cn(
              'flex flex-wrap items-center gap-x-3 gap-y-0.5',
              front.textAlign === 'center' && 'justify-center',
              front.textAlign === 'right' && 'justify-end'
            )}
          >
            {contact.website && (
              <span className="inline-flex items-center gap-1 truncate max-w-[55%]">
                <Globe className="w-3 h-3 shrink-0" style={{ color: front.accentColor }} />
                <span className="truncate">{contact.website.replace(/^https?:\/\//i, '')}</span>
              </span>
            )}
            {front.showAddress && contact.officeAddress && (
              <span className="inline-flex items-center gap-1 truncate max-w-[55%]">
                <MapPin className="w-3 h-3 shrink-0" style={{ color: front.accentColor }} />
                <span className="truncate">{contact.officeAddress}</span>
              </span>
            )}
          </div>

          {front.showSocials && socials.length > 0 && !compact && (
            <div className="text-[10px] opacity-80 truncate pt-0.5">
              {socials.slice(0, 4).join(' · ')}
            </div>
          )}
        </div>
      </div>
    );
  }
);
CustomCardFace.displayName = 'CustomCardFace';
