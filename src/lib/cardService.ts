import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';
import { generateQrCodeDataUrl } from './imageUtils';
import { getPublicCardUrl, timestampToMillis } from './utils';
import type {
  BackDesignConfig,
  BusinessCard,
  CardContactData,
  CardDesignRecord,
  CardQrCodeRecord,
  CardSide,
  CardSideImage,
  CardStatus,
  FrontDesignConfig,
  FullCardBundle,
  UserProfile,
  WalletContact,
} from '../types/tapfolio';

export async function ensureUserProfile(user: User, preferredName?: string): Promise<UserProfile> {
  const path = `profiles/${user.uid}`;
  const ref = doc(db, 'profiles', user.uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      return snap.data() as UserProfile;
    }
    const profile: UserProfile = {
      uid: user.uid,
      fullName: (preferredName || user.displayName || user.email?.split('@')[0] || 'Tapfolio User').slice(0, 120),
      email: (user.email || '').slice(0, 160),
      profilePhoto: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };
    await setDoc(ref, profile);
    return profile;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function getUserProfile(uid: string): Promise<UserProfile | null> {
  const path = `profiles/${uid}`;
  try {
    const snap = await getDoc(doc(db, 'profiles', uid));
    return snap.exists() ? (snap.data() as UserProfile) : null;
  } catch (error) {
    handleFirestoreError(error, OperationType.GET, path);
  }
}

export async function updateUserProfileData(
  uid: string,
  updates: { fullName: string; email: string; profilePhoto: string }
): Promise<void> {
  const path = `profiles/${uid}`;
  try {
    await updateDoc(doc(db, 'profiles', uid), {
      fullName: updates.fullName.trim().slice(0, 120),
      email: updates.email.trim().slice(0, 160),
      profilePhoto: updates.profilePhoto,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export function subscribeUserCards(
  uid: string,
  onData: (cards: BusinessCard[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'business_cards';
  const q = query(collection(db, 'business_cards'), where('userId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => d.data() as BusinessCard);
      list.sort((a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt));
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

export function subscribeWalletContacts(
  uid: string,
  onData: (contacts: WalletContact[]) => void,
  onError?: (err: Error) => void
): Unsubscribe {
  const path = 'wallet_contacts';
  const q = query(collection(db, 'wallet_contacts'), where('userId', '==', uid));
  return onSnapshot(
    q,
    (snapshot) => {
      const list = snapshot.docs.map((d) => d.data() as WalletContact);
      list.sort((a, b) => timestampToMillis(b.createdAt) - timestampToMillis(a.createdAt));
      onData(list);
    },
    (error) => {
      if (onError) onError(error);
      handleFirestoreError(error, OperationType.LIST, path);
    }
  );
}

async function getCardSideSafe(cardId: string, side: CardSide): Promise<CardSideImage | null> {
  const path = `business_cards/${cardId}/sides/${side}`;
  try {
    const snap = await getDoc(doc(db, 'business_cards', cardId, 'sides', side));
    return snap.exists() ? (snap.data() as CardSideImage) : null;
  } catch (error) {
    // Missing optional sides shouldn't crash unless permission error
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.toLowerCase().includes('permission')) {
      handleFirestoreError(error, OperationType.GET, path);
    }
    return null;
  }
}

export async function getCardBundle(cardId: string): Promise<FullCardBundle | null> {
  const cardPath = `business_cards/${cardId}`;
  let cardSnap;
  try {
    cardSnap = await getDoc(doc(db, 'business_cards', cardId));
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    if (msg.toLowerCase().includes('permission')) {
      // Unpublished/private card requested by non-owner
      return null;
    }
    handleFirestoreError(error, OperationType.GET, cardPath);
  }

  if (!cardSnap.exists()) return null;
  const card = cardSnap.data() as BusinessCard;

  const [frontSide, backSide, frontOriginalSide, backOriginalSide, designSnap, qrSnap] =
    await Promise.all([
      card.creationType === 'existing_upload' ? getCardSideSafe(cardId, 'front') : Promise.resolve(null),
      card.creationType === 'existing_upload' ? getCardSideSafe(cardId, 'back') : Promise.resolve(null),
      card.creationType === 'existing_upload' ? getCardSideSafe(cardId, 'front_original') : Promise.resolve(null),
      card.creationType === 'existing_upload' && card.hasBackSide
        ? getCardSideSafe(cardId, 'back_original')
        : Promise.resolve(null),
      getDoc(doc(db, 'card_designs', cardId)).catch(() => null),
      getDoc(doc(db, 'card_qr_codes', cardId)).catch(() => null),
    ]);

  return {
    card,
    frontSide,
    backSide,
    frontOriginalSide,
    backOriginalSide,
    design: designSnap && designSnap.exists() ? (designSnap.data() as CardDesignRecord) : null,
    qrCode: qrSnap && qrSnap.exists() ? (qrSnap.data() as CardQrCodeRecord) : null,
  };
}

export interface SaveExistingCardInput {
  cardId: string;
  userId: string;
  cardName: string;
  status: CardStatus;
  isEdit: boolean;
  frontImage: { imageUrl: string; mimeType: string; width: number; height: number };
  frontOriginal?: { imageUrl: string; mimeType: string; width: number; height: number } | null;
  backImage?: { imageUrl: string; mimeType: string; width: number; height: number } | null;
  backOriginal?: { imageUrl: string; mimeType: string; width: number; height: number } | null;
  optionalContact?: CardContactData | null;
  qrImageUrl?: string | null;
}

export async function saveExistingUploadedCard(input: SaveExistingCardInput): Promise<void> {
  const { cardId, userId, cardName, status, isEdit, frontImage, frontOriginal, backImage, backOriginal, optionalContact, qrImageUrl } =
    input;
  const hasBackSide = Boolean(backImage);
  const cardRef = doc(db, 'business_cards', cardId);

  try {
    if (isEdit) {
      await updateDoc(cardRef, {
        cardName: cardName.trim().slice(0, 120),
        status,
        ownerName: (optionalContact?.fullName || '').slice(0, 120),
        companyName: (optionalContact?.companyName || '').slice(0, 120),
        designation: (optionalContact?.designation || '').slice(0, 120),
        hasBackSide,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(cardRef, {
        id: cardId,
        userId,
        cardName: cardName.trim().slice(0, 120),
        creationType: 'existing_upload',
        slug: cardId,
        status,
        ownerName: (optionalContact?.fullName || '').slice(0, 120),
        companyName: (optionalContact?.companyName || '').slice(0, 120),
        designation: (optionalContact?.designation || '').slice(0, 120),
        hasBackSide,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, `business_cards/${cardId}`);
  }

  const upsertSide = async (
    side: CardSide,
    img: { imageUrl: string; mimeType: string; width: number; height: number }
  ) => {
    const sideRef = doc(db, 'business_cards', cardId, 'sides', side);
    const existing = await getDoc(sideRef);
    try {
      if (existing.exists()) {
        await updateDoc(sideRef, {
          imageUrl: img.imageUrl,
          mimeType: img.mimeType,
          width: img.width,
          height: img.height,
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(sideRef, {
          cardId,
          userId,
          side,
          imageUrl: img.imageUrl,
          mimeType: img.mimeType,
          width: img.width,
          height: img.height,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `business_cards/${cardId}/sides/${side}`);
    }
  };

  await upsertSide('front', frontImage);
  if (backImage) {
    await upsertSide('back', backImage);
  } else if (isEdit) {
    // Clean up removed back side if switched to single-sided
    await deleteDoc(doc(db, 'business_cards', cardId, 'sides', 'back')).catch(() => null);
    await deleteDoc(doc(db, 'business_cards', cardId, 'sides', 'back_original')).catch(() => null);
  }

  if (frontOriginal) {
    await upsertSide('front_original', frontOriginal).catch(() => null);
  }
  if (backImage && backOriginal) {
    await upsertSide('back_original', backOriginal).catch(() => null);
  }

  // Save optional clickable contact info if provided
  if (optionalContact) {
    const designRef = doc(db, 'card_designs', cardId);
    const existingDesign = await getDoc(designRef);
    try {
      if (existingDesign.exists()) {
        await updateDoc(designRef, {
          templateId: 'existing-upload',
          designData: optionalContact,
          frontDesignData: {},
          backDesignData: {},
          updatedAt: serverTimestamp(),
        });
      } else {
        await setDoc(designRef, {
          cardId,
          userId,
          templateId: 'existing-upload',
          designData: optionalContact,
          frontDesignData: {},
          backDesignData: {},
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, `card_designs/${cardId}`);
    }
  }

  // Ensure permanent QR code record exists (persisting user-generated QR styling if provided)
  await ensureCardQrCode(cardId, userId, qrImageUrl || undefined);
}

export interface SaveCustomCardInput {
  cardId: string;
  userId: string;
  cardName: string;
  status: CardStatus;
  isEdit: boolean;
  templateId: string;
  contactData: CardContactData;
  frontDesign: FrontDesignConfig;
  backDesign: BackDesignConfig;
  qrImageUrl?: string | null;
}

export async function saveCustomDesignedCard(input: SaveCustomCardInput): Promise<void> {
  const { cardId, userId, cardName, status, isEdit, templateId, contactData, frontDesign, backDesign, qrImageUrl } = input;
  const cardRef = doc(db, 'business_cards', cardId);

  try {
    if (isEdit) {
      await updateDoc(cardRef, {
        cardName: cardName.trim().slice(0, 120),
        status,
        ownerName: (contactData.fullName || '').slice(0, 120),
        companyName: (contactData.companyName || '').slice(0, 120),
        designation: (contactData.designation || '').slice(0, 120),
        hasBackSide: true,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(cardRef, {
        id: cardId,
        userId,
        cardName: cardName.trim().slice(0, 120),
        creationType: 'custom_design',
        slug: cardId,
        status,
        ownerName: (contactData.fullName || '').slice(0, 120),
        companyName: (contactData.companyName || '').slice(0, 120),
        designation: (contactData.designation || '').slice(0, 120),
        hasBackSide: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, isEdit ? OperationType.UPDATE : OperationType.CREATE, `business_cards/${cardId}`);
  }

  const designRef = doc(db, 'card_designs', cardId);
  try {
    const existingDesign = await getDoc(designRef);
    if (existingDesign.exists()) {
      await updateDoc(designRef, {
        templateId,
        designData: contactData,
        frontDesignData: frontDesign,
        backDesignData: backDesign,
        updatedAt: serverTimestamp(),
      });
    } else {
      await setDoc(designRef, {
        cardId,
        userId,
        templateId,
        designData: contactData,
        frontDesignData: frontDesign,
        backDesignData: backDesign,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `card_designs/${cardId}`);
  }

  await ensureCardQrCode(cardId, userId, qrImageUrl || undefined);
}

export async function ensureCardQrCode(
  cardId: string,
  userId: string,
  customQrDataUrl?: string
): Promise<CardQrCodeRecord> {
  const publicUrl = getPublicCardUrl(cardId);
  const qrRef = doc(db, 'card_qr_codes', cardId);
  const safeCustomQr =
    customQrDataUrl && customQrDataUrl.length <= 145000 ? customQrDataUrl : undefined;
  try {
    const existing = await getDoc(qrRef);
    if (existing.exists()) {
      const data = existing.data() as CardQrCodeRecord;
      if (!safeCustomQr && data.publicUrl === publicUrl && data.qrImageUrl) {
        return data;
      }
      const qrImageUrl = safeCustomQr || (await generateQrCodeDataUrl(publicUrl));
      await updateDoc(qrRef, { publicUrl, qrImageUrl });
      return { ...data, publicUrl, qrImageUrl };
    }
    const qrImageUrl = safeCustomQr || (await generateQrCodeDataUrl(publicUrl));
    const record: CardQrCodeRecord = {
      cardId,
      userId,
      publicUrl,
      qrImageUrl,
      createdAt: serverTimestamp(),
    };
    await setDoc(qrRef, record);
    return record;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `card_qr_codes/${cardId}`);
  }
}

export async function updateCardStatus(cardId: string, status: CardStatus): Promise<void> {
  const path = `business_cards/${cardId}`;
  try {
    await updateDoc(doc(db, 'business_cards', cardId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteCardBundle(cardId: string): Promise<void> {
  // Delete children BEFORE parent so Master Gate rules validate parent ownership
  const sides: CardSide[] = ['front', 'back', 'front_original', 'back_original'];
  await Promise.all(
    sides.map((side) => deleteDoc(doc(db, 'business_cards', cardId, 'sides', side)).catch(() => null))
  );
  await deleteDoc(doc(db, 'card_designs', cardId)).catch(() => null);
  await deleteDoc(doc(db, 'card_qr_codes', cardId)).catch(() => null);

  try {
    await deleteDoc(doc(db, 'business_cards', cardId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `business_cards/${cardId}`);
  }
}

export async function saveCardToWallet(uid: string, card: BusinessCard): Promise<'saved' | 'already_saved'> {
  const contactId = `${uid}_${card.id}`;
  const ref = doc(db, 'wallet_contacts', contactId);
  const path = `wallet_contacts/${contactId}`;
  try {
    const existing = await getDoc(ref);
    if (existing.exists()) {
      return 'already_saved';
    }
    await setDoc(ref, {
      id: contactId,
      userId: uid,
      savedCardId: card.id,
      savedCardName: (card.cardName || 'Digital Card').slice(0, 120),
      savedOwnerName: (card.ownerName || card.cardName || 'Card Holder').slice(0, 120),
      savedCompanyName: (card.companyName || '').slice(0, 120),
      savedDesignation: (card.designation || '').slice(0, 120),
      savedCreationType: card.creationType,
      createdAt: serverTimestamp(),
    });
    return 'saved';
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function removeWalletContact(contactId: string): Promise<void> {
  const path = `wallet_contacts/${contactId}`;
  try {
    await deleteDoc(doc(db, 'wallet_contacts', contactId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function isCardInWallet(uid: string, cardId: string): Promise<boolean> {
  const contactId = `${uid}_${cardId}`;
  try {
    const snap = await getDoc(doc(db, 'wallet_contacts', contactId));
    return snap.exists();
  } catch {
    return false;
  }
}

export async function deleteAllUserData(uid: string): Promise<void> {
  const cardsSnap = await getDocs(query(collection(db, 'business_cards'), where('userId', '==', uid)));
  for (const cardDoc of cardsSnap.docs) {
    await deleteCardBundle(cardDoc.id);
  }
  const walletSnap = await getDocs(query(collection(db, 'wallet_contacts'), where('userId', '==', uid)));
  for (const wDoc of walletSnap.docs) {
    await deleteDoc(wDoc.ref);
  }
  await deleteDoc(doc(db, 'profiles', uid)).catch(() => null);
}
