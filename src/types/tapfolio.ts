export type CardStatus = 'draft' | 'published' | 'unpublished';
export type CreationType = 'existing_upload' | 'custom_design';
export type CardSide = 'front' | 'back' | 'front_original' | 'back_original';

export type CardFontFamily =
  | 'Plus Jakarta Sans'
  | 'DM Sans'
  | 'Playfair Display'
  | 'Cormorant Garamond'
  | 'Bricolage Grotesque'
  | 'JetBrains Mono';

export type CardPatternStyle = 'clean' | 'grid' | 'diagonal' | 'orbit' | 'duotone';

export interface UserProfile {
  uid: string;
  fullName: string;
  email: string;
  profilePhoto: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface OtherSocialLink {
  label: string;
  url: string;
}

export interface CardContactData {
  fullName: string;
  designation: string;
  companyName: string;
  phone: string;
  email: string;
  website: string;
  officeAddress: string;
  profilePhoto: string;
  companyLogo: string;
  linkedinUrl: string;
  instagramUrl: string;
  facebookUrl: string;
  otherSocialLinks: OtherSocialLink[];
}

export interface FrontDesignConfig {
  templateId: string;
  orientation?: 'horizontal' | 'vertical';
  backgroundColor: string;
  secondaryColor: string;
  accentColor: string;
  textColor: string;
  mutedTextColor: string;
  patternStyle: CardPatternStyle;
  fontFamily: CardFontFamily;
  nameSize: number;
  bodySize: number;
  textAlign: 'left' | 'center' | 'right';
  showAvatar: boolean;
  showLogo: boolean;
  showAddress: boolean;
  showSocials: boolean;
  logoScale: number;
  nameOffsetY: number;
  contactOffsetY: number;
  logoAlign: 'top-left' | 'top-right' | 'top-center';
}

export interface BackDesignConfig {
  orientation?: 'horizontal' | 'vertical';
  backgroundColor: string;
  accentColor: string;
  textColor: string;
  mutedTextColor: string;
  patternStyle: CardPatternStyle;
  headline: string;
  subtext: string;
  showLogo: boolean;
  showQrCode: boolean;
  showWebsite: boolean;
  textAlign: 'left' | 'center' | 'right';
}

export interface BusinessCard {
  id: string;
  userId: string;
  cardName: string;
  creationType: CreationType;
  slug: string;
  status: CardStatus;
  ownerName: string;
  companyName: string;
  designation: string;
  hasBackSide: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CardSideImage {
  cardId: string;
  userId: string;
  side: CardSide;
  imageUrl: string;
  mimeType: string;
  width: number;
  height: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CardDesignRecord {
  cardId: string;
  userId: string;
  templateId: string;
  designData: CardContactData;
  frontDesignData: FrontDesignConfig;
  backDesignData: BackDesignConfig;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface CardQrCodeRecord {
  cardId: string;
  userId: string;
  publicUrl: string;
  qrImageUrl: string;
  createdAt?: unknown;
}

export interface WalletContact {
  id: string;
  userId: string;
  savedCardId: string;
  savedCardName: string;
  savedOwnerName: string;
  savedCompanyName: string;
  savedDesignation: string;
  savedCreationType: CreationType;
  createdAt?: unknown;
}

export interface FullCardBundle {
  card: BusinessCard;
  frontSide?: CardSideImage | null;
  backSide?: CardSideImage | null;
  frontOriginalSide?: CardSideImage | null;
  backOriginalSide?: CardSideImage | null;
  design?: CardDesignRecord | null;
  qrCode?: CardQrCodeRecord | null;
}

export interface CardTemplatePreset {
  id: string;
  name: string;
  category: 'Minimal' | 'Corporate' | 'Creative' | 'Modern' | 'Elegant';
  description: string;
  front: FrontDesignConfig;
  back: BackDesignConfig;
}
