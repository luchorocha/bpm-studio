import type { ReactNode } from 'react';
import {
  MetronomeIcon,
  MicIcon,
  TapIcon,
  WaveformIcon,
} from '../../shared/components/Icons';
import type { ModuleId } from '../../shared/types/app';

export interface ModuleDefinition {
  id: ModuleId;
  label: string;
  shortLabel: string;
  description: string;
  icon: ReactNode;
}

export const MODULES: ModuleDefinition[] = [
  {
    id: 'analyzer',
    label: 'Audio Analyzer',
    shortLabel: 'Analyzer',
    description: 'Estimate global BPM from local audio files',
    icon: <WaveformIcon />,
  },
  {
    id: 'live',
    label: 'Live Detector',
    shortLabel: 'Live Mic',
    description: 'Detect tempo in real time via microphone',
    icon: <MicIcon />,
  },
  {
    id: 'tap',
    label: 'Tap Tempo',
    shortLabel: 'Tap',
    description: 'Measure BPM manually with touch, click, or Spacebar',
    icon: <TapIcon />,
  },
  {
    id: 'metronome',
    label: 'Metronome',
    shortLabel: 'Metronome',
    description: 'Precision Web Audio click generator and accents',
    icon: <MetronomeIcon />,
  },
];

export function isValidModuleId(value: string): value is ModuleId {
  return MODULES.some((m) => m.id === value);
}

export function getModuleFromHash(hash: string): ModuleId | null {
  const cleaned = hash.replace(/^#\/?/, '').trim();
  return isValidModuleId(cleaned) ? cleaned : null;
}
