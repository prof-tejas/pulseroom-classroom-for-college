import type { BlockType, SlideTransitionType } from '@/types/database';

export interface ImportedSlideDraft {
  id: string;
  selected: boolean;
  type: BlockType;
  title: string;
  markdown: string;
  bullets: string[];
  speakerNotes?: string;
  imageDataUrl?: string;
  transition: SlideTransitionType;
}

async function inflateRawBytes(compressed: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Browser DecompressionStream API is unavailable.');
  }
  const stream = new Blob([new Uint8Array(compressed)])
    .stream()
    .pipeThrough(new DecompressionStream('deflate-raw'));
  const buffer = await new Response(stream).arrayBuffer();
  return new Uint8Array(buffer);
}

/**
 * Lightweight zero-dependency ZIP reader for .pptx Office Open XML archives.
 */
async function readZipEntries(buffer: ArrayBuffer): Promise<Map<string, Uint8Array>> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  // Locate End of Central Directory (signature 0x06054b50)
  let eocdOffset = -1;
  const minOffset = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= minOffset; i -= 1) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdOffset = i;
      break;
    }
  }
  if (eocdOffset === -1) {
    throw new Error('Invalid PPTX / ZIP archive.');
  }

  const totalEntries = view.getUint16(eocdOffset + 10, true);
  let cdOffset = view.getUint32(eocdOffset + 16, true);
  const entries = new Map<string, Uint8Array>();
  const decoder = new TextDecoder('utf-8');

  for (let i = 0; i < totalEntries; i += 1) {
    if (view.getUint32(cdOffset, true) !== 0x02014b50) break;

    const method = view.getUint16(cdOffset + 10, true);
    const compressedSize = view.getUint32(cdOffset + 20, true);
    const fileNameLen = view.getUint16(cdOffset + 28, true);
    const extraLen = view.getUint16(cdOffset + 30, true);
    const commentLen = view.getUint16(cdOffset + 32, true);
    const localHeaderOffset = view.getUint32(cdOffset + 42, true);

    const fileName = decoder.decode(
      bytes.subarray(cdOffset + 46, cdOffset + 46 + fileNameLen)
    );

    const lfhNameLen = view.getUint16(localHeaderOffset + 26, true);
    const lfhExtraLen = view.getUint16(localHeaderOffset + 28, true);
    const dataStart = localHeaderOffset + 30 + lfhNameLen + lfhExtraLen;
    const rawSlice = bytes.subarray(dataStart, dataStart + compressedSize);

    if (method === 0) {
      entries.set(fileName, rawSlice);
    } else if (method === 8) {
      const inflated = await inflateRawBytes(rawSlice);
      entries.set(fileName, inflated);
    }

    cdOffset += 46 + fileNameLen + extraLen + commentLen;
  }

  return entries;
}

