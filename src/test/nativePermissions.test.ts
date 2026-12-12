import { readFileSync } from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const manifestPath = path.resolve(
  process.cwd(),
  'android/app/src/main/AndroidManifest.xml',
);
const manifest = readFileSync(manifestPath, 'utf8');

const iosXtoolPlistPath = path.resolve(process.cwd(), 'ios-xtool/Info.plist');
const iosXtoolPlist = readFileSync(iosXtoolPlistPath, 'utf8');

describe('Android WebView microphone permissions', () => {
  it('declares both permissions Chromium requires for getUserMedia audio', () => {
    // Chromium logs "Requires MODIFY_AUDIO_SETTINGS and RECORD_AUDIO. No audio
    // device will be available for recording" and rejects getUserMedia when
    // either permission is missing from the merged manifest.
    expect(manifest).toContain('android.permission.RECORD_AUDIO');
    expect(manifest).toContain('android.permission.MODIFY_AUDIO_SETTINGS');
  });
});

describe('iOS xtool microphone permissions', () => {
  it('declares NSMicrophoneUsageDescription and local networking in Info.plist', () => {
    expect(iosXtoolPlist).toContain('NSMicrophoneUsageDescription');
    expect(iosXtoolPlist).toContain('NSAllowsLocalNetworking');
  });
});
