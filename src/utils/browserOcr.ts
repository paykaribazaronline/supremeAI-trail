import type { ChatAttachment } from '../types';

export interface OcrProgressUpdate {
  status: string;
  progress: number;
  currentImage: number;
  totalImages: number;
  index?: number;
  total?: number;
}

export interface OcrExtractionResult {
  text: string;
  hasReadableText: boolean;
  imageCount: number;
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
  userPrompt?: string,
  langOrFiles?: string | string[]
): string {
  const cleanText = normalizeExtractedOcrText(extractedText);
  const label = Array.isArray(langOrFiles) && langOrFiles.length > 0
    ? ` (${langOrFiles.join(', ')})`
    : '';
  const question = String(userPrompt || '').trim();
  if (!cleanText) return question;
  const fallbackInstruction =
    typeof langOrFiles === 'string' && langOrFiles.startsWith('bn')
      ? 'সংযুক্ত ছবি থেকে উদ্ধার করা টেক্সটটি বিশ্লেষণ করে ব্যাখ্যা করো।'
      : 'Analyze and explain the extracted text from the attached image.';
  return [
    question || fallbackInstruction,
    '',
    `[OCR Extracted Text${label}]`,
    cleanText,
  ].join('\n');
}

/**
 * বাংলা মন্তব্য: ব্রাউজার-সাইড OCR (Tesseract.js ডায়নামিক লোড) — ব্যর্থ হলে নিরাপদে খালি ফলাফল রিটার্ন করে।
 */
export async function extractTextFromImages(
  attachments: ReadonlyArray<ChatAttachment>,
  onProgress?: (update: OcrProgressUpdate) => void
): Promise<OcrExtractionResult> {
  const images = attachments.filter(
    (att) => typeof att?.mimeType === 'string' && att.mimeType.toLowerCase().startsWith('image/')
  );
  if (images.length === 0) {
    return { text: '', hasReadableText: false, imageCount: 0 };
  }

  try {
    const tesseract = await import('tesseract.js');
    const results: string[] = [];
    for (let i = 0; i < images.length; i += 1) {
      const att = images[i];
      const src = att.data.startsWith('data:')
        ? att.data
        : `data:${att.mimeType};base64,${att.data}`;
      onProgress?.({
        index: i,
        total: images.length,
        currentImage: i + 1,
        totalImages: images.length,
        status: 'recognizing',
        progress: 0,
      });
      const res = await tesseract.recognize(src, 'eng+ben', {
        logger: (m: { status?: string; progress?: number }) => {
          onProgress?.({
            index: i,
            total: images.length,
            currentImage: i + 1,
            totalImages: images.length,
            status: m.status || 'recognizing',
            progress: typeof m.progress === 'number' ? Math.round(m.progress * 100) : 0,
          });
        },
      });
      const text = normalizeExtractedOcrText(res?.data?.text || '');
      if (text) results.push(text);
    }
    const combined = normalizeExtractedOcrText(results.join('\n\n'));
    return {
      text: combined,
      hasReadableText: combined.length > 0,
      imageCount: images.length,
    };
  } catch {
    return { text: '', hasReadableText: false, imageCount: images.length };
  }
}
