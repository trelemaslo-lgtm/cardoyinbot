import { CHAT_MAX_LENGTH, type ChatMessage } from '@card-arena/shared-types';
import { AnimatePresence, motion } from 'framer-motion';
import { Mic, MessageCircle, Send, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { cx } from '../components/ui';
import { haptic } from '../lib/telegram';
import { tr } from '../i18n';
import type { OnlineRoom } from './useOnlineRoom';
import { canRecord, fmtMs, useVoiceRecorder, VoiceBubble } from './voice';
import { VOICE_MAX_MS } from '@card-arena/shared-types';

const time = (at: number) => {
  const d = new Date(at);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};

/** Table chat: a floating button with an unread badge, a toast for new lines and a bottom sheet to read and write. */
export function Chat({ r, you, className, toastClassName }: { r: OnlineRoom; you: number; className?: string; toastClassName?: string }) {
  const [open, setOpenState] = useState(false);
  const [text, setText] = useState('');
  const [toast, setToast] = useState<ChatMessage | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const lastSeen = useRef(r.chat.at(-1)?.id ?? 0);

  const setOpen = (v: boolean) => {
    if (!v) voice.stop(false);
    setOpenState(v);
    r.setChatOpen(v);
    if (v) setToast(null);
  };

  // A short toast for lines from others while the sheet is closed.
  useEffect(() => {
    const last = r.chat.at(-1);
    if (!last || last.id <= lastSeen.current) return;
    lastSeen.current = last.id;
    if (open || last.seat === you) return;
    setToast(last);
    const t = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(t);
  }, [r.chat, open, you]);

  useEffect(() => {
    if (open) listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' });
  }, [open, r.chat.length]);

  const voice = useVoiceRecorder(
    (v) => {
      if (r.send({ t: 'voice', mime: v.mime, data: v.data, ms: v.ms })) haptic.tap();
    },
    (msg) => r.setChatError(msg),
  );
  const [micOk] = useState(canRecord);
  const recording = voice.state !== 'idle';

  const submit = () => {
    const v = text.trim();
    if (!v) return;
    if (r.send({ t: 'chat', text: v })) {
      setText('');
      haptic.tap();
    }
  };

  return (
    <>
      <AnimatePresence>
        {toast && (
          <motion.button
            type="button"
            key={toast.id}
            onClick={() => setOpen(true)}
            initial={{ opacity: 0, y: -10, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10 }}
            className={cx('glass-strong fixed inset-x-6 z-40 mx-auto flex max-w-sm items-start gap-2 rounded-2xl px-3 py-2 text-left text-sm shadow-lg', toastClassName ?? 'top-[calc(env(safe-area-inset-top)+150px)]')}
          >
            <MessageCircle className="mt-0.5 size-4 shrink-0 text-accent" />
            <span className="min-w-0">
              <b className="text-accent">{toast.name}</b> <span className="break-words">{toast.voice ? `🎤 ${tr('Голосовое сообщение')} · ${fmtMs(toast.voice.ms)}` : toast.text}</span>
            </span>
          </motion.button>
        )}
      </AnimatePresence>

      <button
        type="button"
        aria-label={tr('Чат')}
        onClick={() => setOpen(true)}
        className={cx('glass fixed z-40 grid size-9 place-items-center rounded-full text-muted', className)}
      >
        <MessageCircle className="size-5" />
        {r.unread > 0 && (
          <span className="absolute -top-1 -right-1 grid min-w-4 place-items-center rounded-full bg-danger px-1 text-[10px] leading-4 font-bold text-white">
            {r.unread > 9 ? '9+' : r.unread}
          </span>
        )}
      </button>

      <AnimatePresence>
        {open && (
          <motion.div className="fixed inset-0 z-[55] flex flex-col justify-end bg-black/40" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setOpen(false)}>
            <motion.div
              role="dialog"
              aria-label={tr('Чат')}
              onClick={(e) => e.stopPropagation()}
              initial={{ y: 40 }}
              animate={{ y: 0 }}
              exit={{ y: 40 }}
              transition={{ type: 'spring', stiffness: 380, damping: 34 }}
              className="glass-strong safe-bottom mx-auto flex max-h-[70dvh] w-full max-w-lg flex-col rounded-t-3xl px-3 pt-3 pb-3"
            >
              <div className="mb-2 flex items-center justify-between px-1">
                <p className="font-extrabold">{tr('Чат стола')}</p>
                <button type="button" aria-label={tr('Закрыть')} onClick={() => setOpen(false)} className="grid size-8 place-items-center rounded-full text-muted">
                  <X className="size-5" />
                </button>
              </div>
              <div ref={listRef} className="min-h-32 flex-1 space-y-1.5 overflow-y-auto px-1 py-1">
                {r.chat.length === 0 && <p className="py-8 text-center text-sm text-muted">{tr('Сообщений пока нет. Напишите первым!')}</p>}
                {r.chat.map((m, idx) => {
                  const mine = m.seat === you;
                  // Download only the latest few voice messages ahead of time (the rest on tap).
                  const prefetch = !!m.voice && r.chat.slice(idx + 1).filter((x) => x.voice).length < 5;
                  return (
                    <div key={m.id} className={cx('flex', mine ? 'justify-end' : 'justify-start')}>
                      <div className={cx('max-w-[80%] rounded-2xl px-3 py-1.5 text-sm', mine ? 'rounded-br-md bg-accent text-on-accent' : 'rounded-bl-md bg-surface-strong')}>
                        {!mine && <p className="text-[11px] font-bold text-accent">{m.name}</p>}
                        {m.voice ? (
                          <VoiceBubble id={m.id} ms={m.voice.ms} mine={mine} prefetch={prefetch} audio={r.voices[m.id]} request={(id) => r.send({ t: 'voiceGet', id })} />
                        ) : (
                          <p className="break-words whitespace-pre-wrap">{m.text}</p>
                        )}
                        <p className={cx('text-right text-[10px]', mine ? 'opacity-70' : 'text-muted')}>{time(m.at)}</p>
                      </div>
                    </div>
                  );
                })}
              </div>
              {r.chatError && <p role="alert" className="px-1 pt-1 text-xs font-semibold text-danger">{r.chatError}</p>}
              {recording ? (
                <div className="mt-2 flex items-center gap-2">
                  <button type="button" onClick={() => voice.stop(false)} aria-label={tr('Отменить')} className="grid size-11 shrink-0 place-items-center rounded-full bg-surface text-muted ring-1 ring-line">
                    <Trash2 className="size-5" />
                  </button>
                  <div className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-full bg-danger/15 px-4 text-sm font-bold text-danger">
                    <span className="size-2.5 animate-pulse rounded-full bg-danger" />
                    {voice.state === 'starting' ? tr('Включаем микрофон…') : `${fmtMs(voice.elapsed)} / ${fmtMs(VOICE_MAX_MS)}`}
                    <span className="ml-auto h-1.5 w-16 overflow-hidden rounded-full bg-danger/20">
                      <span className="block h-full bg-danger" style={{ width: `${Math.min(100, (voice.elapsed / VOICE_MAX_MS) * 100)}%` }} />
                    </span>
                  </div>
                  <button type="button" disabled={voice.state !== 'recording'} onClick={() => voice.stop(true)} aria-label={tr('Отправить')} className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-on-accent disabled:opacity-40">
                    <Send className="size-5" />
                  </button>
                </div>
              ) : (
              <form
                className="mt-2 flex items-center gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  submit();
                }}
              >
                <input
                  value={text}
                  onChange={(e) => setText(e.target.value)}
                  maxLength={CHAT_MAX_LENGTH}
                  placeholder={tr('Сообщение…')}
                  aria-label={tr('Сообщение…')}
                  enterKeyHint="send"
                  className="h-11 min-w-0 flex-1 rounded-full bg-surface px-4 text-[15px] ring-1 ring-line outline-none focus:ring-accent"
                />
                {micOk && !text.trim() ? (
                  <button
                    type="button"
                    onClick={() => { r.setChatError(null); haptic.tap(); void voice.start(); }}
                    aria-label={tr('Записать голосовое сообщение')}
                    className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-on-accent"
                  >
                    <Mic className="size-5" />
                  </button>
                ) : (
                  <button type="submit" disabled={!text.trim()} aria-label={tr('Отправить')} className="grid size-11 shrink-0 place-items-center rounded-full bg-accent text-on-accent disabled:opacity-40">
                    <Send className="size-5" />
                  </button>
                )}
              </form>
              )}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}
