import React, { useRef, useState } from 'react';
import {
  ArrowLeft,
  Camera,
  Check,
  Crop,
  FileText,
  FlipVertical2,
  Image as ImageIcon,
  Layers,
  RectangleHorizontal,
  RectangleVertical,
  RotateCcw,
  RotateCw,
  Scan,
  Sparkles,
  Upload,
  ChevronDown,
  ChevronUp,
} from 'lucide-react';
import { Button } from './ui/Button';
import { CameraCaptureModal } from './CameraCaptureModal';
import { ImageCropModal } from './ImageCropModal';
import { PdfPageSelectorModal } from './PdfPageSelectorModal';
import { InteractiveCard3D } from './InteractiveCard3D';
import { CardStageSaveAndQrPanel } from './CardStageSaveAndQrPanel';
import type { ProcessedImageResult } from '../lib/imageUtils';
import {
  cropRectToHdCard,
  detectCardCornersWithAI,
  extractCardFromQuad,
  fitOriginalForStorage,
  FULL_IMAGE_QUAD,
  orientCardToMatch,
  rotateDataUrlExact,
  type CardEnhanceMode,
  type CardOrientation,
  type CardQuad,
  type RectCrop,
} from '../lib/cardExtractor';
import {
  detectAndSplitTwoCardsOnPage,
  isPdfFile,
  isSupportedVisualFile,
  isSvgFile,
  isVcfFile,
  parseVcfContact,
  rasterizeSvgFile,
  readGenericImageFile,
  renderPdfToHighResPages,
  type PdfDocumentLoadResult,
} from '../lib/documentUpload';
import { ensureCardQrCode, saveExistingUploadedCard } from '../lib/cardService';
import { DEFAULT_CONTACT_DATA } from '../lib/templates';
import { cn, generateCardSlug, getPublicCardUrl } from '../lib/utils';
import type {
  BusinessCard,
  CardContactData,
  CardStatus,
  FullCardBundle,
} from '../types/tapfolio';
import { useAuth } from '../context/AuthContext';
import { useToast } from './ui/Toast';

interface ExistingCardWizardProps {
  existingBundle?: FullCardBundle | null;
  onBack: () => void;
  onSaved: (cardId: string) => void;
}

