import type {
  CompoundGrouping,
  SubdivisionMode,
  TimeSignatureDefinition,
} from '../types/metronome';

export const MIN_METRONOME_BPM = 30;
export const MAX_METRONOME_BPM = 300;

export const TIME_SIGNATURES: TimeSignatureDefinition[] = [
  {
    id: '2/4',
    label: '2/4',
    numerator: 2,
    denominator: 4,
    isCompound: false,
    beatsPerMainGroup: 1,
    defaultAccents: [true, false],
  },
  {
    id: '3/4',
    label: '3/4',
    numerator: 3,
    denominator: 4,
    isCompound: false,
    beatsPerMainGroup: 1,
    defaultAccents: [true, false, false],
  },
  {
    id: '4/4',
    label: '4/4',
    numerator: 4,
    denominator: 4,
    isCompound: false,
    beatsPerMainGroup: 1,
    defaultAccents: [true, false, false, false],
  },
  {
    id: '5/4',
    label: '5/4',
    numerator: 5,
    denominator: 4,
    isCompound: false,
    beatsPerMainGroup: 1,
    defaultAccents: [true, false, false, true, false],
  },
  {
    id: '6/8',
    label: '6/8',
    numerator: 6,
    denominator: 8,
    isCompound: true,
    beatsPerMainGroup: 3,
    defaultAccents: [true, false, false, true, false, false],
  },
  {
    id: '7/8',
    label: '7/8',
    numerator: 7,
    denominator: 8,
    isCompound: true,
    beatsPerMainGroup: 2,
    defaultAccents: [true, false, false, true, false, true, false],
  },
  {
    id: '9/8',
    label: '9/8',
    numerator: 9,
    denominator: 8,
    isCompound: true,
    beatsPerMainGroup: 3,
    defaultAccents: [true, false, false, true, false, false, true, false, false],
  },
  {
    id: '12/8',
    label: '12/8',
    numerator: 12,
    denominator: 8,
    isCompound: true,
    beatsPerMainGroup: 3,
    defaultAccents: [
      true,
      false,
      false,
      true,
      false,
      false,
      true,
      false,
      false,
      true,
      false,
      false,
    ],
  },
];

export function getTimeSignature(id: string): TimeSignatureDefinition {
  return TIME_SIGNATURES.find((sig) => sig.id === id) ?? TIME_SIGNATURES[2]!;
}

export function clampMetronomeBpm(bpm: number): number {
  if (!Number.isFinite(bpm)) return 120;
  return Math.min(MAX_METRONOME_BPM, Math.max(MIN_METRONOME_BPM, Math.round(bpm)));
}

export function getSubdivisionFactor(subdivision: SubdivisionMode): number {
  switch (subdivision) {
    case 'quarter':
      return 1;
    case 'eighth':
      return 2;
    case 'triplet':
      return 3;
    case 'sixteenth':
      return 4;
  }
}

/**
 * Returns the duration of one beat step (numerator unit) in seconds.
 * Simple /4 meters always use quarter-note BPM.
 * Compound /8 meters use either dotted-quarter grouping (3 eighths per beat, or 2 eighths for 7/8 quarter basis)
 * or direct eighth-note pulse depending on compoundGrouping.
 */
export function getStepDurationSeconds(
  bpm: number,
  sig: TimeSignatureDefinition,
  compoundGrouping: CompoundGrouping,
): number {
  const safeBpm = clampMetronomeBpm(bpm);
  const beatSeconds = 60 / safeBpm;
  if (sig.denominator === 4) {
    return beatSeconds;
  }
  if (compoundGrouping === 'eighth') {
    return beatSeconds;
  }
  return beatSeconds / sig.beatsPerMainGroup;
}

export function getTempoUnitDescription(
  sig: TimeSignatureDefinition,
  compoundGrouping: CompoundGrouping,
): string {
  if (sig.denominator === 4) {
    return '♩ Quarter-note BPM';
  }
  if (compoundGrouping === 'eighth') {
    return '♪ Eighth-note BPM';
  }
  if (sig.beatsPerMainGroup === 3) {
    return '♩. Dotted-quarter BPM (3 eighth notes per beat)';
  }
  return '♩ Quarter-note BPM (2 eighth notes per beat)';
}

export function normalizeAccents(
  accents: readonly boolean[],
  sig: TimeSignatureDefinition,
): boolean[] {
  if (accents.length === sig.numerator) {
    return [...accents];
  }
  return [...sig.defaultAccents];
}
