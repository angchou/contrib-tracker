import type {
  BuiltinChimeId,
  Language,
  NotificationSoundMode,
  NotificationSoundSettings
} from '../../../shared/types';

let activeAudioEl: HTMLAudioElement | null = null;
let activeLoopTimer: number | null = null;
let sharedAudioCtx: AudioContext | null = null;
let lastCompletionSoundAt = 0;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  const Ctx =
    window.AudioContext ||
    (window as unknown as { webkitAudioContext?: typeof AudioContext })
      .webkitAudioContext;
  if (!Ctx) return null;
  if (!sharedAudioCtx || sharedAudioCtx.state === 'closed') {
    sharedAudioCtx = new Ctx();
  }
  if (sharedAudioCtx.state === 'suspended') {
    sharedAudioCtx.resume().catch(() => {});
  }
  return sharedAudioCtx;
}

export function stopNotificationSound(): void {
  if (activeLoopTimer !== null) {
    window.clearInterval(activeLoopTimer);
    activeLoopTimer = null;
  }
  if (activeAudioEl) {
    try {
      activeAudioEl.pause();
      activeAudioEl.currentTime = 0;
    } catch {
      // Ignore cleanup errors
    }
    activeAudioEl = null;
  }
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // Ignore TTS cancel errors
    }
  }
}

function playTone(
  ctx: AudioContext,
  freq: number,
  startOffsetSec: number,
  durationSec: number,
  gainPeak: number,
  type: OscillatorType = 'sine'
): void {
  const now = ctx.currentTime + startOffsetSec;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, now);

  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(Math.max(0.001, gainPeak), now + 0.015);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + durationSec);

  osc.connect(gain);
  gain.connect(ctx.destination);
  osc.start(now);
  osc.stop(now + durationSec + 0.02);
}

/**
 * Synthesizes an original playful retro-game "mlem!" (bouncy pitch-bent chirp + pop)
 * via Web Audio API — zero external audio assets required.
 */
export function playMlemSound(volume = 0.75): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  const v = Math.min(1, Math.max(0, volume)) * 0.28;
  if (v <= 0) return;

  const t0 = ctx.currentTime;

  // Stage 1: Quick tongue-flick upward glide ("mle-")
  const osc1 = ctx.createOscillator();
  const gain1 = ctx.createGain();
  osc1.type = 'triangle';
  osc1.frequency.setValueAtTime(290, t0);
  osc1.frequency.exponentialRampToValueAtTime(760, t0 + 0.065);
  osc1.frequency.exponentialRampToValueAtTime(480, t0 + 0.12);
  gain1.gain.setValueAtTime(0.0001, t0);
  gain1.gain.exponentialRampToValueAtTime(v, t0 + 0.015);
  gain1.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.13);
  osc1.connect(gain1);
  gain1.connect(ctx.destination);
  osc1.start(t0);
  osc1.stop(t0 + 0.14);

  // Stage 2: Cute bouncy pop ("-m!")
  const t1 = t0 + 0.075;
  const osc2 = ctx.createOscillator();
  const gain2 = ctx.createGain();
  osc2.type = 'sine';
  osc2.frequency.setValueAtTime(520, t1);
  osc2.frequency.exponentialRampToValueAtTime(1120, t1 + 0.055);
  osc2.frequency.exponentialRampToValueAtTime(840, t1 + 0.105);
  gain2.gain.setValueAtTime(0.0001, t1);
  gain2.gain.exponentialRampToValueAtTime(v * 0.78, t1 + 0.012);
  gain2.gain.exponentialRampToValueAtTime(0.0001, t1 + 0.115);
  osc2.connect(gain2);
  gain2.connect(ctx.destination);
  osc2.start(t1);
  osc2.stop(t1 + 0.125);
}

/**
 * Plays the completion "mlem!" SFX immediately with a short guard so delayed
 * post-animation callbacks never double-fire.
 */
export function playCompletionSound(sound?: NotificationSoundSettings): void {
  if (sound?.completionSoundEnabled === false) return;
  const nowMs = Date.now();
  if (nowMs - lastCompletionSoundAt < 750) return;
  lastCompletionSoundAt = nowMs;
  const vol = sound?.volume ?? 0.75;
  playMlemSound(vol);
}