export function ExistingCardWizard({
  existingBundle,
  onBack,
  onSaved,
}: ExistingCardWizardProps) {
  const { user } = useAuth();
  const { notify } = useToast();
  const isEdit = Boolean(existingBundle);

  const [cardName, setCardName] = useState(
    existingBundle?.card.cardName || 'My Physical Business Card'
  );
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
  const [singleSided, setSingleSided] = useState(
    existingBundle
      ? !(existingBundle.card.hasBackSide || Boolean(existingBundle.backSide))
      : false
  );
  const [frontImage, setFrontImage] = useState<ProcessedImageResult | null>(
    existingBundle?.frontSide
      ? {
          dataUrl: existingBundle.frontSide.imageUrl,
          mimeType: existingBundle.frontSide.mimeType,
          width: existingBundle.frontSide.width,
          height: existingBundle.frontSide.height,
        }
      : null
  );
  const [frontOriginal, setFrontOriginal] = useState<ProcessedImageResult | null>(
    existingBundle?.frontOriginalSide
      ? {
          dataUrl: existingBundle.frontOriginalSide.imageUrl,
          mimeType: existingBundle.frontOriginalSide.mimeType,
          width: existingBundle.frontOriginalSide.width,
          height: existingBundle.frontOriginalSide.height,
        }
      : frontImage
  );

  const [backImage, setBackImage] = useState<ProcessedImageResult | null>(
    existingBundle?.backSide
      ? {
          dataUrl: existingBundle.backSide.imageUrl,
          mimeType: existingBundle.backSide.mimeType,
          width: existingBundle.backSide.width,
          height: existingBundle.backSide.height,
        }
      : null
  );
  const [backOriginal, setBackOriginal] = useState<ProcessedImageResult | null>(
    existingBundle?.backOriginalSide
      ? {
          dataUrl: existingBundle.backOriginalSide.imageUrl,
          mimeType: existingBundle.backOriginalSide.mimeType,
          width: existingBundle.backOriginalSide.width,
          height: existingBundle.backOriginalSide.height,
        }
      : backImage
  );

  const [frontOrientation, setFrontOrientation] = useState<CardOrientation>(
    existingBundle?.frontSide && existingBundle.frontSide.height > existingBundle.frontSide.width
      ? 'vertical'
      : 'horizontal'
  );
  const [backOrientation, setBackOrientation] = useState<CardOrientation>(
    existingBundle?.backSide && existingBundle.backSide.height > existingBundle.backSide.width
      ? 'vertical'
      : 'horizontal'
  );

  const [frontEnhance, setFrontEnhance] = useState<CardEnhanceMode>('studio');
  const [backEnhance, setBackEnhance] = useState<CardEnhanceMode>('studio');
  const [frontQuad, setFrontQuad] = useState<CardQuad>(FULL_IMAGE_QUAD);
  const [backQuad, setBackQuad] = useState<CardQuad>(FULL_IMAGE_QUAD);
  const [frontCropSpec, setFrontCropSpec] = useState<{
    workingDataUrl: string;
    rect?: RectCrop;
    quad?: CardQuad;
  } | null>(null);
  const [backCropSpec, setBackCropSpec] = useState<{
    workingDataUrl: string;
    rect?: RectCrop;
    quad?: CardQuad;
  } | null>(null);
  const [frontFacingDeg, setFrontFacingDeg] = useState<number>(0);
  const [backFacingDeg, setBackFacingDeg] = useState<number>(0);

  const [processingSides, setProcessingSides] = useState<{ front: boolean; back: boolean }>({
    front: false,
    back: false,
  });
  const [dragOverSide, setDragOverSide] = useState<'front' | 'back' | 'smart' | null>(null);
  const [renderingPdf, setRenderingPdf] = useState(false);
  const [loadedPdf, setLoadedPdf] = useState<PdfDocumentLoadResult | null>(null);
  const [pdfPickerOpen, setPdfPickerOpen] = useState(false);
  const [pdfPickerDefaults, setPdfPickerDefaults] = useState<{
    front: number | null;
    back: number | null;
  }>({ front: 1, back: 2 });

  const uploadSeqRef = useRef<{ front: number; back: number }>({ front: 0, back: 0 });
  const orientLockedRef = useRef<{ front: boolean; back: boolean }>({
    front: Boolean(existingBundle?.frontSide),
    back: Boolean(existingBundle?.backSide),
  });
  const cameraTargetRef = useRef<'front' | 'back' | null>(null);

  const [showContactFields, setShowContactFields] = useState(false);
  const [contact, setContact] = useState<CardContactData>(
    existingBundle?.design?.designData || DEFAULT_CONTACT_DATA
  );

  const [activeSide, setActiveSide] = useState<'front' | 'back'>('front');
  const [cameraTarget, setCameraTarget] = useState<'front' | 'back' | null>(null);
  const [cropTarget, setCropTarget] = useState<'front' | 'back' | null>(null);
  const [savingStatus, setSavingStatus] = useState<CardStatus | null>(null);

  const isAnyProcessing = processingSides.front || processingSides.back || renderingPdf;

  const setSideProcessing = (side: 'front' | 'back', busy: boolean) => {
    setProcessingSides((prev) => ({ ...prev, [side]: busy }));
  };

  const openCameraForSide = (side: 'front' | 'back') => {
    cameraTargetRef.current = side;
    setCameraTarget(side);
  };

  /**
   * Runs Auto-Crop (CV Hough + Rotating Calipers, or AI when available) + Studio HD enhancement
   * immediately on any uploaded or camera-captured photo.
   */
  const runAutoCropPipeline = async (
    side: 'front' | 'back',
    originalRes: ProcessedImageResult,
    requestedOrientation?: CardOrientation,
    modeOverride?: CardEnhanceMode,
    seqToken?: number
  ) => {
    const token = seqToken ?? ++uploadSeqRef.current[side];
    setSideProcessing(side, true);
    try {
      const mode = modeOverride ?? (side === 'front' ? frontEnhance : backEnhance);
      const detection = await detectCardCornersWithAI(originalRes.dataUrl);
      let extracted = await extractCardFromQuad(originalRes.dataUrl, detection.quad, {
        enhanceMode: mode,
      });

      const explicitOrient =
        requestedOrientation ??
        (orientLockedRef.current[side]
          ? side === 'front'
            ? frontOrientation
            : backOrientation
          : undefined);

      const targetOrientation: CardOrientation =
        explicitOrient ??
        (extracted.height > extracted.width ? 'vertical' : 'horizontal');

      extracted = await orientCardToMatch(extracted, targetOrientation);

      if (uploadSeqRef.current[side] !== token) return;

      if (side === 'front') {
        setFrontQuad(detection.quad);
        setFrontCropSpec(null);
        setFrontFacingDeg(0);
        setFrontImage(extracted);
        setFrontOrientation(targetOrientation);
        setActiveSide('front');
      } else {
        setBackQuad(detection.quad);
        setBackCropSpec(null);
        setBackFacingDeg(0);
        setBackImage(extracted);
        setBackOrientation(targetOrientation);
        setSingleSided(false);
        setActiveSide('back');
      }

      if (detection.autoDetected && detection.hasBackground) {
        notify(`${side === 'front' ? 'Front' : 'Back'} card auto-cropped & enhanced in HD`, {
          description: `${extracted.width} × ${extracted.height}px · Adjust facing or corners anytime.`,
          variant: 'success',
        });
      } else {
        notify(`${side === 'front' ? 'Front' : 'Back'} card enhanced in Studio HD`, {
          description: 'If background margins remain, tap Adjust Crop / Corners to snap edges.',
          variant: 'info',
        });
      }
    } catch (err) {
      if (uploadSeqRef.current[side] === token) {
        notify(`Could not auto-process ${side} image`, {
          description: err instanceof Error ? err.message : 'Try another image.',
          variant: 'error',
        });
      }
    } finally {
      if (uploadSeqRef.current[side] === token) {
        setSideProcessing(side, false);
      }
    }
  };

  const applyProcessedSourceToSide = async (
    side: 'front' | 'back',
    fullRes: ProcessedImageResult
  ) => {
    const token = ++uploadSeqRef.current[side];
    if (side === 'front') {
      setFrontOriginal(fullRes);
    } else {
      setBackOriginal(fullRes);
      setSingleSided(false);
    }
    await runAutoCropPipeline(side, fullRes, undefined, undefined, token);
  };

  /**
   * Preserves an uploaded PDF page at its exact natural size and original design
   * with zero auto-cropping and zero color/contrast alteration.
   */
  const applyExactOriginalToSide = async (
    side: 'front' | 'back',
    fullRes: ProcessedImageResult
  ) => {
    const token = ++uploadSeqRef.current[side];
    orientLockedRef.current[side] = false;
    setSideProcessing(side, true);
    try {
      const prepared = await fitOriginalForStorage(fullRes);
      if (uploadSeqRef.current[side] !== token) return;

      const resolvedOrient: CardOrientation =
        prepared.height > prepared.width ? 'vertical' : 'horizontal';

      if (side === 'front') {
        setFrontOriginal(fullRes);
        setFrontQuad(FULL_IMAGE_QUAD);
        setFrontCropSpec(null);
        setFrontFacingDeg(0);
        setFrontEnhance('none');
        setFrontImage(prepared);
        setFrontOrientation(resolvedOrient);
        setActiveSide('front');
      } else {
        setBackOriginal(fullRes);
        setBackQuad(FULL_IMAGE_QUAD);
        setBackCropSpec(null);
        setBackFacingDeg(0);
        setBackEnhance('none');
        setBackImage(prepared);
        setBackOrientation(resolvedOrient);
        setSingleSided(false);
        setActiveSide('back');
      }
    } finally {
      if (uploadSeqRef.current[side] === token) {
        setSideProcessing(side, false);
      }
    }
  };

  const handleVcfUpload = async (file: File) => {
    const text = await file.text();
    const parsed = parseVcfContact(text);
    const hasFields = Object.values(parsed).some(Boolean);
    if (!hasFields) {
      notify('No readable contact fields found in vCard file', { variant: 'error' });
      return;
    }
    setContact((prev) => ({
      ...prev,
      ...parsed,
    }));
    if (parsed.fullName && (!cardName || cardName === 'My Physical Business Card')) {
      setCardName(`${parsed.fullName} Card`);
    }
    setShowContactFields(true);
    notify('Contact details imported from vCard', {
      description: 'Added to Optional Clickable Contact Actions below.',
      variant: 'success',
    });
  };

  const handlePdfUpload = async (
    file: File,
    preferredTarget: 'smart' | 'front' | 'back'
  ) => {
    setRenderingPdf(true);
    try {
      const pdfDoc = await renderPdfToHighResPages(file, { maxPages: 12, targetLongEdge: 2100 });
      if (pdfDoc.pages.length === 0) {
        notify('PDF appears empty', { variant: 'error' });
        return;
      }

      setLoadedPdf(pdfDoc);
      if (!cardName || cardName === 'My Physical Business Card') {
        const cleanTitle = file.name.replace(/\.pdf$/i, '').replace(/[_-]+/g, ' ').trim();
        if (cleanTitle) setCardName(cleanTitle.slice(0, 80));
      }

      const toProcessed = (idx: number): ProcessedImageResult => ({
        dataUrl: pdfDoc.pages[idx].dataUrl,
        mimeType: pdfDoc.pages[idx].mimeType,
        width: pdfDoc.pages[idx].width,
        height: pdfDoc.pages[idx].height,
      });

      // Multi-page PDF (>= 3 pages): open interactive Page Selector
      if (pdfDoc.pages.length >= 3) {
        setPdfPickerDefaults({
          front: preferredTarget === 'back' && frontImage ? null : 1,
          back: 2,
        });
        setPdfPickerOpen(true);
        notify(`Loaded ${pdfDoc.pages.length}-page PDF`, {
          description: 'Pick which pages correspond to Front and Back (exact PDF size & design preserved).',
          variant: 'info',
        });
        return;
      }

      // 2-page PDF: Page 1 = Front, Page 2 = Back at exact PDF size & original design (no auto-crop)
      if (pdfDoc.pages.length === 2) {
        if (preferredTarget === 'back' && frontImage) {
          setPdfPickerDefaults({ front: null, back: 2 });
          setPdfPickerOpen(true);
          notify('2-page PDF loaded', {
            description: 'Choose which PDF page to use for the Back side.',
            variant: 'info',
          });
          return;
        }

        const p1 = toProcessed(0);
        const p2 = toProcessed(1);
        setSingleSided(false);
        await Promise.all([
          applyExactOriginalToSide('front', p1),
          applyExactOriginalToSide('back', p2),
        ]);
        notify('Converted 2-page PDF with exact size & original design', {
          description: 'No auto-crop or color changes applied — your PDF artwork is preserved 1:1.',
          variant: 'success',
        });
        return;
      }

      // 1-page PDF: keep exact full PDF size & design (no auto-crop or unrequested splitting)
      const p1 = toProcessed(0);
      if (preferredTarget === 'back') {
        await applyExactOriginalToSide('back', p1);
        notify('PDF page added as Back side', {
          description: 'Preserved at its exact PDF size and original design.',
          variant: 'success',
        });
        return;
      }

      await applyExactOriginalToSide('front', p1);
      notify('PDF page loaded at exact size & original design', {
        description: 'Need to split two cards on this page? Click Pick / Split PDF Pages above.',
        variant: 'success',
      });
    } catch (err) {
      notify('Could not read PDF file', {
        description:
          err instanceof Error ? err.message : 'Ensure the PDF is not password-protected.',
        variant: 'error',
      });
    } finally {
      setRenderingPdf(false);
    }
  };

  const handleSmartUpload = async (file: File) => {
    if (isVcfFile(file)) {
      await handleVcfUpload(file);
      return;
    }
    if (isPdfFile(file)) {
      await handlePdfUpload(file, 'smart');
      return;
    }
    if (!isSupportedVisualFile(file)) {
      notify('Unsupported file format', {
        description: 'Upload a PDF, SVG, PNG, JPG, WebP, or vCard (.vcf) file.',
        variant: 'error',
      });
      return;
    }

    setSideProcessing('front', true);
    try {
      const fullRes = isSvgFile(file)
        ? await rasterizeSvgFile(file)
        : await readGenericImageFile(file);

      // Check if an uploaded sheet image has both front and back cards on one canvas
      const split = await detectAndSplitTwoCardsOnPage(fullRes);
      if (split?.foundTwoCards) {
        setSingleSided(false);
        await Promise.all([
          applyProcessedSourceToSide('front', split.first),
          applyProcessedSourceToSide('back', split.second),
        ]);
        notify('Detected 2 cards in uploaded file — split into Front & Back', {
          variant: 'success',
        });
        return;
      }

      await applyProcessedSourceToSide('front', fullRes);
    } catch (err) {
      setSideProcessing('front', false);
      notify('Could not process uploaded file', {
        description: err instanceof Error ? err.message : 'Try another PDF or image.',
        variant: 'error',
      });
    }
  };

  const handleIncomingPhoto = async (side: 'front' | 'back', source: File | string) => {
    if (typeof source !== 'string') {
      if (isVcfFile(source)) {
        await handleVcfUpload(source);
        return;
      }
      if (isPdfFile(source)) {
        await handlePdfUpload(source, side);
        return;
      }
      if (!isSupportedVisualFile(source)) {
        notify('Unsupported file type', {
          description: 'Please upload a PDF, SVG, PNG, JPG, or WebP file.',
          variant: 'error',
        });
        return;
      }
    }

    const token = ++uploadSeqRef.current[side];
    setSideProcessing(side, true);
    try {
      const fullRes: ProcessedImageResult =
        typeof source === 'string'
          ? await (async () => {
              const { loadImage } = await import('../lib/imageUtils');
              const img = await loadImage(source);
              const mimeMatch = source.match(/^data:([^;]+);base64,/);
              return {
                dataUrl: source,
                mimeType: mimeMatch?.[1] || 'image/png',
                width: img.naturalWidth,
                height: img.naturalHeight,
              };
            })()
          : isSvgFile(source)
            ? await rasterizeSvgFile(source)
            : await readGenericImageFile(source);

      if (uploadSeqRef.current[side] !== token) return;

      if (side === 'front') {
        setFrontOriginal(fullRes);
      } else {
        setBackOriginal(fullRes);
        setSingleSided(false);
      }
      await runAutoCropPipeline(side, fullRes, undefined, undefined, token);
    } catch (err) {
      if (uploadSeqRef.current[side] === token) {
        setSideProcessing(side, false);
        notify(`Could not process ${side} file`, {
          description: err instanceof Error ? err.message : 'Try a PDF, SVG, PNG, or JPG file.',
          variant: 'error',
        });
      }
    }
  };

  const handleDropOnSide = (
    side: 'front' | 'back' | 'smart',
    e: React.DragEvent<HTMLDivElement>
  ) => {
    e.preventDefault();
    e.stopPropagation();
    setDragOverSide(null);
    const file = e.dataTransfer.files?.[0];
    if (!file) return;
    if (side === 'smart') {
      void handleSmartUpload(file);
    } else {
      void handleIncomingPhoto(side, file);
    }
  };

  const handleOrientationToggle = async (
    side: 'front' | 'back',
    nextOrientation: CardOrientation
  ) => {
    orientLockedRef.current[side] = true;
    if (side === 'front') {
      setFrontOrientation(nextOrientation);
      setActiveSide('front');
      if (frontImage) {
        const curOrientation: CardOrientation =
          frontImage.height > frontImage.width ? 'vertical' : 'horizontal';
        if (curOrientation !== nextOrientation) {
          const rotated = await rotateDataUrlExact(frontImage.dataUrl, 90, { encodeWebp: true });
          setFrontImage(rotated);
          setFrontFacingDeg((d) => (d + 90) % 360);
        }
      }
    } else {
      setBackOrientation(nextOrientation);
      setActiveSide('back');
      if (backImage) {
        const curOrientation: CardOrientation =
          backImage.height > backImage.width ? 'vertical' : 'horizontal';
        if (curOrientation !== nextOrientation) {
          const rotated = await rotateDataUrlExact(backImage.dataUrl, 90, { encodeWebp: true });
          setBackImage(rotated);
          setBackFacingDeg((d) => (d + 90) % 360);
        }
      }
    }
  };

  const handleFacingRotate = async (side: 'front' | 'back', deltaDeg: number) => {
    const targetImg = side === 'front' ? frontImage : backImage;
    if (!targetImg) return;

    orientLockedRef.current[side] = true;
    const rotated = await rotateDataUrlExact(targetImg.dataUrl, deltaDeg, {
      encodeWebp: true,
    });
    const nextOrient: CardOrientation =
      rotated.height > rotated.width ? 'vertical' : 'horizontal';

    if (side === 'front') {
      setFrontImage(rotated);
      setFrontOrientation(nextOrient);
      setFrontFacingDeg((d) => (((d + deltaDeg) % 360) + 360) % 360);
      setActiveSide('front');
    } else {
      setBackImage(rotated);
      setBackOrientation(nextOrient);
      setBackFacingDeg((d) => (((d + deltaDeg) % 360) + 360) % 360);
      setActiveSide('back');
    }
  };

  const handleEnhanceModeChange = async (
    side: 'front' | 'back',
    nextMode: CardEnhanceMode
  ) => {
    if (side === 'front') setFrontEnhance(nextMode);
    else setBackEnhance(nextMode);

    const cropSpec = side === 'front' ? frontCropSpec : backCropSpec;
    const orig = side === 'front' ? frontOriginal : backOriginal;
    const savedQuad = side === 'front' ? frontQuad : backQuad;
    const targetOrient = side === 'front' ? frontOrientation : backOrientation;
    const facingDeg = side === 'front' ? frontFacingDeg : backFacingDeg;

    if (!orig && !cropSpec) return;

    const token = ++uploadSeqRef.current[side];
    setSideProcessing(side, true);
    try {
      let processed: ProcessedImageResult;
      if (cropSpec) {
        processed = cropSpec.rect
          ? await cropRectToHdCard(cropSpec.workingDataUrl, cropSpec.rect, {
              enhanceMode: nextMode,
            })
          : await extractCardFromQuad(
              cropSpec.workingDataUrl,
              cropSpec.quad || savedQuad,
              { enhanceMode: nextMode }
            );
      } else {
        processed = await extractCardFromQuad(orig!.dataUrl, savedQuad, {
          enhanceMode: nextMode,
        });
        if (facingDeg !== 0) {
          processed = await rotateDataUrlExact(processed.dataUrl, facingDeg, {
            encodeWebp: true,
          });
        }
      }
      processed = await orientCardToMatch(processed, targetOrient);
      if (uploadSeqRef.current[side] !== token) return;
      if (side === 'front') setFrontImage(processed);
      else setBackImage(processed);
    } finally {
      if (uploadSeqRef.current[side] === token) {
        setSideProcessing(side, false);
      }
    }
  };

  const handleSave = async (status: CardStatus, stayOnStage = false) => {
    if (!user) return;
    if (!cardName.trim()) {
      notify('Please enter a card name', { variant: 'error' });
      return;
    }
    if (!frontImage) {
      notify('Please upload or capture the front side of your card', { variant: 'error' });
      return;
    }
    if (!singleSided && !backImage) {
      notify('Please upload the back side image or enable Single-sided card', { variant: 'error' });
      return;
    }

    setSavingStatus(status);
    try {
      const effectiveIsEdit = Boolean(existingBundle || persistedId);
      const safeFrontOrig = frontOriginal ? await fitOriginalForStorage(frontOriginal) : null;
      const safeBackOrig =
        !singleSided && backOriginal ? await fitOriginalForStorage(backOriginal) : null;

      await saveExistingUploadedCard({
        cardId,
        userId: user.uid,
        cardName: cardName.trim(),
        status,
        isEdit: effectiveIsEdit,
        frontImage: {
          imageUrl: frontImage.dataUrl,
          mimeType: frontImage.mimeType,
          width: frontImage.width,
          height: frontImage.height,
        },
        frontOriginal: safeFrontOrig
          ? {
              imageUrl: safeFrontOrig.dataUrl,
              mimeType: safeFrontOrig.mimeType,
              width: safeFrontOrig.width,
              height: safeFrontOrig.height,
            }
          : null,
        backImage:
          !singleSided && backImage
            ? {
                imageUrl: backImage.dataUrl,
                mimeType: backImage.mimeType,
                width: backImage.width,
                height: backImage.height,
              }
            : null,
        backOriginal: safeBackOrig
          ? {
              imageUrl: safeBackOrig.dataUrl,
              mimeType: safeBackOrig.mimeType,
              width: safeBackOrig.width,
              height: safeBackOrig.height,
            }
          : null,
        optionalContact: contact,
        qrImageUrl: qrDataUrl || undefined,
      });

      setPersistedId(cardId);
      setLastSavedStatus(status);

      notify(
        status === 'published' ? 'Digital 3D card & QR saved' : 'Card & QR saved as draft',
        { variant: 'success' }
      );
      if (!stayOnStage) {
        onSaved(cardId);
      }
    } catch (err) {
      notify('Failed to save card', {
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
    cardName: cardName || 'My Physical Card',
    creationType: 'existing_upload',
    slug: existingBundle?.card.slug || cardId,
    status: lastSavedStatus || existingBundle?.card.status || 'draft',
    ownerName: contact.fullName,
    companyName: contact.companyName,
    designation: contact.designation,
    hasBackSide: !singleSided && Boolean(backImage),
  };

  const previewBundle: FullCardBundle = {
    card: previewCard,
    frontSide: frontImage
      ? {
          cardId: previewCard.id,
          userId: previewCard.userId,
          side: 'front',
          imageUrl: frontImage.dataUrl,
          mimeType: frontImage.mimeType,
          width: frontImage.width,
          height: frontImage.height,
        }
      : null,
    backSide:
      !singleSided && backImage
        ? {
            cardId: previewCard.id,
            userId: previewCard.userId,
            side: 'back',
            imageUrl: backImage.dataUrl,
            mimeType: backImage.mimeType,
            width: backImage.width,
            height: backImage.height,
          }
        : null,
    qrCode: qrDataUrl
      ? {
          cardId,
          userId: user?.uid || 'preview',
          publicUrl: getPublicCardUrl(cardId),
          qrImageUrl: qrDataUrl,
        }
      : existingBundle?.qrCode || null,
  };

  const renderOrientationAndFacingControls = (
    side: 'front' | 'back',
    orientation: CardOrientation,
    enhanceMode: CardEnhanceMode,
    hasImage: boolean
  ) => (
    <div className="space-y-2.5 pt-2 border-t border-[#EEF0F6]">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="text-[11px] font-semibold text-[#5B607A]">Orientation</span>
        <div className="inline-flex items-center gap-1 p-1 bg-[#F4F5FA] border border-[#E6E8F0] rounded-xl">
          <button
            type="button"
            onClick={() => void handleOrientationToggle(side, 'horizontal')}
            className={cn(
              'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-all whitespace-nowrap',
              orientation === 'horizontal'
                ? 'bg-white text-[#6558D9] shadow-sm'
                : 'text-[#5B607A] hover:text-[#202234]'
            )}
          >
            <RectangleHorizontal className="w-3.5 h-3.5" />
            Horizontal
          </button>
          <button
            type="button"
            onClick={() => void handleOrientationToggle(side, 'vertical')}
            className={cn(
              'inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs font-semibold cursor-pointer transition-all whitespace-nowrap',
              orientation === 'vertical'
                ? 'bg-white text-[#6558D9] shadow-sm'
                : 'text-[#5B607A] hover:text-[#202234]'
            )}
          >
            <RectangleVertical className="w-3.5 h-3.5" />
            Vertical
          </button>
        </div>
      </div>

      {hasImage && (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-[#5B607A]">
              Card Facing (Top Direction)
            </span>
            <div className="inline-flex items-center gap-1">
              <button
                type="button"
                onClick={() => void handleFacingRotate(side, -90)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#E2E5F0] bg-white hover:bg-[#F8F9FC] text-[11px] font-medium text-[#202234] cursor-pointer whitespace-nowrap"
              >
                <RotateCcw className="w-3 h-3" />
                Left 90°
              </button>
              <button
                type="button"
                onClick={() => void handleFacingRotate(side, 90)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#E2E5F0] bg-white hover:bg-[#F8F9FC] text-[11px] font-medium text-[#202234] cursor-pointer whitespace-nowrap"
              >
                <RotateCw className="w-3 h-3" />
                Right 90°
              </button>
              <button
                type="button"
                onClick={() => void handleFacingRotate(side, 180)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-[#E2E5F0] bg-white hover:bg-[#F8F9FC] text-[11px] font-medium text-[#202234] cursor-pointer whitespace-nowrap"
              >
                <FlipVertical2 className="w-3 h-3 text-[#6558D9]" />
                Flip 180°
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[11px] font-semibold text-[#5B607A]">
              HD & Low-Light Enhancement
            </span>
            <div className="inline-flex items-center gap-1 p-1 bg-[#F4F5FA] border border-[#E6E8F0] rounded-xl">
              {(
                [
                  { id: 'studio', label: 'Studio HD' },
                  { id: 'vivid', label: 'Vivid Boost' },
                  { id: 'none', label: 'Original' },
                ] as const
              ).map((m) => (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => void handleEnhanceModeChange(side, m.id)}
                  className={cn(
                    'px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer transition-all whitespace-nowrap',
                    enhanceMode === m.id
                      ? 'bg-white text-[#6558D9] shadow-sm'
                      : 'text-[#5B607A] hover:text-[#202234]'
                  )}
                >
                  {m.label}
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Button variant="outline" size="sm" onClick={onBack}>
            <ArrowLeft className="w-4 h-4" />
            Back
          </Button>
          <div>
            <h1 className="text-xl sm:text-2xl font-bold text-[#202234]">
              {isEdit ? 'Edit Physical Business Card' : 'Convert Existing Business Card'}
            </h1>
            <p className="text-xs sm:text-sm text-[#5B607A]">
              Auto-crops card edges, restores low-light clarity & true colors, and lets you set orientation and facing for both sides.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="outline"
            size="md"
            onClick={() => handleSave('draft')}
            disabled={savingStatus !== null || isAnyProcessing}
          >
            {savingStatus === 'draft' ? 'Saving...' : 'Save Draft'}
          </Button>
          <Button
            variant="primary"
            size="md"
            onClick={() => handleSave('published')}
            disabled={savingStatus !== null || isAnyProcessing}
          >
            <Check className="w-4 h-4" />
            {savingStatus === 'published' ? 'Publishing...' : 'Publish 3D Card'}
          </Button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Left Controls */}
        <div className="lg:col-span-6 space-y-5">
          {/* Card Name & Double-Sided Toggle */}
          <div className="bg-white border border-[#E6E8F0] rounded-2xl p-5 space-y-4">
            <div>
              <label className="block text-xs font-semibold text-[#202234] mb-1.5">
                Card Label
              </label>
              <input
                type="text"
                value={cardName}
                onChange={(e) => setCardName(e.target.value)}
                placeholder="e.g., Studio Print Card 2026"
                maxLength={120}
                className="w-full px-3.5 py-2.5 rounded-xl border border-[#E2E5F0] bg-[#F8F9FC] text-sm text-[#202234] focus:outline-none focus:ring-2 focus:ring-[#6558D9]/30 focus:bg-white"
              />
            </div>

            <div className="flex items-center justify-between pt-1">
              <div>
                <p className="text-sm font-semibold text-[#202234]">Single-sided card</p>
                <p className="text-xs text-[#5B607A]">
                  Enable if your physical card only has printed artwork on the front.
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={singleSided}
                onClick={() => setSingleSided((s) => !s)}
                className={`relative inline-flex h-6 w-11 shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors ${
                  singleSided ? 'bg-[#6558D9]' : 'bg-[#D5D8E6]'
                }`}
              >
                <span
                  className={`pointer-events-none inline-block h-5 w-5 rounded-full bg-white shadow transition-transform ${
                    singleSided ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>
          </div>

          {/* Smart Universal PDF / File / 2-Card Sheet Importer */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOverSide('smart');
            }}
            onDragLeave={() => setDragOverSide((s) => (s === 'smart' ? null : s))}
            onDrop={(e) => handleDropOnSide('smart', e)}
            className={cn(
              'bg-gradient-to-br from-[#F8F7FF] via-white to-[#F4F8FF] border rounded-2xl p-5 space-y-3 transition-colors',
              dragOverSide === 'smart'
                ? 'border-[#6558D9] ring-2 ring-[#6558D9]/25'
                : 'border-[#DDE0F2]'
            )}
          >
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex items-start gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#6558D9]/10 text-[#6558D9] flex items-center justify-center shrink-0">
                  <FileText className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-sm font-bold text-[#202234]">
                    Quick Convert from PDF or Any File
                  </h2>
                  <p className="text-xs text-[#5B607A]">
                    PDFs keep their exact size and original design with zero auto-cropping. Upload a 2-page PDF (Front + Back), SVG, image, or .vcf.
                  </p>
                </div>
              </div>
            </div>

            {renderingPdf ? (
              <div className="rounded-xl border border-[#6558D9]/30 bg-white/90 p-4 flex items-center gap-3">
                <Sparkles className="w-5 h-5 text-[#6558D9] animate-spin shrink-0" />
                <div>
                  <p className="text-xs font-bold text-[#202234]">
                    Rendering PDF pages at exact size...
                  </p>
                  <p className="text-[11px] text-[#5B607A]">
                    Preserving original colors, typography, and layout
                  </p>
                </div>
              </div>
            ) : (
              <div className="flex flex-wrap items-center gap-2 pt-0.5">
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#202234] text-white text-xs font-medium hover:bg-[#2F324D] cursor-pointer transition-colors">
                  <Upload className="w-3.5 h-3.5" />
                  Upload PDF / File (Both Sides)
                  <input
                    type="file"
                    accept=".pdf,image/*,.svg,.vcf,.vcard"
                    className="hidden"
                    onChange={(e) => {
                      const file = e.target.files?.[0];
                      if (file) void handleSmartUpload(file);
                      e.currentTarget.value = '';
                    }}
                  />
                </label>

                {loadedPdf && (
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => setPdfPickerOpen(true)}
                  >
                    <Layers className="w-3.5 h-3.5 text-[#6558D9]" />
                    Pick / Split PDF Pages ({loadedPdf.totalPages})
                  </Button>
                )}
              </div>
            )}
          </div>

          {/* Front Side Upload */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragOverSide('front');
            }}
            onDragLeave={() => setDragOverSide((s) => (s === 'front' ? null : s))}
            onDrop={(e) => handleDropOnSide('front', e)}
            className={cn(
              'bg-white border rounded-2xl p-5 space-y-4 transition-colors',
              dragOverSide === 'front' ? 'border-[#6558D9] ring-2 ring-[#6558D9]/20' : 'border-[#E6E8F0]'
            )}
          >
            <div>
              <h2 className="text-sm font-bold text-[#202234]">1. Front Side Artwork</h2>
              <p className="text-xs text-[#5B607A]">
                Auto-cropped from any photo & enhanced in true-color Studio HD
              </p>
            </div>

            {processingSides.front ? (
              <div className="border border-[#6558D9]/30 bg-[#F8F7FF] rounded-2xl p-8 text-center space-y-2.5">
                <Sparkles className="w-7 h-7 text-[#6558D9] mx-auto animate-spin" />
                <p className="text-sm font-semibold text-[#202234]">
                  Auto-cropping front card & restoring HD colors...
                </p>
                <p className="text-xs text-[#5B607A]">
                  Removing background, fixing low light, and sharpening crisp print text
                </p>
              </div>
            ) : frontImage ? (
              <div className="space-y-3">
                <div className="rounded-xl border border-[#E2E5F0] bg-[#F8F9FC] p-3 flex items-center justify-center max-h-52 overflow-hidden relative">
                  <img
                    src={frontImage.dataUrl}
                    alt="Front preview"
                    className="max-h-44 object-contain rounded-lg shadow-sm"
                  />
                  <span className="absolute bottom-2 right-2 text-[11px] font-mono font-semibold text-[#35B99B] bg-white/95 px-2 py-0.5 rounded-md border border-[#E6E8F0] tabular-nums">
                    {frontImage.width}×{frontImage.height} HD
                  </span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <Button variant="primary" size="sm" onClick={() => setCropTarget('front')}>
                    <Crop className="w-3.5 h-3.5" />
                    Adjust Crop / Corners
                  </Button>
                  {frontOriginal && (
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => void runAutoCropPipeline('front', frontOriginal)}
                    >
                      <Scan className="w-3.5 h-3.5 text-[#6558D9]" />
                      Auto-Crop
                    </Button>
                  )}
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E2E5F0] bg-white hover:bg-[#F8F9FC] text-xs font-medium text-[#202234] cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    Replace
                    <input
                      type="file"
                      accept="image/*,.pdf,.svg"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleIncomingPhoto('front', file);
                        e.currentTarget.value = '';
                      }}
                    />
                  </label>
                  <Button variant="outline" size="sm" onClick={() => openCameraForSide('front')}>
                    <Camera className="w-3.5 h-3.5" />
                    Retake
                  </Button>
                  {frontOriginal && frontOriginal.dataUrl !== frontImage.dataUrl && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={async () => {
                        setFrontQuad(FULL_IMAGE_QUAD);
                        setFrontCropSpec(null);
                        const fullHd = await cropRectToHdCard(
                          frontOriginal.dataUrl,
                          { x: 0, y: 0, width: 1, height: 1 },
                          { enhanceMode: frontEnhance }
                        );
                        setFrontImage(await orientCardToMatch(fullHd, frontOrientation));
                      }}
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      Full
                    </Button>
                  )}
                </div>
              </div>
            ) : (
              <div className="border-2 border-dashed border-[#D5D9EA] rounded-2xl p-6 text-center space-y-3 bg-[#F8F9FC]/60">
                <ImageIcon className="w-8 h-8 text-[#6558D9] mx-auto" />
                <p className="text-xs text-[#5B607A]">
                  Drag & drop, upload, or snap a photo of your front card — we’ll auto-crop the background and boost clarity into Studio HD
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2">
                  <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#6558D9] text-white text-xs font-medium hover:bg-[#574BC5] cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    Upload Front Image
                    <input
                      type="file"
                      accept="image/*,.pdf,.svg"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) void handleIncomingPhoto('front', file);
                        e.currentTarget.value = '';
                      }}
                    />
                  </label>
                  <Button variant="outline" size="sm" onClick={() => openCameraForSide('front')}>
                    <Camera className="w-3.5 h-3.5" />
                    Use Camera
                  </Button>
                </div>
              </div>
            )}

            {renderOrientationAndFacingControls(
              'front',
              frontOrientation,
              frontEnhance,
              Boolean(frontImage)
            )}
          </div>

          {/* Back Side Upload */}
          {!singleSided && (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setDragOverSide('back');
              }}
              onDragLeave={() => setDragOverSide((s) => (s === 'back' ? null : s))}
              onDrop={(e) => handleDropOnSide('back', e)}
              className={cn(
                'bg-white border rounded-2xl p-5 space-y-4 transition-colors',
                dragOverSide === 'back' ? 'border-[#3285E8] ring-2 ring-[#3285E8]/20' : 'border-[#E6E8F0]'
              )}
            >
              <div>
                <h2 className="text-sm font-bold text-[#202234]">2. Back Side Artwork</h2>
                <p className="text-xs text-[#5B607A]">
                  Independent orientation, facing & Studio HD auto-crop for the reverse side
                </p>
              </div>

              {processingSides.back ? (
                <div className="border border-[#3285E8]/30 bg-[#F4F8FF] rounded-2xl p-8 text-center space-y-2.5">
                  <Sparkles className="w-7 h-7 text-[#3285E8] mx-auto animate-spin" />
                  <p className="text-sm font-semibold text-[#202234]">
                    Auto-cropping back card & restoring HD colors...
                  </p>
                  <p className="text-xs text-[#5B607A]">
                    Removing background, fixing low light, and sharpening crisp print text
                  </p>
                </div>
              ) : backImage ? (
                <div className="space-y-3">
                  <div className="rounded-xl border border-[#E2E5F0] bg-[#F8F9FC] p-3 flex items-center justify-center max-h-52 overflow-hidden relative">
                    <img
                      src={backImage.dataUrl}
                      alt="Back preview"
                      className="max-h-44 object-contain rounded-lg shadow-sm"
                    />
                    <span className="absolute bottom-2 right-2 text-[11px] font-mono font-semibold text-[#35B99B] bg-white/95 px-2 py-0.5 rounded-md border border-[#E6E8F0] tabular-nums">
                      {backImage.width}×{backImage.height} HD
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button variant="primary" size="sm" onClick={() => setCropTarget('back')}>
                      <Crop className="w-3.5 h-3.5" />
                      Adjust Crop / Corners
                    </Button>
                    {backOriginal && (
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() => void runAutoCropPipeline('back', backOriginal)}
                      >
                        <Scan className="w-3.5 h-3.5 text-[#3285E8]" />
                        Auto-Crop
                      </Button>
                    )}
                    <label className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#E2E5F0] bg-white hover:bg-[#F8F9FC] text-xs font-medium text-[#202234] cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      Replace
                      <input
                        type="file"
                        accept="image/*,.pdf,.svg"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void handleIncomingPhoto('back', file);
                          e.currentTarget.value = '';
                        }}
                      />
                    </label>
                    <Button variant="outline" size="sm" onClick={() => openCameraForSide('back')}>
                      <Camera className="w-3.5 h-3.5" />
                      Retake
                    </Button>
                    {backOriginal && backOriginal.dataUrl !== backImage.dataUrl && (
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={async () => {
                          setBackQuad(FULL_IMAGE_QUAD);
                          setBackCropSpec(null);
                          const fullHd = await cropRectToHdCard(
                            backOriginal.dataUrl,
                            { x: 0, y: 0, width: 1, height: 1 },
                            { enhanceMode: backEnhance }
                          );
                          setBackImage(await orientCardToMatch(fullHd, backOrientation));
                        }}
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Full
                      </Button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="border-2 border-dashed border-[#D5D9EA] rounded-2xl p-6 text-center space-y-3 bg-[#F8F9FC]/60">
                  <ImageIcon className="w-8 h-8 text-[#3285E8] mx-auto" />
                  <p className="text-xs text-[#5B607A]">
                    Drag & drop, upload, or photograph the back side — auto-cropped and enhanced automatically
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#3285E8] text-white text-xs font-medium hover:bg-[#2774D1] cursor-pointer">
                      <Upload className="w-3.5 h-3.5" />
                      Upload Back Image
                      <input
                        type="file"
                        accept="image/*,.pdf,.svg"
                        className="hidden"
                        onChange={(e) => {
                          const file = e.target.files?.[0];
                          if (file) void handleIncomingPhoto('back', file);
                          e.currentTarget.value = '';
                        }}
                      />
                    </label>
                    <Button variant="outline" size="sm" onClick={() => openCameraForSide('back')}>
                      <Camera className="w-3.5 h-3.5" />
                      Use Camera
                    </Button>
                  </div>
                </div>
              )}

              {renderOrientationAndFacingControls(
                'back',
                backOrientation,
                backEnhance,
                Boolean(backImage)
              )}
            </div>
          )}

          {/* Optional Clickable Contact Actions */}
          <div className="bg-white border border-[#E6E8F0] rounded-2xl overflow-hidden">
            <button
              type="button"
              onClick={() => setShowContactFields((v) => !v)}
              className="w-full px-5 py-4 flex items-center justify-between text-left hover:bg-[#F8F9FC] transition-colors cursor-pointer"
            >
              <div>
                <p className="text-sm font-bold text-[#202234]">
                  Optional Clickable Contact Actions
                </p>
                <p className="text-xs text-[#5B607A]">
                  Displayed separately below your card on the public page (never alters card artwork)
                </p>
              </div>
              {showContactFields ? (
                <ChevronUp className="w-4 h-4 text-[#5B607A]" />
              ) : (
                <ChevronDown className="w-4 h-4 text-[#5B607A]" />
              )}
            </button>

            {showContactFields && (
              <div className="px-5 pb-5 pt-2 border-t border-[#EEF0F6] grid grid-cols-1 sm:grid-cols-2 gap-3">
                <input
                  type="text"
                  placeholder="Card Holder Name"
                  value={contact.fullName}
                  onChange={(e) => setContact({ ...contact, fullName: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-[#E2E5F0] text-sm"
                />
                <input
                  type="text"
                  placeholder="Company Name"
                  value={contact.companyName}
                  onChange={(e) => setContact({ ...contact, companyName: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-[#E2E5F0] text-sm"
                />
                <input
                  type="text"
                  placeholder="Designation / Role"
                  value={contact.designation}
                  onChange={(e) => setContact({ ...contact, designation: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-[#E2E5F0] text-sm"
                />
                <input
                  type="tel"
                  placeholder="Phone Number"
                  value={contact.phone}
                  onChange={(e) => setContact({ ...contact, phone: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-[#E2E5F0] text-sm"
                />
                <input
                  type="email"
                  placeholder="Email Address"
                  value={contact.email}
                  onChange={(e) => setContact({ ...contact, email: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-[#E2E5F0] text-sm"
                />
                <input
                  type="url"
                  placeholder="Website URL"
                  value={contact.website}
                  onChange={(e) => setContact({ ...contact, website: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-[#E2E5F0] text-sm"
                />
                <input
                  type="url"
                  placeholder="LinkedIn URL"
                  value={contact.linkedinUrl}
                  onChange={(e) => setContact({ ...contact, linkedinUrl: e.target.value })}
                  className="px-3 py-2 rounded-xl border border-[#E2E5F0] text-sm sm:col-span-2"
                />
              </div>
            )}
          </div>
        </div>

        {/* Right Live 3D Studio Preview */}
        <div className="lg:col-span-6 lg:sticky lg:top-6 bg-gradient-to-b from-[#F4F5FB] to-white border border-[#E6E8F0] rounded-3xl p-6 sm:p-8 space-y-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-[#202234]">Interactive 3D Card Stage</h2>
            <span className="text-xs text-[#5B607A]">
              {activeSide === 'front'
                ? `Front · ${frontOrientation === 'vertical' ? 'Vertical' : 'Horizontal'}`
                : `Back · ${backOrientation === 'vertical' ? 'Vertical' : 'Horizontal'}`}
            </span>
          </div>
          <InteractiveCard3D
            bundle={previewBundle}
            controlledSide={activeSide}
            onSideChange={setActiveSide}
          />

          <CardStageSaveAndQrPanel
            cardId={cardId}
            cardName={cardName}
            canSave={Boolean(frontImage) && (singleSided || Boolean(backImage))}
            isBusy={isAnyProcessing}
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

      {/* Modals */}
      <CameraCaptureModal
        open={cameraTarget !== null}
        onClose={() => {
          cameraTargetRef.current = null;
          setCameraTarget(null);
        }}
        sideLabel={cameraTarget === 'back' ? 'Back' : 'Front'}
        onCapture={(dataUrl) => {
          const target = cameraTargetRef.current ?? cameraTarget;
          if (target) {
            void handleIncomingPhoto(target, dataUrl);
          }
        }}
      />

      {cropTarget && (
        <ImageCropModal
          open={true}
          onClose={() => setCropTarget(null)}
          title={`Adjust ${cropTarget === 'front' ? 'Front' : 'Back'} Card Crop & HD Clarity`}
          imageUrl={
            cropTarget === 'front'
              ? frontImage?.dataUrl || ''
              : backImage?.dataUrl || ''
          }
          originalImageUrl={
            cropTarget === 'front'
              ? frontOriginal?.dataUrl || frontImage?.dataUrl
              : backOriginal?.dataUrl || backImage?.dataUrl
          }
          initialOrientation={cropTarget === 'front' ? frontOrientation : backOrientation}
          initialEnhanceMode={cropTarget === 'front' ? frontEnhance : backEnhance}
          onOrientationChange={(nextOrientation) => {
            orientLockedRef.current[cropTarget] = true;
            if (cropTarget === 'front') setFrontOrientation(nextOrientation);
            else setBackOrientation(nextOrientation);
          }}
          onEnhanceModeChange={(nextMode) => {
            if (cropTarget === 'front') setFrontEnhance(nextMode);
            else setBackEnhance(nextMode);
          }}
          onApply={(res, meta) => {
            const target = cropTarget;
            const resolvedOrientation: CardOrientation =
              res.height > res.width ? 'vertical' : 'horizontal';
            orientLockedRef.current[target] = true;
            if (target === 'front') {
              setFrontImage(res);
              setFrontOrientation(resolvedOrientation);
              if (meta?.quad) setFrontQuad(meta.quad);
              if (meta?.workingDataUrl) {
                setFrontCropSpec({
                  workingDataUrl: meta.workingDataUrl,
                  rect: meta.rect,
                  quad: meta.quad,
                });
              }
              setActiveSide('front');
            } else {
              setBackImage(res);
              setBackOrientation(resolvedOrientation);
              setSingleSided(false);
              if (meta?.quad) setBackQuad(meta.quad);
              if (meta?.workingDataUrl) {
                setBackCropSpec({
                  workingDataUrl: meta.workingDataUrl,
                  rect: meta.rect,
                  quad: meta.quad,
                });
              }
              setActiveSide('back');
            }
            notify(`${target === 'front' ? 'Front' : 'Back'} HD card crop applied`, {
              description: `${res.width} × ${res.height}px crystal-clear output`,
              variant: 'success',
            });
          }}
        />
      )}

      <PdfPageSelectorModal
        open={pdfPickerOpen}
        onClose={() => setPdfPickerOpen(false)}
        pdfDoc={loadedPdf}
        initialFrontPage={pdfPickerDefaults.front}
        initialBackPage={pdfPickerDefaults.back}
        onApplySelection={({ front, back, label }) => {
          void (async () => {
            const tasks: Promise<void>[] = [];
            if (front) {
              tasks.push(applyExactOriginalToSide('front', front));
            }
            if (back) {
              setSingleSided(false);
              tasks.push(applyExactOriginalToSide('back', back));
            }
            await Promise.all(tasks);
            if (label) {
              notify(label, {
                description: 'Preserved at exact size & original PDF design.',
                variant: 'success',
              });
            }
          })();
        }}
      />
    </div>
  );
}
