import { VOICE_MAX_BYTES, VOICE_MAX_MS } from '@card-arena/shared-types';
import { Loader2, Pause, Play } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { cx } from '../components/ui';
import { tr } from '../i18n';

/** Recording needs a microphone API (Telegram may not offer it on every device). */
export const canRecord = () =>
  typeof navigator !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined';

// MP4/AAC first: it plays on iPhone and Android alike; WebM/Opus where MP4 recording is not available.
const MIMES = ['audio/mp4;codecs=mp4a.40.2', 'audio/mp4', 'audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/webm'];
const pickMime = () => MIMES.find((m) => MediaRecorder.isTypeSupported?.(m)) ?? '';

export const fmtMs = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result).split(',')[1] ?? '');
    fr.onerror = () => reject(fr.error);
    fr.readAsDataURL(blob);
  });
}

export interface Recorded {
  mime: string;
  data: string;
  ms: number;
}

/** Tap to start, then send or cancel. Stops by itself at the length limit and sends. */
export function useVoiceRecorder(onDone: (v: Recorded) => void, onError: (msg: string) => void) {
  const [state, setState] = useState<'idle' | 'starting' | 'recording'>('idle');
  const [elapsed, setElapsed] = useState(0);
  const rec = useRef<{ mr: MediaRecorder; stream: MediaStream; chunks: Blob[]; t0: number; send: boolean; timer: ReturnType<typeof setInterval> } | null>(null);
  const done = useRef(onDone);
  const fail = useRef(onError);
  done.current = onDone;
  fail.current = onError;

  const stop = useCallback((send: boolean) => {
    const r = rec.current;
    if (!r) return;
    r.send = send;
    clearInterval(r.timer);
    if (r.mr.state !== 'inactive') r.mr.stop();
  }, []);

  const start = useCallback(async () => {
    if (rec.current || !canRecord()) return;
    setState('starting');
    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    } catch {
      setState('idle');
      fail.current(tr('Нет доступа к микрофону. Разрешите его в настройках Telegram.'));
      return;
    }
    const mime = pickMime();
    let mr: MediaRecorder;
    try {
      mr = new MediaRecorder(stream, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 32_000 });
    } catch {
      stream.getTracks().forEach((t) => t.stop());
      setState('idle');
      fail.current(tr('Запись голоса не поддерживается на этом устройстве'));
      return;
    }
    const r = { mr, stream, chunks: [] as Blob[], t0: Date.now(), send: false, timer: setInterval(() => {
      const ms = Date.now() - r.t0;
      setElapsed(ms);
      if (ms >= VOICE_MAX_MS) stop(true);
    }, 200) };
    rec.current = r;
    mr.ondataavailable = (e) => e.data.size && r.chunks.push(e.data);
    mr.onstop = async () => {
      r.stream.getTracks().forEach((t) => t.stop());
      rec.current = null;
      setState('idle');
      setElapsed(0);
      const ms = Math.min(Date.now() - r.t0, VOICE_MAX_MS);
      if (!r.send || ms < 500) return;
      const type = (mr.mimeType || mime || 'audio/webm').replace(/\s+/g, '');
      const blob = new Blob(r.chunks, { type });
      if (blob.size > VOICE_MAX_BYTES) return fail.current(tr('Сообщение слишком длинное'));
      const safeType = /^audio\/(webm|ogg|mp4|mpeg|aac|x-m4a)(;codecs="?[\w.,-]+"?)?$/i.test(type) ? type : type.split(';')[0]!;
      done.current({ mime: safeType, data: await blobToBase64(blob), ms });
    };
    mr.start(250);
    setElapsed(0);
    setState('recording');
  }, [stop]);

  // Release the microphone if the chat closes mid-recording.
  useEffect(() => () => stop(false), [stop]);

  return { state, elapsed, start, stop };
}

/** What is playing right now (one voice message at a time). */
let playing: { stop: () => void } | null = null;

