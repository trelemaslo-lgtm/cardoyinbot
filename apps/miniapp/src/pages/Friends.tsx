import type { FriendEntry, FriendsResponse } from '@card-arena/shared-types';
import { AtSign, Check, Send, UserMinus, UserPlus, Users, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Avatar } from '../components/Avatar';
import { Button, EmptyState, Glass, PageHeader, SectionTitle, Skeleton } from '../components/ui';
import { api, ApiRequestError } from '../lib/api';
import { haptic, shareInvite } from '../lib/telegram';
import { useMe } from '../state/session';

function seen(iso: string): string {
  const min = Math.floor((Date.now() - new Date(iso).getTime()) / 60000);
  if (min < 5) return 'в сети';
  if (min < 60) return `был(а) ${min} мин назад`;
  const h = Math.floor(min / 60);
  if (h < 24) return `был(а) ${h} ч назад`;
  return `был(а) ${new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })}`;
}

export function FriendsPage() {
  const me = useMe();
  const [data, setData] = useState<FriendsResponse | null>(null);
  const [loadErr, setLoadErr] = useState(false);
  const [name, setName] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  useEffect(() => {
    api.friends().then(setData).catch(() => setLoadErr(true));
  }, []);

  const run = async (id: string, fn: () => Promise<FriendsResponse>, ok?: string) => {
    setBusy(id);
    setMsg(null);
    try {
      setData(await fn());
      if (ok) setMsg({ ok: true, text: ok });
      haptic.notify('success');
    } catch (e) {
      haptic.notify('error');
      const code = e instanceof ApiRequestError ? e.message : '';
      setMsg({
        ok: false,
        text: /user_not_found/.test(code) ? 'Игрок с таким @username не найден — он должен хотя бы раз открыть CARD ARENA' : /cannot_add_self/.test(code) ? 'Это вы 🙂' : 'Не получилось, попробуйте ещё раз',
      });
    } finally {
      setBusy(null);
    }
  };

  const add = () => {
    const u = name.trim().replace(/^@/, '');
    if (!/^[A-Za-z0-9_]{3,32}$/.test(u)) return setMsg({ ok: false, text: 'Введите @username из Telegram' });
    run('add', () => api.addFriend(u), 'Заявка отправлена').then(() => setName(''));
  };

  const invite = () => shareInvite(`ref_${me.user.telegramId}`, 'Заходи в CARD ARENA — сыграем в Дурака, Козла, 108 или Тысячу 🃏');

  const row = (f: FriendEntry, actions: React.ReactNode) => (
    <div key={f.id} className="flex items-center gap-3 px-4 py-3">
      <Avatar name={f.firstName} src={f.photoUrl} size={40} />
      <div className="min-w-0 flex-1">
        <p className="truncate font-bold">{f.firstName}</p>
        <p className="truncate text-xs text-muted">
          {f.username ? `@${f.username} · ` : ''}Ур. {f.level} · {seen(f.lastSeenAt)}
        </p>
      </div>
      {actions}
    </div>
  );

  return (
    <div>
      <PageHeader title="Друзья" subtitle="Добавляйте друзей и зовите их в свою комнату" />

      <Glass strong className="p-4">
        <p className="mb-2 text-sm font-bold">Добавить по @username</p>
        <div className="flex gap-2">
          <div className="glass flex h-12 min-w-0 flex-1 items-center gap-1 rounded-2xl px-3">
            <AtSign className="size-4 text-muted" />
            <input
              value={name}
              onChange={(e) => setName(e.target.value.replace(/[^A-Za-z0-9_@]/g, '').slice(0, 33))}
              onKeyDown={(e) => e.key === 'Enter' && add()}
              placeholder="username"
              aria-label="Username друга"
              autoCapitalize="none"
              className="min-w-0 flex-1 bg-transparent text-ink outline-none placeholder:text-muted/50"
            />
          </div>
          <Button className="px-4" loading={busy === 'add'} icon={<UserPlus className="size-4" />} onClick={add} aria-label="Добавить" />
        </div>
        {msg && <p className={`mt-2 text-sm font-bold ${msg.ok ? 'text-accent' : 'text-danger'}`}>{msg.text}</p>}
      </Glass>
      <Button variant="ghost" className="mt-2" block onClick={invite} icon={<Send className="size-4" />}>Позвать друга в CARD ARENA</Button>

      {!data && !loadErr && (
        <div className="mt-4 space-y-2"><Skeleton className="h-16" /><Skeleton className="h-16" /></div>
      )}
      {loadErr && <p className="mt-4 text-center text-sm text-danger">Не удалось загрузить список друзей</p>}

      {data && data.incoming.length > 0 && (
        <>
          <SectionTitle>Заявки</SectionTitle>
          <Glass className="divide-y divide-line overflow-hidden">
            {data.incoming.map((f) =>
              row(
                f,
                <div className="flex gap-1">
                  <Button className="h-9 px-3" loading={busy === f.id} icon={<Check className="size-4" />} onClick={() => run(f.id, () => api.respondFriend(f.id, true))} aria-label="Принять" />
                  <Button variant="secondary" className="h-9 px-3" icon={<X className="size-4" />} onClick={() => run(f.id, () => api.respondFriend(f.id, false))} aria-label="Отклонить" />
                </div>,
              ),
            )}
          </Glass>
        </>
      )}

      {data && (
        <>
          <SectionTitle>Друзья · {data.friends.length}</SectionTitle>
          {data.friends.length ? (
            <Glass className="divide-y divide-line overflow-hidden">
              {data.friends.map((f) =>
                row(
                  f,
                  <button
                    type="button"
                    aria-label="Удалить из друзей"
                    className="grid size-9 place-items-center rounded-xl text-muted"
                    onClick={() => window.confirm(`Удалить ${f.firstName} из друзей?`) && run(f.id, () => api.removeFriend(f.id))}
                  >
                    <UserMinus className="size-4" />
                  </button>,
                ),
              )}
            </Glass>
          ) : (
            <EmptyState icon={<Users className="size-7" />} title="Пока пусто" text="Добавьте друга по @username — и зовите его в свою комнату одной кнопкой." />
          )}
        </>
      )}

      {data && data.outgoing.length > 0 && (
        <>
          <SectionTitle>Отправленные заявки</SectionTitle>
          <Glass className="divide-y divide-line overflow-hidden">
            {data.outgoing.map((f) =>
              row(
                f,
                <button type="button" className="text-xs font-bold text-muted" onClick={() => run(f.id, () => api.removeFriend(f.id))}>
                  Отменить
                </button>,
              ),
            )}
          </Glass>
        </>
      )}
    </div>
  );
}