export async function compressImageBlobToDataUrl(
  blob: Blob,
  maxWidth = 1280,
  quality = 0.82
): Promise<string> {
  if (blob.type === 'image/svg+xml') {
    const svgText = await blob.text();
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgText)}`;
  }

  const bitmapUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Image load failed'));
      el.src = bitmapUrl;
    });

    const scale = img.width > maxWidth ? maxWidth / img.width : 1;
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas unavailable');
    ctx.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL('image/webp', quality);
  } finally {
    URL.revokeObjectURL(bitmapUrl);
  }
}

function mimeFromExt(path: string): string {
  const lower = path.toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.svg')) return 'image/svg+xml';
  if (lower.endsWith('.gif')) return 'image/gif';
  return 'image/png';
}

function extractParagraphsFromXml(xmlStr: string): string[] {
  const parser = new DOMParser();
  const doc = parser.parseFromString(xmlStr, 'application/xml');
  const paragraphs = Array.from(doc.getElementsByTagName('a:p'));
  const lines: string[] = [];

  for (const p of paragraphs) {
    const runs = Array.from(p.getElementsByTagName('a:t'));
    const text = runs.map((r) => r.textContent ?? '').join('').trim();
    if (text) lines.push(text);
  }
  return lines;
}

export async function parsePptxToSlides(
  file: File,
  defaultTransition: SlideTransitionType = 'slide'
): Promise<ImportedSlideDraft[]> {
  const buffer = await file.arrayBuffer();
  const entries = await readZipEntries(buffer);
  const decoder = new TextDecoder('utf-8');

  const slideNames = Array.from(entries.keys())
    .filter((name) => /^ppt\/slides\/slide\d+\.xml$/i.test(name))
    .sort((a, b) => {
      const na = Number(a.match(/slide(\d+)\.xml/i)?.[1] ?? 0);
      const nb = Number(b.match(/slide(\d+)\.xml/i)?.[1] ?? 0);
      return na - nb;
    });

  if (slideNames.length === 0) {
    throw new Error('No slides found inside this .pptx file.');
  }

  const drafts: ImportedSlideDraft[] = [];

  for (let i = 0; i < slideNames.length; i += 1) {
    const slidePath = slideNames[i];
    const slideNum = slidePath.match(/slide(\d+)\.xml/i)?.[1] ?? String(i + 1);
    const rawXml = decoder.decode(entries.get(slidePath)!);
    const lines = extractParagraphsFromXml(rawXml);

    const title = lines[0] ?? `Slide ${slideNum}`;
    const bodyLines = lines.slice(1);

    // Notes if present
    const notesKey = `ppt/notesSlides/notesSlide${slideNum}.xml`;
    let speakerNotes: string | undefined;
    const notesRaw = entries.get(notesKey);
    if (notesRaw) {
      const notesLines = extractParagraphsFromXml(decoder.decode(notesRaw))
        .filter((line) => line !== slideNum);
      if (notesLines.length > 0) {
        speakerNotes = notesLines.join('\n');
      }
    }

    // Embedded media image if slide references one
    let imageDataUrl: string | undefined;
    const relsKey = `ppt/slides/_rels/slide${slideNum}.xml.rels`;
    const relsRaw = entries.get(relsKey);
    if (relsRaw) {
      const relsXml = decoder.decode(relsRaw);
      const parser = new DOMParser();
      const relDoc = parser.parseFromString(relsXml, 'application/xml');
      const rels = Array.from(relDoc.getElementsByTagName('Relationship'));
      for (const rel of rels) {
        const target = rel.getAttribute('Target') ?? '';
        if (target.includes('../media/')) {
          const mediaPath = `ppt/${target.replace('../', '')}`;
          const mediaBytes = entries.get(mediaPath);
          if (mediaBytes) {
            try {
              const blob = new Blob([new Uint8Array(mediaBytes)], {
                type: mimeFromExt(mediaPath),
              });
              imageDataUrl = await compressImageBlobToDataUrl(blob, 1100, 0.8);
              break;
            } catch {
              // Skip unreadable binary media formats such as EMF/WMF
            }
          }
        }
      }
    }

    const markdown =
      bodyLines.length <= 2
        ? bodyLines.join('\n\n')
        : '';

    drafts.push({
      id: `pptx-${i}-${Date.now()}`,
      selected: true,
      type: 'content',
      title,
      markdown:
        markdown ||
        (imageDataUrl
          ? ''
          : `### ${title}\n\n${bodyLines[0] ?? ''}`),
      bullets: bodyLines.length > 2 ? bodyLines : [],
      speakerNotes,
      imageDataUrl,
      transition: defaultTransition,
    });
  }

  return drafts;
}

export async function parseImagesToSlides(
  files: File[],
  defaultTransition: SlideTransitionType = 'fade'
): Promise<ImportedSlideDraft[]> {
  const sorted = [...files].sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true })
  );
  const drafts: ImportedSlideDraft[] = [];

  for (let i = 0; i < sorted.length; i += 1) {
    const file = sorted[i];
    const dataUrl = await compressImageBlobToDataUrl(file, 1280, 0.82);
    const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ');
    drafts.push({
      id: `img-${i}-${Date.now()}`,
      selected: true,
      type: 'content',
      title: cleanName || `Slide ${i + 1}`,
      markdown: '',
      bullets: [],
      imageDataUrl: dataUrl,
      transition: defaultTransition,
    });
  }

  return drafts;
}

export function parseMarkdownToSlides(
  rawMarkdown: string,
  defaultTransition: SlideTransitionType = 'slide'
): ImportedSlideDraft[] {
  const trimmed = rawMarkdown.trim();
  if (!trimmed) return [];

  const chunks = trimmed.includes('\n---')
    ? trimmed.split(/\n---+\s*\n/g)
    : trimmed.split(/\n(?=# )/g);

  return chunks
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk, i) => {
      const lines = chunk.split('\n');
      const headingLine = lines.find((l) => /^#{1,3}\s+/.test(l.trim()));
      const title = headingLine
        ? headingLine.replace(/^#{1,3}\s+/, '').trim()
        : `Slide ${i + 1}`;
      return {
        id: `md-${i}-${Date.now()}`,
        selected: true,
        type: 'content',
        title,
        markdown: chunk,
        bullets: [],
        transition: defaultTransition,
      };
    });
}
