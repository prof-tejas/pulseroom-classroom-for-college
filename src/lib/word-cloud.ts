export interface WordCloudEntry {
  key: string;
  label: string;
  count: number;
  percentage: number;
  fontSizePx: number;
  fontWeight: number;
  toneIndex: number;
}

function singularizeToken(token: string): string {
  // Keep short words, numbers, and scientific/latin terms ending in ss/us/is intact
  if (/^-?\d+(\.\d+)?$/.test(token)) return token;
  if (token.length <= 3) return token;
  if (/(ss|us|is|os)$/.test(token)) return token;
  if (token.endsWith('ies') && token.length > 4) {
    return `${token.slice(0, -3)}y`;
  }
  if (
    token.endsWith('xes') ||
    token.endsWith('zes') ||
    token.endsWith('ches') ||
    token.endsWith('shes')
  ) {
    return token.slice(0, -2);
  }
  if (token.endsWith('s') && !token.endsWith('ss')) {
    return token.slice(0, -1);
  }
  return token;
}

/**
 * Normalizes student short-answer responses so similar phrasings cluster cleanly
 * (e.g., "Coulomb's Law", "coulombs law", "Coulomb Law" -> "coulomb law").
 */
export function normalizeAnswerText(raw: string): string {
  if (!raw) return '';
  let text = raw.trim().toLowerCase();

  // Normalize curly apostrophes/quotes
  text = text.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"');

  // If purely numeric, canonicalize decimal formatting (e.g. "42.0" -> "42")
  if (/^[+-]?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(text)) {
    const num = Number(text);
    if (!Number.isNaN(num) && Number.isFinite(num)) {
      return String(num);
    }
  }

  // Strip English possessive endings ('s or s')
  text = text.replace(/'s\b/g, '').replace(/s'\b/g, 's');

  // Replace remaining punctuation (except hyphens inside words/numbers and dots in decimals)
  text = text.replace(/[^a-z0-9.\s+-]/g, ' ');
  text = text.replace(/(^|\s)[.+]+|[.+]+(\s|$)/g, ' ');

  const tokens = text
    .split(/\s+/)
    .map((t) => singularizeToken(t.trim()))
    .filter(Boolean);

  return tokens.join(' ');
}

export function buildWordCloudClusters(
  rawAnswers: Array<{ rawText: string; normalizedText?: string | null }>
): WordCloudEntry[] {
  const buckets = new Map<
    string,
    { count: number; variants: Map<string, number> }
  >();

  for (const item of rawAnswers) {
    const cleaned = item.rawText.trim();
    if (!cleaned) continue;

    const key =
      (item.normalizedText && item.normalizedText.trim()) ||
      normalizeAnswerText(cleaned);
    if (!key) continue;

    let bucket = buckets.get(key);
    if (!bucket) {
      bucket = { count: 0, variants: new Map() };
      buckets.set(key, bucket);
    }
    bucket.count += 1;
    bucket.variants.set(cleaned, (bucket.variants.get(cleaned) ?? 0) + 1);
  }

  if (buckets.size === 0) return [];

  const total = Array.from(buckets.values()).reduce((s, b) => s + b.count, 0);
  const counts = Array.from(buckets.values()).map((b) => b.count);
  const minCount = Math.min(...counts);
  const maxCount = Math.max(...counts);

  const entries: WordCloudEntry[] = [];
  let idx = 0;

  for (const [key, bucket] of buckets.entries()) {
    // Pick most common original casing, preferring title-cased variants on ties
    let bestLabel = key;
    let bestVotes = -1;
    for (const [variant, votes] of bucket.variants.entries()) {
      const hasUpper = /[A-Z]/.test(variant);
      const score = votes * 10 + (hasUpper ? 1 : 0);
      if (score > bestVotes) {
        bestVotes = score;
        bestLabel = variant;
      }
    }

    const ratio =
      maxCount === minCount
        ? 0.75
        : (bucket.count - minCount) / (maxCount - minCount);

    const fontSizePx = Math.round(14 + ratio * 28); // 14px .. 42px
    const fontWeight = ratio >= 0.65 ? 800 : ratio >= 0.35 ? 700 : 500;

    entries.push({
      key,
      label: bestLabel,
      count: bucket.count,
      percentage: total > 0 ? Math.round((bucket.count / total) * 100) : 0,
      fontSizePx,
      fontWeight,
      toneIndex: idx % 5,
    });
    idx += 1;
  }

  // Sort by count descending, then interleave highest & medium/low cleanly for a balanced cloud
  entries.sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
  return entries;
}
