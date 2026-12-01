import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  QrCode,
  RefreshCw,
  Upload,
} from 'lucide-react';
import { Button } from './ui/Button';
import { extractCardSlugFromScan } from '../lib/utils';
import { getCardBundle } from '../lib/cardService';
import { loadImage, readFileAsDataUrl } from '../lib/imageUtils';

interface QrScannerPageProps {
  onCardScanned: (slug: string) => void;
}

export function QrScannerPage({ onCardScanned }: QrScannerPageProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const rafRef = useRef<number | null>(null);
  const processingRef = useRef(false);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [scanResult, setScanResult] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [manualInput, setManualInput] = useState('');

  const stopCamera = useCallback(() => {
    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  const handleDecodedPayload = useCallback(
    async (rawText: string) => {
      if (processingRef.current) return;
      processingRef.current = true;
      try {
        const slug = extractCardSlugFromScan(rawText);
        if (!slug) {
          setScanResult({
            type: 'error',
            message: 'Invalid QR code. Please scan a Tapfolio digital business card QR.',
          });
          return;
        }
        const bundle = await getCardBundle(slug);
        if (!bundle || bundle.card.status !== 'published') {
          setScanResult({
            type: 'error',
            message: 'This Tapfolio card could not be found or is currently unpublished.',
          });
          return;
        }
        setScanResult({
          type: 'success',
          message: `Found "${bundle.card.cardName}". Opening card...`,
        });
        stopCamera();
        setTimeout(() => {
          onCardScanned(bundle.card.slug);
        }, 450);
      } finally {
        setTimeout(() => {
          processingRef.current = false;
        }, 1200);
      }
    },
    [onCardScanned, stopCamera]
  );

  const startCamera = useCallback(async () => {
    setCameraError(null);
    setScanResult(null);
    stopCamera();

    try {
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Camera access is not available in this browser.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: facingMode },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
        setCameraActive(true);

        const scanFrame = () => {
          const video = videoRef.current;
          const canvas = canvasRef.current;
          if (!video || !canvas || !streamRef.current) return;

          if (video.readyState === video.HAVE_ENOUGH_DATA && video.videoWidth > 0) {
            canvas.width = video.videoWidth;
            canvas.height = video.videoHeight;
            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
              const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
              const code = jsQR(imgData.data, imgData.width, imgData.height, {
                inversionAttempts: 'dontInvert',
              });
              if (code?.data) {
                void handleDecodedPayload(code.data);
              }
            }
          }
          rafRef.current = requestAnimationFrame(scanFrame);
        };
        rafRef.current = requestAnimationFrame(scanFrame);
      }
    } catch (err) {
      setCameraError(
        err instanceof Error
          ? err.message
          : 'Camera permission denied. Upload a QR image below instead.'
      );
      setCameraActive(false);
    }
  }, [facingMode, handleDecodedPayload, stopCamera]);

  useEffect(() => {
    void startCamera();
    return () => stopCamera();
  }, [startCamera, stopCamera]);

  const handleUploadQrImage = async (file: File) => {
    setScanResult(null);
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const img = await loadImage(dataUrl);
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth;
      canvas.height = img.naturalHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas unavailable');
      ctx.drawImage(img, 0, 0);
      const imgData = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const code = jsQR(imgData.data, imgData.width, imgData.height, {
        inversionAttempts: 'attemptBoth',
      });
      if (!code?.data) {
        setScanResult({
          type: 'error',
          message: 'No readable QR code was detected in that image.',
        });
        return;
      }
      await handleDecodedPayload(code.data);
    } catch (err) {
      setScanResult({
        type: 'error',
        message: err instanceof Error ? err.message : 'Unable to scan uploaded image.',
      });
    }
  };

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-[#202234] tracking-tight">Scan QR Code</h1>
        <p className="text-sm text-[#5B607A] mt-0.5">
          Point your camera at a Tapfolio QR code or upload a QR image to view and save a card to your wallet.
        </p>
      </div>

      {scanResult && (
        <div
          className={`rounded-2xl p-4 border flex items-center gap-3 text-sm ${
            scanResult.type === 'success'
              ? 'bg-[#35B99B]/10 border-[#35B99B]/40 text-[#1F6E5C]'
              : 'bg-red-50 border-red-200 text-red-700'
          }`}
        >
          {scanResult.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 shrink-0" />
          ) : (
            <AlertCircle className="w-5 h-5 shrink-0" />
          )}
          <span className="font-medium">{scanResult.message}</span>
        </div>
      )}

      {/* Camera Scanner Viewport */}
      <div className="bg-white border border-[#E6E8F0] rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="relative rounded-2xl overflow-hidden bg-[#202234] aspect-[4/3] sm:aspect-[16/10] flex items-center justify-center">
          <video
            ref={videoRef}
            playsInline
            muted
            className={`w-full h-full object-cover ${cameraActive ? 'opacity-100' : 'opacity-0'}`}
          />
          <canvas ref={canvasRef} className="hidden" />

          {cameraActive ? (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="w-52 h-52 sm:w-64 sm:h-64 rounded-2xl border-2 border-[#35B99B] shadow-[0_0_0_9999px_rgba(32,34,52,0.45)]" />
            </div>
          ) : (
            <div className="absolute inset-0 flex flex-col items-center justify-center text-center p-6 text-white space-y-3">
              <Camera className="w-10 h-10 text-[#A6AAC2]" />
              <p className="text-sm font-medium max-w-sm">
                {cameraError || 'Starting device camera...'}
              </p>
              <Button variant="secondary" size="sm" onClick={() => void startCamera()}>
                <RefreshCw className="w-4 h-4" />
                Retry Camera
              </Button>
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={() => setFacingMode((m) => (m === 'environment' ? 'user' : 'environment'))}
            >
              <RefreshCw className="w-4 h-4" />
              Switch Camera
            </Button>
          </div>

          <label className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#6558D9] text-white text-xs font-medium hover:bg-[#574BC5] cursor-pointer">
            <Upload className="w-4 h-4" />
            Upload QR Image
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) void handleUploadQrImage(file);
              }}
            />
          </label>
        </div>
      </div>

      {/* Paste Card Link Fallback */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (manualInput.trim()) void handleDecodedPayload(manualInput);
        }}
        className="bg-white border border-[#E6E8F0] rounded-2xl p-5 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center"
      >
        <div className="flex items-center gap-2.5 flex-1">
          <QrCode className="w-5 h-5 text-[#6558D9] shrink-0" />
          <input
            type="text"
            value={manualInput}
            onChange={(e) => setManualInput(e.target.value)}
            placeholder="Or paste a Tapfolio card link or ID..."
            className="w-full py-2 text-sm text-[#202234] focus:outline-none"
          />
        </div>
        <Button type="submit" variant="outline" size="sm">
          Open Card
        </Button>
      </form>
    </div>
  );
}
