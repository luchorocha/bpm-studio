import AVFAudio

/// Configures the iOS audio session so Web Audio playback (metronome & file preview)
/// routes to the main loudspeaker while simultaneously supporting live microphone capture.
@MainActor
enum AudioSessionManager {
    static func configure() {
        let session = AVAudioSession.sharedInstance()
        do {
            try session.setCategory(
                .playAndRecord,
                mode: .measurement,
                options: [.defaultToSpeaker, .allowBluetoothHFP, .allowBluetoothA2DP, .mixWithOthers]
            )
            try session.setActive(true)
        } catch {
            // Fall back to playback if input hardware is unavailable on the device.
            do {
                try session.setCategory(.playback, mode: .default, options: [.mixWithOthers])
                try session.setActive(true)
            } catch {
                // WebKit will still manage its own audio session when AudioContext resumes.
            }
        }
    }
}