function base64ToBytes(data: string): Uint8Array<ArrayBuffer> {
  const bin = atob(data);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

// A 0-sample WAV: playing it inside the tap "unlocks" the <audio> element, so it may still start
// after the audio has been downloaded (Telegram's Android/iOS WebViews require a user gesture for sound).
const SILENT_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQAAAAA=';

let ctx: AudioContext | null = null;
/** Web Audio fallback, resumed inside the tap for the same reason. */
function unlockContext(): AudioContext | null {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx ??= new AC();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

/** A voice message in the chat: play / pause and its length. Downloads the audio as soon as it is shown. */
export function VoiceBubble({ id, ms, mine, audio, request, prefetch = false }: {
  id: number;
  ms: number;
  mine: boolean;
  prefetch?: boolean;
  audio: { mime: string; data: string } | undefined;
  request: (id: number) => void;
}) {
  const [state, setState] = useState<'idle' | 'loading' | 'playing'>('idle');
  const [failed, setFailed] = useState(false);
  const [pos, setPos] = useState(0);
  /** The element unlocked by the tap, waiting for the download. */
  const pending = useRef<HTMLAudioElement | null>(null);
  const mounted = useRef(true);

  // Prefetch: a tap then plays at once, inside the gesture.
  useEffect(() => {
    if (!prefetch || audio) return;
    const t = setTimeout(() => request(id), 150 + Math.random() * 600);
    return () => clearTimeout(t);
  }, [id, prefetch]); // eslint-disable-line react-hooks/exhaustive-deps

  const done = useCallback(() => {
    if (!mounted.current) return;
    setState('idle');
    setPos(0);
  }, []);

  const playWebAudio = useCallback(async (a: { mime: string; data: string }) => {
    const c = ctx ?? unlockContext();
    if (!c) throw new Error('no web audio');
    const buf = await c.decodeAudioData(base64ToBytes(a.data).buffer.slice(0));
    const src = c.createBufferSource();
    src.buffer = buf;
    src.connect(c.destination);
    const t0 = c.currentTime;
    let raf = 0;
    const tick = () => {
      setPos((c.currentTime - t0) * 1000);
      raf = requestAnimationFrame(tick);
    };
    const stop = () => {
      cancelAnimationFrame(raf);
      src.onended = null;
      try { src.stop(); } catch { /* already stopped */ }
      if (playing?.stop === stop) playing = null;
      done();
    };
    src.onended = stop;
    playing?.stop();
    playing = { stop };
    setState('playing');
    src.start();
    tick();
  }, [done]);

  const start = useCallback((el: HTMLAudioElement, a: { mime: string; data: string }) => {
    playing?.stop();
    const fallback = () => {
      playWebAudio(a).catch(() => {
        done();
        if (mounted.current) setFailed(true);
      });
    };
    const base = a.mime.split(';')[0]!;
    if (!el.canPlayType(a.mime) && !el.canPlayType(base)) return fallback();
    const url = URL.createObjectURL(new Blob([base64ToBytes(a.data)], { type: a.mime }));
    let started = false;
    const stop = () => {
      el.pause();
      el.ontimeupdate = el.onended = el.onerror = null;
      URL.revokeObjectURL(url);
      if (playing?.stop === stop) playing = null;
      done();
    };
    el.ontimeupdate = () => setPos(el.currentTime * 1000);
    el.onended = stop;
    el.onerror = () => {
      stop();
      if (!started) fallback();
    };
    playing = { stop };
    setState('playing');
    setFailed(false);
    el.src = url;
    el.play().then(() => { started = true; }).catch(() => {
      stop();
      fallback();
    });
  }, [done, playWebAudio]);

  // The download arrived after the tap.
  useEffect(() => {
    if (audio && pending.current) {
      const el = pending.current;
      pending.current = null;
      start(el, audio);
    }
  }, [audio, start]);

  // Give up waiting for a download that never comes.
  useEffect(() => {
    if (state !== 'loading') return;
    const t = setTimeout(() => {
      pending.current = null;
      setState('idle');
      setFailed(true);
    }, 10_000);
    return () => clearTimeout(t);
  }, [state]);

  useEffect(() => () => {
    mounted.current = false;
    if (state === 'playing') playing?.stop();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const onClick = () => {
    if (state === 'playing') return playing?.stop();
    unlockContext();
    const el = new Audio();
    el.preload = 'auto';
    el.src = SILENT_WAV;
    el.play().catch(() => undefined);
    if (audio) return start(el, audio);
    pending.current = el;
    setState('loading');
    request(id);
  };

  const progress = state === 'playing' ? Math.min(1, pos / Math.max(ms, 1)) : 0;
  return (
    <button type="button" onClick={onClick} className="flex w-44 items-center gap-2 py-0.5" aria-label={state === 'playing' ? tr('Пауза') : tr('Слушать голосовое сообщение')} title={failed ? tr('Не удалось воспроизвести на этом устройстве') : undefined}>
      <span className={cx('grid size-8 shrink-0 place-items-center rounded-full', mine ? 'bg-on-accent/15' : 'bg-accent text-on-accent')}>
        {state === 'loading' ? <Loader2 className="size-4 animate-spin" /> : state === 'playing' ? <Pause className="size-4" /> : <Play className="ml-0.5 size-4" />}
      </span>
      <span className="relative flex h-6 flex-1 items-center gap-[2px]" aria-hidden>
        {Array.from({ length: 18 }, (_, i) => (
          <span
            key={i}
            className={cx('w-[3px] rounded-full', i / 18 < progress ? (mine ? 'bg-on-accent' : 'bg-accent') : mine ? 'bg-on-accent/40' : 'bg-muted/50')}
            style={{ height: `${30 + ((i * 37) % 70)}%` }}
          />
        ))}
      </span>
      <span className="text-[11px] tabular-nums opacity-80">{failed ? '⚠︎' : fmtMs(state === 'playing' ? pos : ms)}</span>
    </button>
  );
}
