import type {
  BlockType,
  ImageLayout,
  ImportanceLevel,
  SlideTransitionType,
} from '@/types/database';

export interface ImportedSlideDraft {
  id: string;
  selected: boolean;
  type: BlockType;
  title: string;
  markdown: string;
  bullets: string[];
  speakerNotes?: string;
  intuitionMarkdown?: string;
  importanceLevel?: ImportanceLevel;
  imageLayout?: ImageLayout;
  imageScalePct?: number;
  imageDataUrl?: string;
  points?: number;
  extraContent?: Record<string, unknown>;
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

function parseStepsBlock(stepsText: string): string[] {
  const lines = stepsText.split('\n');
  const steps: string[] = [];
  let current: string[] = [];
  let inFence = false;
  let inMath = false;

  const isNewStepStart = (line: string): string | null => {
    const numMatch = line.match(/^\s*(?:Step\s+\d+\s*[:.-]|\d+[.)])\s+(.*)$/i);
    if (numMatch) return numMatch[1];
    const dashStepMatch = line.match(/^\s*[-*]\s+\*\*Step\s*\d*[:.]?\*\*\s*(.*)$/i);
    if (dashStepMatch) return `**Step:** ${dashStepMatch[1]}`;
    const bulletMatch = line.match(/^\s*[-*]\s+(.*)$/);
    if (bulletMatch && current.length === 0) return bulletMatch[1];
    if (/^\s*[-*]\s+(?!\s)/.test(line) && current.length > 0 && !line.trim().startsWith('|')) {
      return line.replace(/^\s*[-*]\s+/, '');
    }
    return null;
  };

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed.startsWith('```')) inFence = !inFence;
    if (trimmed === '$$') inMath = !inMath;

    if (!inFence && !inMath) {
      const started = isNewStepStart(rawLine);
      if (started !== null) {
        if (current.length > 0) {
          steps.push(current.join('\n').trim());
        }
        current = [started];
        continue;
      }
    }

    if (current.length > 0) {
      current.push(rawLine.replace(/^\s{2,4}/, ''));
    } else if (trimmed) {
      current.push(trimmed);
    }
  }

  if (current.length > 0) {
    steps.push(current.join('\n').trim());
  }

  return steps.filter(Boolean);
}

