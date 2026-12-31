import type {
  AnswerJson,
  DragDropBlockData,
  FillBlankBlockData,
  LectureBlock,
  McqBlockData,
  NatBlockData,
  ScqBlockData,
  TrueFalseBlockData,
} from '@/types/database';
import { normalizeAnswerText } from '@/lib/word-cloud';

function seededShuffle<T>(items: T[], seedStr: string): T[] {
  const arr = [...items];
  let seed = 0;
  for (let i = 0; i < seedStr.length; i += 1) {
    seed = (seed * 31 + seedStr.charCodeAt(i)) >>> 0;
  }
  for (let i = arr.length - 1; i > 0; i -= 1) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const j = seed % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  // Ensure order actually differs when array length > 1
  if (
    arr.length > 1 &&
    arr.every((val, idx) => JSON.stringify(val) === JSON.stringify(items[idx]))
  ) {
    [arr[0], arr[1]] = [arr[1], arr[0]];
  }
  return arr;
}

export function sanitizeBlockForStudent(
  block: LectureBlock,
  revealAnswer: boolean
): LectureBlock {
  if (revealAnswer) {
    if (block.type === 'drag_drop') {
      const data = block.content_json as DragDropBlockData;
      return {
        ...block,
        content_json: {
          ...data,
          shuffledRights: data.pairs
            ? seededShuffle(
                data.pairs.map((p) => p.right),
                block.id
              )
            : [],
          shuffledSteps: data.steps ? seededShuffle(data.steps, block.id) : [],
        },
      };
    }
    return block;
  }

  switch (block.type) {
    case 'scq': {
      const data = block.content_json as ScqBlockData;
      return {
        ...block,
        content_json: {
          prompt: data.prompt ?? '',
          options: data.options ?? [],
        },
      };
    }
    case 'mcq': {
      const data = block.content_json as McqBlockData;
      return {
        ...block,
        content_json: {
          prompt: data.prompt ?? '',
          options: data.options ?? [],
        },
      };
    }
    case 'true_false': {
      const data = block.content_json as TrueFalseBlockData;
      return {
        ...block,
        content_json: {
          prompt: data.prompt ?? '',
        },
      };
    }
    case 'nat': {
      const data = block.content_json as NatBlockData;
      return {
        ...block,
        content_json: {
          prompt: data.prompt ?? '',
          mode: data.mode ?? 'text',
          placeholder: data.placeholder ?? '',
        },
      };
    }
    case 'drag_drop': {
      const data = block.content_json as DragDropBlockData;
      const pairs = data.pairs ?? [];
      const steps = data.steps ?? [];
      return {
        ...block,
        content_json: {
          prompt: data.prompt ?? '',
          variant: data.variant ?? 'match_pairs',
          pairs: pairs.map((p) => ({ id: p.id, left: p.left, right: '' })),
          shuffledRights: seededShuffle(
            pairs.map((p) => p.right),
            block.id
          ),
          shuffledSteps: seededShuffle(steps, block.id),
        },
      };
    }
    case 'fill_blank': {
      const data = block.content_json as FillBlankBlockData;
      return {
        ...block,
        content_json: {
          prompt: data.prompt ?? '',
          template: data.template ?? '',
        },
      };
    }
    default:
      return block;
  }
}

export interface GradeResult {
  isCorrect: boolean | null;
  pointsAwarded: number;
  normalizedText: string | null;
}

