import type { ChatAttachment } from '../types';
import { isBanglaAppLanguage } from './appLanguage';

export interface OcrProgressUpdate {
  status: string;
  progress: number;
  currentImage: number;
  totalImages: number;
}

export interface BrowserOcrResult {
  text: string;
  hasReadableText: boolean;
  confidence: number;
}

export function normalizeExtractedOcrText(raw: string): string {
  return String(raw || '')
    .replace(/\r\n/g, '\n')
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

export function buildOcrExplanationPrompt(
  extractedText: string,
  originalUserQuestion?: string | null,
  lang: 'en' | 'bn' = 'en'
): string {
  const cleanOcr = normalizeExtractedOcrText(extractedText);
  const userQ = String(originalUserQuestion || '').trim();
  if (isBanglaAppLanguage(lang)) {
    return (
      `নিচের লেখাটি ছবি থেকে ব্রাউজার OCR দিয়ে সংগ্রহ করা হয়েছে:\n\n` +
      `"""\n${cleanOcr}\n"""\n\n` +
      (userQ ? `ব্যবহারকারীর প্রশ্ন: ${userQ}\n` : '') +
      `অনুগ্রহ করে লেখাটি পরিষ্কারভাবে ব্যাখ্যা ও সমাধান করুন।`
    );
  }
  return (
    `The following text was extracted from the attached image(s) via browser OCR:\n\n` +
    `"""\n${cleanOcr}\n"""\n\n` +
    (userQ ? `User question: ${userQ}\n` : '') +
    `Please explain and answer based on this extracted text.`
  );
}

export async function extractTextFromImages(
  images: ChatAttachment[],
  onProgress?: (update: OcrProgressUpdate) => void
): Promise<BrowserOcrResult> {
  if (!images.length) {
    return { text: '', hasReadableText: false, confidence: 0 };
  }

  const { createWorker } = await import('tesseract.js');
  const totalImages = images.length;
  const collected: string[] = [];
  let confidenceSum = 0;

  for (let i = 0; i < totalImages; i += 1) {
    const img = images[i];
    onProgress?.({
      status: 'recognizing',
      progress: Math.round((i / totalImages) * 100),
      currentImage: i + 1,
      totalImages,
    });

    const worker = await createWorker('eng+ben', undefined, {
      logger: (m: { status?: string; progress?: number }) => {
        if (typeof m.progress === 'number') {
          const overall = Math.round(((i + m.progress) / totalImages) * 100);
          onProgress?.({
            status: m.status || 'recognizing',
            progress: Math.min(99, Math.max(5, overall)),
            currentImage: i + 1,
            totalImages,
          });
        }
      },
    });
    try {
      const src = img.data.startsWith('data:')
        ? img.data
        : `data:${img.mimeType || 'image/png'};base64,${img.data}`;
      const res = await worker.recognize(src);
      const clean = normalizeExtractedOcrText(res.data?.text || '');
      if (clean) {
        collected.push(totalImages > 1 ? `[Image ${i + 1}: ${img.name}]\n${clean}` : clean);
      }
      confidenceSum += Number(res.data?.confidence) || 0;
    } finally {
      await worker.terminate();
    }
  }

  onProgress?.({
    status: 'done',
    progress: 100,
    currentImage: totalImages,
    totalImages,
  });

  const merged = normalizeExtractedOcrText(collected.join('\n\n'));
  return {
    text: merged,
    hasReadableText: merged.length >= 2,
    confidence: Math.round(confidenceSum / totalImages),
  };
}
