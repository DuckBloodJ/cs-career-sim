/**
 * Lightweight Web Audio mechanical micro-sound synthesizer.
 * Zero audio asset downloads; safely no-ops in muted or non-browser environments.
 */

let sharedCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const AudioCtx =
    window.AudioContext ??
    (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioCtx) return null;

  try {
    if (!sharedCtx) {
      sharedCtx = new AudioCtx();
    }
    if (sharedCtx.state === 'suspended') {
      void sharedCtx.resume();
    }
    return sharedCtx;
  } catch {
    return null;
  }
}

function playTone(
  frequency: number,
  durationSec: number,
  gainPeak: number,
  type: OscillatorType = 'triangle',
  delaySec = 0,
): void {
  const ctx = getAudioContext();
  if (!ctx) return;

  try {
    const start = ctx.currentTime + delaySec;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(frequency, start);

    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(gainPeak, start + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + durationSec);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(start);
    osc.stop(start + durationSec + 0.01);
  } catch {
    // Audio playback is strictly optional feedback.
  }
}

export function playMechanicalTick(muted: boolean): void {
  if (muted) return;
  playTone(620, 0.022, 0.032, 'triangle');
}

export function playReelLock(muted: boolean): void {
  if (muted) return;
  playTone(510, 0.03, 0.035, 'triangle', 0);
  playTone(760, 0.045, 0.04, 'sine', 0.028);
}

export function playLaunchConfirm(muted: boolean): void {
  if (muted) return;
  playTone(440, 0.05, 0.035, 'sine', 0);
  playTone(660, 0.08, 0.04, 'sine', 0.045);
}

export function playTeletypePrint(muted: boolean): void {
  if (muted) return;
  playTone(880, 0.014, 0.02, 'triangle', 0);
  playTone(540, 0.018, 0.018, 'triangle', 0.018);
}