export function gradeBlockResponse(
  block: LectureBlock,
  answer: AnswerJson
): GradeResult {
  const maxPoints = Math.max(0, block.points ?? 10);

  switch (block.type) {
    case 'scq': {
      const data = block.content_json as ScqBlockData;
      const submitted = (answer as { selectedIndex?: number }).selectedIndex;
      const isCorrect =
        typeof submitted === 'number' && submitted === data.correctIndex;
      return {
        isCorrect,
        pointsAwarded: isCorrect ? maxPoints : 0,
        normalizedText: null,
      };
    }
    case 'mcq': {
      const data = block.content_json as McqBlockData;
      const submitted = Array.from(
        new Set((answer as { selectedIndices?: number[] }).selectedIndices ?? [])
      ).sort((a, b) => a - b);
      const expected = Array.from(new Set(data.correctIndices ?? [])).sort(
        (a, b) => a - b
      );
      const isCorrect =
        expected.length > 0 &&
        submitted.length === expected.length &&
        submitted.every((val, idx) => val === expected[idx]);
      return {
        isCorrect,
        pointsAwarded: isCorrect ? maxPoints : 0,
        normalizedText: null,
      };
    }
    case 'true_false': {
      const data = block.content_json as TrueFalseBlockData;
      const submitted = (answer as { value?: boolean }).value;
      const isCorrect =
        typeof submitted === 'boolean' && submitted === data.correctBoolean;
      return {
        isCorrect,
        pointsAwarded: isCorrect ? maxPoints : 0,
        normalizedText: null,
      };
    }
    case 'nat': {
      const data = block.content_json as NatBlockData;
      const rawText = ((answer as { text?: string }).text ?? '').trim();
      const normalized = normalizeAnswerText(rawText);

      let isCorrect = false;
      if (data.mode === 'numeric' && typeof data.numericTarget === 'number') {
        const parsed = Number(rawText);
        const tol = data.numericTolerance ?? 0.01;
        if (!Number.isNaN(parsed) && Number.isFinite(parsed)) {
          isCorrect = Math.abs(parsed - data.numericTarget) <= tol;
        }
      }
      if (!isCorrect && Array.isArray(data.acceptedAnswers)) {
        const acceptedSet = new Set(
          data.acceptedAnswers
            .map((a) => normalizeAnswerText(a))
            .filter(Boolean)
        );
        isCorrect = acceptedSet.has(normalized);
      }

      return {
        isCorrect,
        pointsAwarded: isCorrect ? maxPoints : 0,
        normalizedText: normalized,
      };
    }
    case 'drag_drop': {
      const data = block.content_json as DragDropBlockData;
      if (data.variant === 'order_steps') {
        const order = (answer as { order?: string[] }).order ?? [];
        const expected = data.steps ?? [];
        const isCorrect =
          expected.length > 0 &&
          order.length === expected.length &&
          order.every((step, idx) => step === expected[idx]);
        return {
          isCorrect,
          pointsAwarded: isCorrect ? maxPoints : 0,
          normalizedText: null,
        };
      }
      const pairs = data.pairs ?? [];
      const matches = (answer as { matches?: Record<string, string> }).matches ?? {};
      const isCorrect =
        pairs.length > 0 &&
        pairs.every(
          (p) =>
            (matches[p.id] ?? '').trim().toLowerCase() ===
            p.right.trim().toLowerCase()
        );
      return {
        isCorrect,
        pointsAwarded: isCorrect ? maxPoints : 0,
        normalizedText: null,
      };
    }
    case 'fill_blank': {
      const data = block.content_json as FillBlankBlockData;
      const blanks = (answer as { blanks?: string[] }).blanks ?? [];
      const expectedList = data.acceptedPerBlank ?? [];
      const isCorrect =
        expectedList.length > 0 &&
        blanks.length >= expectedList.length &&
        expectedList.every((acceptedSpec, idx) => {
          const submittedNorm = normalizeAnswerText(blanks[idx] ?? '');
          const rawOptions = acceptedSpec
            .split('|')
            .map((s) => s.trim().toLowerCase());
          const normOptions = acceptedSpec
            .split('|')
            .map((s) => normalizeAnswerText(s));
          const submittedRaw = (blanks[idx] ?? '').trim().toLowerCase();
          return (
            rawOptions.includes(submittedRaw) ||
            (submittedNorm !== '' && normOptions.includes(submittedNorm))
          );
        });
      return {
        isCorrect,
        pointsAwarded: isCorrect ? maxPoints : 0,
        normalizedText: null,
      };
    }
    case 'poll':
    default:
      return {
        isCorrect: null,
        pointsAwarded: 0,
        normalizedText: null,
      };
  }
}

export function formatAnswerSummary(
  block: LectureBlock | undefined,
  answer: AnswerJson
): string {
  if (!block) return JSON.stringify(answer);

  switch (block.type) {
    case 'scq': {
      const data = block.content_json as ScqBlockData;
      const idx = (answer as { selectedIndex?: number }).selectedIndex;
      if (typeof idx === 'number' && data.options?.[idx]) {
        return data.options[idx];
      }
      return 'No selection';
    }
    case 'mcq': {
      const data = block.content_json as McqBlockData;
      const idxs = (answer as { selectedIndices?: number[] }).selectedIndices ?? [];
      return idxs
        .map((i) => data.options?.[i] ?? `Option ${i + 1}`)
        .join(', ');
    }
    case 'true_false': {
      const val = (answer as { value?: boolean }).value;
      return typeof val === 'boolean' ? (val ? 'True' : 'False') : '—';
    }
    case 'nat': {
      return (answer as { text?: string }).text ?? '';
    }
    case 'fill_blank': {
      const blanks = (answer as { blanks?: string[] }).blanks ?? [];
      return blanks.join(' / ');
    }
    case 'drag_drop': {
      const data = block.content_json as DragDropBlockData;
      if (data.variant === 'order_steps') {
        return ((answer as { order?: string[] }).order ?? []).join(' → ');
      }
      const matches = (answer as { matches?: Record<string, string> }).matches ?? {};
      return (data.pairs ?? [])
        .map((p) => `${p.left} → ${matches[p.id] ?? '?'}`)
        .join('; ');
    }
    case 'poll': {
      const data = block.content_json as McqBlockData;
      if (typeof (answer as { selectedIndex?: number }).selectedIndex === 'number') {
        const idx = (answer as { selectedIndex: number }).selectedIndex;
        return data.options?.[idx] ?? `Option ${idx + 1}`;
      }
      const idxs = (answer as { selectedIndices?: number[] }).selectedIndices ?? [];
      return idxs.map((i) => data.options?.[i] ?? `Option ${i + 1}`).join(', ');
    }
    default:
      return JSON.stringify(answer);
  }
}
