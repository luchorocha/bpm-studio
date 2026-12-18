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
    description: 'Choose a local audio file to estimate its BPM.',
    icon: <WaveformIcon />,
  },
  {
    id: 'live',
    label: 'Live Detector',
    shortLabel: 'Live Mic',
    description: 'Allow microphone access and follow the beat to detect BPM live.',
    icon: <MicIcon />,
  },
  {
    id: 'tap',
    label: 'Tap Tempo',
    shortLabel: 'Tap',
    description: 'Tap along to a beat using touch, mouse, or Spacebar.',
    icon: <TapIcon />,
  },
  {
    id: 'metronome',
    label: 'Metronome',
    shortLabel: 'Metronome',
    description: 'Set a tempo, choose a sound and time signature, then start the click.',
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