export function playBuiltinChimeOnce(id: BuiltinChimeId, volume = 0.75): void {
  if (id === 'mlem') {
    playMlemSound(volume);
    return;
  }
  const ctx = getAudioContext();
  if (!ctx) return;
  const v = Math.min(1, Math.max(0, volume)) * 0.32;
  if (v <= 0) return;

  switch (id) {
    case 'bell':
      playTone(ctx, 587.33, 0, 0.55, v, 'sine');
      playTone(ctx, 880, 0.14, 0.75, v * 0.85, 'sine');
      break;
    case 'chime':
      playTone(ctx, 523.25, 0, 0.35, v * 0.8, 'triangle');
      playTone(ctx, 659.25, 0.11, 0.35, v * 0.85, 'triangle');
      playTone(ctx, 783.99, 0.22, 0.55, v * 0.9, 'sine');
      playTone(ctx, 1046.5, 0.34, 0.65, v * 0.75, 'sine');
      break;
    case 'marimba':
      playTone(ctx, 440, 0, 0.22, v, 'triangle');
      playTone(ctx, 554.37, 0.13, 0.24, v * 0.9, 'triangle');
      playTone(ctx, 659.25, 0.26, 0.42, v * 0.95, 'triangle');
      break;
    case 'ping':
      playTone(ctx, 987.77, 0, 0.26, v * 0.9, 'sine');
      playTone(ctx, 1318.5, 0.12, 0.38, v * 0.75, 'sine');
      break;
  }
}

function speakTextOnce(
  text: string,
  lang: Language,
  rate: number,
  volume: number
): void {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    const targetLang = lang === 'vi' ? 'vi-VN' : 'en-US';
    utter.lang = targetLang;
    utter.rate = Math.min(1.4, Math.max(0.7, rate));
    utter.volume = Math.min(1, Math.max(0, volume));

    const voices = window.speechSynthesis.getVoices();
    const matched =
      voices.find((v) => v.lang.toLowerCase().startsWith(lang)) ??
      voices.find((v) => v.default);
    if (matched) utter.voice = matched;

    window.speechSynthesis.speak(utter);
  } catch {
    // Fallback silently if TTS unavailable
  }
}

export async function playNotificationSound(params: {
  sound: NotificationSoundSettings;
  modeOverride?: NotificationSoundMode;
  speechText: string;
  lang: Language;
  isPreview?: boolean;
}): Promise<void> {
  const { sound, modeOverride, speechText, lang, isPreview } = params;
  stopNotificationSound();

  const mode = modeOverride ?? sound.mode;
  if (mode === 'silent' || sound.volume <= 0) return;

  const shouldLoop = Boolean(sound.loop && !isPreview);

  if (mode === 'chime') {
    playBuiltinChimeOnce(sound.chimeId, sound.volume);
    if (shouldLoop) {
      activeLoopTimer = window.setInterval(() => {
        playBuiltinChimeOnce(sound.chimeId, sound.volume);
      }, 2800);
    }
    return;
  }

  if (mode === 'custom') {
    if (sound.customFilePath && window.api.readCustomSoundFile) {
      const res = await window.api.readCustomSoundFile(sound.customFilePath);
      if (res.ok && res.data) {
        const audio = new Audio(res.data);
        audio.volume = Math.min(1, Math.max(0, sound.volume));
        audio.loop = shouldLoop;
        activeAudioEl = audio;
        try {
          await audio.play();
          return;
        } catch {
          // Fall back to built-in chime if playback fails
        }
      }
    }
    playBuiltinChimeOnce(sound.chimeId, sound.volume);
    return;
  }

  if (mode === 'voice') {
    const runVoice = () => {
      if (sound.voiceChimeBefore) {
        playBuiltinChimeOnce('ping', sound.volume * 0.75);
        window.setTimeout(() => {
          speakTextOnce(speechText, lang, sound.voiceRate, sound.volume);
        }, 420);
      } else {
        speakTextOnce(speechText, lang, sound.voiceRate, sound.volume);
      }
    };
    runVoice();
    if (shouldLoop) {
      activeLoopTimer = window.setInterval(runVoice, 6500);
    }
  }
}
