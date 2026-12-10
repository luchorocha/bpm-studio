import type { ReactNode } from 'react';

interface BpmReadoutProps {
  value: string | number;
  unitLabel?: string;
  sublabel?: ReactNode;
  ariaLabel?: string;
}

export function BpmReadout({
  value,
  unitLabel = 'BPM',
  sublabel,
  ariaLabel,
}: BpmReadoutProps) {
  return (
    <div className="bpm-readout" aria-label={ariaLabel} aria-live="polite">
      <div className="bpm-readout-value">{value}</div>
      <div className="bpm-readout-unit">{unitLabel}</div>
      {sublabel ? <div className="bpm-readout-sublabel">{sublabel}</div> : null}
    </div>
  );
}
