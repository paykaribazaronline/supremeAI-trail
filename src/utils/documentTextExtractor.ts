/**
 * বাংলা মন্তব্য: ক্লায়েন্ট-সাইড ডকুমেন্ট টেক্সট এক্সট্রাক্টর (PDF, টেক্সট, CSV, JSON ইত্যাদি)।
 */
export async function extractDocumentTextFromFile(
  file: File,
  signal?: AbortSignal
): Promise<string> {
  if (!file || signal?.aborted) return '';

  const name = file.name.toLowerCase();
  const mime = (file.type || '').toLowerCase();

  if (mime === 'application/pdf' || name.endsWith('.pdf')) {
    try {
      const pdfjs = await import('pdfjs-dist');
      const data = new Uint8Array(await file.arrayBuffer());
      if (signal?.aborted) return '';
      const loadingTask = pdfjs.getDocument({ data, useWorkerFetch: false, isEvalSupported: false });
      const pdf = await loadingTask.promise;
      const pages: string[] = [];
      const maxPages = Math.min(pdf.numPages, 40);
      for (let p = 1; p <= maxPages; p += 1) {
        if (signal?.aborted) return '';
        const page = await pdf.getPage(p);
        const textContent = await page.getTextContent();
        const pageText = textContent.items
          .map((item) => ('str' in item ? String(item.str) : ''))
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (pageText) pages.push(pageText);
      }
      return pages.join('\n\n').trim();
    } catch {
      return '';
    }
  }

  try {
    const raw = await file.text();
    if (signal?.aborted) return '';
    return raw.slice(0, 200_000).trim();
  } catch {
    return '';
  }
}
