/**
 * Plays a gentle two-tone kitchen timer chime using the Web Audio API
 * (no external sound files required) and vibrates on supporting phones.
 */
export function playTimerChime(): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate([160, 80, 160]);
    }
  } catch {
    // Ignore vibration permission/support errors.
  }

  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    const now = ctx.currentTime;

    const playNote = (freq: number, start: number, duration: number, peakGain: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, start);

      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(peakGain, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + duration + 0.05);
    };

    // Warm C6 -> G5 chime repeated softly twice
    playNote(880, now, 0.38, 0.14);
    playNote(1174.66, now + 0.18, 0.55, 0.16);
    playNote(880, now + 0.85, 0.35, 0.11);
    playNote(1174.66, now + 1.03, 0.65, 0.13);

    window.setTimeout(() => {
      ctx.close().catch(() => undefined);
    }, 2000);
  } catch {
    // Ignore audio context autoplay restrictions.
  }
}
