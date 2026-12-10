import { audioContextManager } from '../../../shared/audio/audioContextManager';
import type { DecodedAudioSummary } from '../types/analyzer';

const SUPPORTED_EXTENSIONS = new Set(['mp3', 'wav', 'ogg', 'm4a', 'aac']);
const SUPPORTED_MIME_PREFIXES = [
  'audio/mpeg',
  'audio/mp3',
  'audio/wav',
  'audio/x-wav',
  'audio/wave',
  'audio/ogg',
  'application/ogg',
  'audio/mp4',
  'audio/m4a',
  'audio/x-m4a',
  'audio/aac',
];

const TARGET_ANALYSIS_RATE = 11025;
const MAX_FILE_BYTES = 250 * 1024 * 1024; // 250 MB safety limit for browser memory
const CONSUMER_ID = 'audio-analyzer-decoder';

export function validateAudioFile(file: File): string | null {
  if (file.size === 0) {
    return 'The selected file is empty (0 bytes). Please choose a valid audio recording.';
  }
  if (file.size > MAX_FILE_BYTES) {
    return 'File exceeds the 250 MB browser memory safety limit. Please choose a smaller audio file.';
  }

  const ext = file.name.split('.').pop()?.toLowerCase() ?? '';
  const mime = file.type.toLowerCase();

  const extOk = SUPPORTED_EXTENSIONS.has(ext);
  const mimeOk = SUPPORTED_MIME_PREFIXES.some((prefix) => mime.startsWith(prefix));

  if (!extOk && !mimeOk) {
    return `Unsupported format (${file.type || `.${ext || 'unknown'}`}). Supported formats: MP3, WAV, OGG, and browser-supported M4A/AAC.`;
  }

  return null;
}

/**
 * Downmixes an AudioBuffer to mono and decimates to ~11025 Hz with boxcar averaging
 * so only a compact Float32Array needs to be transferred to the Web Worker.
 */
export function downmixAndDecimateAudioBuffer(buffer: AudioBuffer): DecodedAudioSummary {
  const numChannels = Math.max(1, buffer.numberOfChannels);
  const srcLen = buffer.length;
  const srcRate = buffer.sampleRate;

  const channelData: Float32Array[] = [];
  for (let ch = 0; ch < numChannels; ch++) {
    channelData.push(buffer.getChannelData(ch));
  }

  if (srcRate <= TARGET_ANALYSIS_RATE * 1.25) {
    const mono = new Float32Array(srcLen);
    for (let i = 0; i < srcLen; i++) {
      let sum = 0;
      for (let ch = 0; ch < numChannels; ch++) {
        sum += channelData[ch]![i]!;
      }
      mono[i] = sum / numChannels;
    }
    return {
      monoPcm: mono,
      sampleRate: srcRate,
      durationSeconds: buffer.duration,
      channels: numChannels,
      originalSampleRate: srcRate,
    };
  }

  const ratio = srcRate / TARGET_ANALYSIS_RATE;
  const outLen = Math.floor(srcLen / ratio);
  const monoDecimated = new Float32Array(outLen);

  for (let i = 0; i < outLen; i++) {
    const start = Math.floor(i * ratio);
    const end = Math.min(srcLen, Math.floor((i + 1) * ratio));
    let acc = 0;
    const count = Math.max(1, end - start);
    for (let j = start; j < end; j++) {
      let chSum = 0;
      for (let ch = 0; ch < numChannels; ch++) {
        chSum += channelData[ch]![j]!;
      }
      acc += chSum / numChannels;
    }
    monoDecimated[i] = acc / count;
  }

  return {
    monoPcm: monoDecimated,
    sampleRate: srcRate / ratio,
    durationSeconds: buffer.duration,
    channels: numChannels,
    originalSampleRate: srcRate,
  };
}

export async function decodeAudioFileLocally(
  file: File,
  signal?: AbortSignal,
): Promise<DecodedAudioSummary> {
  const validationError = validateAudioFile(file);
  if (validationError) {
    throw new Error(validationError);
  }

  if (signal?.aborted) {
    throw new DOMException('Audio decoding cancelled.', 'AbortError');
  }

  const arrayBuffer = await file.arrayBuffer();
  if (signal?.aborted) {
    throw new DOMException('Audio decoding cancelled.', 'AbortError');
  }

  const ctx = audioContextManager.acquireContext(CONSUMER_ID);
  try {
    // Copy slice because decodeAudioData detaches the passed ArrayBuffer in browsers.
    const decoded = await ctx.decodeAudioData(arrayBuffer.slice(0));
    if (signal?.aborted) {
      throw new DOMException('Audio decoding cancelled.', 'AbortError');
    }
    if (decoded.length === 0 || decoded.duration <= 0) {
      throw new Error('Decoded audio stream contains no audio samples.');
    }
    return downmixAndDecimateAudioBuffer(decoded);
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw err;
    }
    throw new Error(
      'Unable to decode this audio file in your browser. Verify the file is not corrupted and its codec (e.g., AAC/M4A) is supported on this device.',
    );
  } finally {
    audioContextManager.releaseContext(CONSUMER_ID);
  }
}
