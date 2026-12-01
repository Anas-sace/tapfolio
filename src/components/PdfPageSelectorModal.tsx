import React, { useEffect, useState } from 'react';
import {
  Check,
  Columns2,
  FileText,
  Rows2,
  Sparkles,
} from 'lucide-react';
import { Dialog } from './ui/Dialog';
import { Button } from './ui/Button';
import type { PdfDocumentLoadResult } from '../lib/documentUpload';
import type { ProcessedImageResult } from '../lib/imageUtils';
import { sliceImageHalf } from '../lib/documentUpload';
import { cn } from '../lib/utils';

interface PdfPageSelectorModalProps {
  open: boolean;
  onClose: () => void;
  pdfDoc: PdfDocumentLoadResult | null;
  initialFrontPage?: number | null;
  initialBackPage?: number | null;
  onApplySelection: (selection: {
    front: ProcessedImageResult | null;
    back: ProcessedImageResult | null;
    label?: string;
  }) => void;
}

export function PdfPageSelectorModal({
  open,
  onClose,
  pdfDoc,
  initialFrontPage = 1,
  initialBackPage = 2,
  onApplySelection,
}: PdfPageSelectorModalProps) {
  const [frontPage, setFrontPage] = useState<number | null>(initialFrontPage);
  const [backPage, setBackPage] = useState<number | null>(initialBackPage);
  const [splitting, setSplitting] = useState(false);

  useEffect(() => {
    if (!open || !pdfDoc) return;
    const total = pdfDoc.pages.length;
    setFrontPage(
      initialFrontPage && initialFrontPage <= total ? initialFrontPage : total >= 1 ? 1 : null
    );
    setBackPage(
      initialBackPage && initialBackPage <= total
        ? initialBackPage
        : total >= 2
          ? 2
          : null
    );
  }, [open, pdfDoc, initialFrontPage, initialBackPage]);

  if (!pdfDoc) return null;

  const toProcessed = (pageNum: number | null): ProcessedImageResult | null => {
    if (!pageNum) return null;
    const p = pdfDoc.pages.find((pg) => pg.pageNumber === pageNum);
    if (!p) return null;
    return {
      dataUrl: p.dataUrl,
      mimeType: p.mimeType,
      width: p.width,
      height: p.height,
    };
  };

  const handleApplyPages = () => {
    onApplySelection({
      front: toProcessed(frontPage),
      back: toProcessed(backPage),
    });
    onClose();
  };

  const handleSplitSinglePage = async (axis: 'vertical' | 'horizontal') => {
    const targetPage = toProcessed(frontPage ?? 1) ?? toProcessed(1);
    if (!targetPage) return;
    setSplitting(true);
    try {
      const [first, second] =
        axis === 'vertical'
          ? await Promise.all([
              sliceImageHalf(targetPage, { x: 0, y: 0, width: 1, height: 0.5 }),
              sliceImageHalf(targetPage, { x: 0, y: 0.5, width: 1, height: 0.5 }),
            ])
          : await Promise.all([
              sliceImageHalf(targetPage, { x: 0, y: 0, width: 0.5, height: 1 }),
              sliceImageHalf(targetPage, { x: 0.5, y: 0, width: 0.5, height: 1 }),
            ]);

      onApplySelection({
        front: first,
        back: second,
        label:
          axis === 'vertical'
            ? 'Split page (Top → Front, Bottom → Back)'
            : 'Split page (Left → Front, Right → Back)',
      });
      onClose();
    } finally {
      setSplitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Convert PDF Pages into 3D Digital Card"
      description={`${pdfDoc.fileName} · ${pdfDoc.totalPages} page${pdfDoc.totalPages === 1 ? '' : 's'} rendered in crisp print HD`}
      maxWidthClass="max-w-3xl"
    >
      <div className="space-y-5">
        {/* Quick Split Helper when both cards are on a single page */}
        <div className="bg-[#F8F9FC] border border-[#E6E8F0] rounded-2xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5">
            <FileText className="w-4 h-4 text-[#6558D9] shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-bold text-[#202234]">
                Both cards on one PDF page?
              </p>
              <p className="text-[11px] text-[#5B607A]">
                Split Page {frontPage ?? 1} into Front and Back while preserving exact size and original PDF design.
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              disabled={splitting}
              onClick={() => void handleSplitSinglePage('vertical')}
            >
              <Rows2 className="w-3.5 h-3.5 text-[#6558D9]" />
              Split Top / Bottom
            </Button>
            <Button
              variant="outline"
              size="sm"
              disabled={splitting}
              onClick={() => void handleSplitSinglePage('horizontal')}
            >
              <Columns2 className="w-3.5 h-3.5 text-[#3285E8]" />
              Split Left / Right
            </Button>
          </div>
        </div>

        {/* Rendered Page Thumbnails */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4 max-h-[380px] overflow-y-auto pr-1">
          {pdfDoc.pages.map((page) => {
            const isFront = frontPage === page.pageNumber;
            const isBack = backPage === page.pageNumber;
            return (
              <div
                key={page.pageNumber}
                className={cn(
                  'rounded-2xl border p-3 bg-white flex flex-col justify-between gap-3 transition-all',
                  isFront
                    ? 'border-[#6558D9] ring-2 ring-[#6558D9]/20'
                    : isBack
                      ? 'border-[#3285E8] ring-2 ring-[#3285E8]/20'
                      : 'border-[#E6E8F0]'
                )}
              >
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-[#202234]">Page {page.pageNumber}</span>
                    <span className="font-mono text-[10px] text-[#5B607A] tabular-nums">
                      {page.width}×{page.height}
                    </span>
                  </div>
                  <div className="aspect-[1.55/1] rounded-xl bg-[#F4F5FA] border border-[#E6E8F0] overflow-hidden flex items-center justify-center p-1.5">
                    <img
                      src={page.dataUrl}
                      alt={`PDF page ${page.pageNumber}`}
                      className="max-w-full max-h-full object-contain rounded"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    onClick={() =>
                      setFrontPage((prev) => (prev === page.pageNumber ? null : page.pageNumber))
                    }
                    className={cn(
                      'px-2 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap',
                      isFront
                        ? 'bg-[#6558D9] text-white'
                        : 'bg-[#F4F5FA] text-[#5B607A] hover:text-[#202234]'
                    )}
                  >
                    {isFront ? '✓ Front' : 'Set Front'}
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      setBackPage((prev) => (prev === page.pageNumber ? null : page.pageNumber))
                    }
                    className={cn(
                      'px-2 py-1.5 rounded-lg text-[11px] font-semibold cursor-pointer transition-colors whitespace-nowrap',
                      isBack
                        ? 'bg-[#3285E8] text-white'
                        : 'bg-[#F4F5FA] text-[#5B607A] hover:text-[#202234]'
                    )}
                  >
                    {isBack ? '✓ Back' : 'Set Back'}
                  </button>
                </div>
              </div>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-[#EEF0F6]">
          <p className="text-xs text-[#5B607A]">
            {frontPage ? `Front: Page ${frontPage}` : 'Front: Unchanged'}
            {' · '}
            {backPage ? `Back: Page ${backPage}` : 'Back: Single-sided / Unchanged'}
          </p>

          <div className="flex items-center gap-2">
            <Button variant="ghost" size="sm" onClick={onClose}>
              Cancel
            </Button>
            <Button
              variant="primary"
              size="md"
              disabled={splitting || (!frontPage && !backPage)}
              onClick={handleApplyPages}
            >
              {splitting ? (
                <Sparkles className="w-4 h-4 animate-spin" />
              ) : (
                <Check className="w-4 h-4" />
              )}
              Convert Selected Pages
            </Button>
          </div>
        </div>
      </div>
    </Dialog>
  );
}
