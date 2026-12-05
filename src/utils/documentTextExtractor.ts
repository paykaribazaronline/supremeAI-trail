const MAX_EXTRACTED_CHARS = 120_000;

export async function extractDocumentTextFromFile(
  file: File,
  signal?: AbortSignal
): Promise<string> {
  if (signal?.aborted) {
    throw new DOMException('Aborted', 'AbortError');
  }

  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (ext === 'pdf' || file.type === 'application/pdf') {
    try {
      const pdfjs = await import('pdfjs-dist');
      const arrayBuffer = await file.arrayBuffer();
      if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

      const doc = await pdfjs.getDocument({ data: new Uint8Array(arrayBuffer) }).promise;
      const pages: string[] = [];
      let totalLen = 0;

      for (let p = 1; p <= doc.numPages; p += 1) {
        if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');
        const page = await doc.getPage(p);
        const content = await page.getTextContent();
        const pageText = content.items
          .map((item) => ('str' in item && typeof item.str === 'string' ? item.str : ''))
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim();
        if (pageText) {
          pages.push(pageText);
          totalLen += pageText.length;
          if (totalLen >= MAX_EXTRACTED_CHARS) break;
        }
      }
      return pages.join('\n\n').slice(0, MAX_EXTRACTED_CHARS);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') throw err;
      return '';
    }
  }

  const rawText = await file.text();
  if (signal?.aborted) throw new DOMException('Aborted', 'AbortError');

  return rawText.length > MAX_EXTRACTED_CHARS ? rawText.slice(0, MAX_EXTRACTED_CHARS) : rawText;
}