export function parseMarkdownToSlides(
  rawMarkdown: string,
  defaultTransition: SlideTransitionType = 'slide'
): ImportedSlideDraft[] {
  const trimmed = rawMarkdown.trim();
  if (!trimmed) return [];

  const chunks =
    trimmed.includes('\n---') || trimmed.startsWith('---')
      ? trimmed.split(/\n---+\s*\n/g)
      : trimmed.split(/\n(?=# )/g);

  return chunks
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk, i) => {
      let working = chunk;

      // Detect Importance tag
      let importanceLevel: ImportanceLevel = 'none';
      if (/\[(MOST\s*IMP|PRIORITY:\s*MOST\s*IMP)\]/i.test(working)) {
        importanceLevel = 'most_important';
        working = working.replace(/\[(MOST\s*IMP|PRIORITY:\s*MOST\s*IMP)\]/gi, '');
      } else if (/\[(IMP|PRIORITY:\s*IMP)\]/i.test(working)) {
        importanceLevel = 'important';
        working = working.replace(/\[(IMP|PRIORITY:\s*IMP)\]/gi, '');
      }

      // Detect Layout + scale directive e.g. [LAYOUT: right 45%]
      let imageLayout: ImageLayout = 'top';
      let imageScalePct: number | undefined;
      const layoutMatch = working.match(
        /\[LAYOUT:\s*(left|right|top)(?:\s+(\d{2,3})%?)?\s*\]/i
      );
      if (layoutMatch) {
        imageLayout = layoutMatch[1].toLowerCase() as ImageLayout;
        if (layoutMatch[2]) {
          imageScalePct = Math.max(25, Math.min(100, Number(layoutMatch[2])));
        }
        working = working.replace(layoutMatch[0], '');
      }

      // Detect optional points
      let points: number | undefined;
      const ptsMatch = working.match(/\[POINTS:\s*(\d+)\s*\]/i);
      if (ptsMatch) {
        points = Number(ptsMatch[1]);
        working = working.replace(ptsMatch[0], '');
      }

      // Detect interactive block type tag
      let type: BlockType = 'content';
      const typeMatch = working.match(
        /\[(?:TYPE:\s*)?(SCQ|MCQ|TF|TRUE_FALSE|NAT|POLL|CONTENT)\]/i
      );
      if (typeMatch) {
        const tag = typeMatch[1].toUpperCase();
        if (tag === 'SCQ') type = 'scq';
        else if (tag === 'MCQ') type = 'mcq';
        else if (tag === 'TF' || tag === 'TRUE_FALSE') type = 'true_false';
        else if (tag === 'NAT') type = 'nat';
        else if (tag === 'POLL') type = 'poll';
        working = working.replace(typeMatch[0], '');
      }

      const lines = working.trim().split('\n');
      const headingIdx = lines.findIndex((l) => /^#{1,3}\s+/.test(l.trim()));
      const title =
        headingIdx >= 0
          ? lines[headingIdx].replace(/^#{1,3}\s+/, '').trim()
          : `Slide ${i + 1}`;
      const bodyWithoutHeading =
        headingIdx >= 0
          ? [...lines.slice(0, headingIdx), ...lines.slice(headingIdx + 1)]
              .join('\n')
              .trim()
          : working.trim();

      // Extract [NOTES] and [INTUITION] sections if present
      let speakerNotes: string | undefined;
      let intuitionMarkdown: string | undefined;
      let bodyText = bodyWithoutHeading;

      const notesSplit = bodyText.split(/\n\[NOTES\]\s*\n/i);
      if (notesSplit.length > 1) {
        bodyText = notesSplit[0].trim();
        speakerNotes = notesSplit.slice(1).join('\n').trim();
      }

      const intuitionSplit = bodyText.split(/\n\[INTUITION\]\s*\n/i);
      if (intuitionSplit.length > 1) {
        bodyText = intuitionSplit[0].trim();
        intuitionMarkdown = intuitionSplit.slice(1).join('\n').trim();
      }

      // Parse quiz types cleanly
      if (type === 'scq' || type === 'mcq' || type === 'poll') {
        const optionLines: string[] = [];
        const correctIndices: number[] = [];
        const promptLines: string[] = [];
        let explanation: string | undefined;

        for (const line of bodyText.split('\n')) {
          const checkOpt = line.match(/^\s*[-*]\s+\[( |x|X)\]\s+(.*)$/);
          const plainOpt =
            type === 'poll' ? line.match(/^\s*[-*]\s+(.*)$/) : null;
          const expMatch = line.match(/^Explanation:\s*(.*)$/i);
          if (expMatch) {
            explanation = expMatch[1].trim();
          } else if (checkOpt) {
            const idx = optionLines.length;
            optionLines.push(checkOpt[2].trim());
            if (checkOpt[1].toLowerCase() === 'x') correctIndices.push(idx);
          } else if (plainOpt) {
            optionLines.push(plainOpt[1].trim());
          } else {
            promptLines.push(line);
          }
        }

        return {
          id: `md-${i}-${Date.now()}`,
          selected: true,
          type,
          title,
          markdown: '',
          bullets: [],
          speakerNotes,
          intuitionMarkdown,
          importanceLevel,
          points: points ?? (type === 'poll' ? 0 : 10),
          extraContent:
            type === 'poll'
              ? {
                  prompt: promptLines.join('\n').trim() || title,
                  options: optionLines.length >= 2 ? optionLines : ['Yes', 'No'],
                }
              : type === 'mcq'
                ? {
                    prompt: promptLines.join('\n').trim() || title,
                    options: optionLines.length >= 2 ? optionLines : ['Option A', 'Option B'],
                    correctIndices: correctIndices.length ? correctIndices : [0],
                    explanation,
                  }
                : {
                    prompt: promptLines.join('\n').trim() || title,
                    options: optionLines.length >= 2 ? optionLines : ['Option A', 'Option B'],
                    correctIndex: correctIndices[0] ?? 0,
                    explanation,
                  },
          transition: defaultTransition,
        };
      }

      if (type === 'true_false') {
        let correctBoolean = true;
        let explanation: string | undefined;
        const promptLines: string[] = [];
        for (const line of bodyText.split('\n')) {
          const ansMatch = line.match(/^Answer:\s*(true|false)\s*$/i);
          const expMatch = line.match(/^Explanation:\s*(.*)$/i);
          if (ansMatch) correctBoolean = ansMatch[1].toLowerCase() === 'true';
          else if (expMatch) explanation = expMatch[1].trim();
          else promptLines.push(line);
        }
        return {
          id: `md-${i}-${Date.now()}`,
          selected: true,
          type: 'true_false',
          title,
          markdown: '',
          bullets: [],
          speakerNotes,
          intuitionMarkdown,
          importanceLevel,
          points: points ?? 10,
          extraContent: {
            prompt: promptLines.join('\n').trim() || title,
            correctBoolean,
            explanation,
          },
          transition: defaultTransition,
        };
      }

      if (type === 'nat') {
        let mode: 'text' | 'numeric' = 'text';
        let acceptedAnswers: string[] = [];
        let numericAnswer: number | undefined;
        let tolerance = 0.05;
        let explanation: string | undefined;
        const promptLines: string[] = [];
        for (const line of bodyText.split('\n')) {
          const modeMatch = line.match(/^Mode:\s*(text|numeric)\s*$/i);
          const accMatch = line.match(/^Accepted:\s*(.*)$/i);
          const tolMatch = line.match(/^Tolerance:\s*([\d.]+)\s*$/i);
          const expMatch = line.match(/^Explanation:\s*(.*)$/i);
          if (modeMatch) mode = modeMatch[1].toLowerCase() as 'text' | 'numeric';
          else if (accMatch) {
            acceptedAnswers = accMatch[1]
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean);
            const firstNum = Number(acceptedAnswers[0]);
            if (Number.isFinite(firstNum) && mode === 'numeric') {
              numericAnswer = firstNum;
            }
          } else if (tolMatch) tolerance = Number(tolMatch[1]) || 0.05;
          else if (expMatch) explanation = expMatch[1].trim();
          else promptLines.push(line);
        }
        return {
          id: `md-${i}-${Date.now()}`,
          selected: true,
          type: 'nat',
          title,
          markdown: '',
          bullets: [],
          speakerNotes,
          intuitionMarkdown,
          importanceLevel,
          points: points ?? 10,
          extraContent: {
            prompt: promptLines.join('\n').trim() || title,
            mode,
            acceptedAnswers,
            numericAnswer,
            tolerance,
            explanation,
          },
          transition: defaultTransition,
        };
      }

      // Standard or Structured Content Slide (supports [STEPS])
      const stepsSplit = bodyText.split(/\n\[STEPS\]\s*\n/i);
      if (stepsSplit.length > 1) {
        const introMd = stepsSplit[0].trim();
        const stepsMd = stepsSplit.slice(1).join('\n').trim();
        const parsedBullets = parseStepsBlock(stepsMd);
        return {
          id: `md-${i}-${Date.now()}`,
          selected: true,
          type: 'content',
          title,
          markdown: introMd,
          bullets: parsedBullets,
          speakerNotes,
          intuitionMarkdown,
          importanceLevel,
          imageLayout,
          imageScalePct,
          transition: defaultTransition,
        };
      }

      return {
        id: `md-${i}-${Date.now()}`,
        selected: true,
        type: 'content',
        title,
        markdown: headingIdx >= 0 ? working : chunk,
        bullets: [],
        speakerNotes,
        intuitionMarkdown,
        importanceLevel,
        imageLayout,
        imageScalePct,
        transition: defaultTransition,
      };
    });
}
