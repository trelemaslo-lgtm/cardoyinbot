import { Bell, Check, Lock, Monitor, Moon, Palette, Sun, Vibrate, Volume2 } from 'lucide-react';
import { CARD_SKIN_INFO, CARD_SKINS, type CardSkin, type SettingsPatch } from '@card-arena/shared-types';
import { PlayingCard } from '@card-arena/ui';
import { useState } from 'react';
import { Glass, PageHeader, SectionTitle, Segmented, Toggle, cx } from '../components/ui';
import { ApiRequestError } from '../lib/api';
import { haptic } from '../lib/telegram';
import { sfx } from '../lib/sound';
import { useMe, useSession } from '../state/session';

export function SettingsPage() {
  const me = useMe();
  const { updateSettings } = useSession();
  const s = me.settings;
  const [error, setError] = useState<string | null>(null);

  const save = async (patch: SettingsPatch) => {
    setError(null);
    try {
      await updateSettings(patch);
      if (patch.sound) sfx.success();
    } catch (e) {
      setError(e instanceof ApiRequestError && e.message === 'skin_locked' ? 'Эта рубашка ещё не открыта' : 'Не удалось сохранить настройки');
    }
  };

  return (
    <div>
      <PageHeader title="Настройки" subtitle="Сохраняются в вашем аккаунте" />
      {error && <p role="alert" className="mb-3 rounded-2xl bg-danger/15 px-4 py-2.5 text-sm font-semibold text-danger">{error}</p>}

      <SectionTitle>Оформление</SectionTitle>
      <Segmented
        value={s.theme}
        onChange={(theme) => void save({ theme })}
        options={[
          { value: 'system', label: <><Monitor className="size-4" /> Авто</> },
          { value: 'dark', label: <><Moon className="size-4" /> Тёмная</> },
          { value: 'light', label: <><Sun className="size-4" /> Светлая</> },
        ]}
      />
      <p className="mt-2 px-1 text-xs text-muted">«Авто» следует теме Telegram. Тёмная — чёрный с золотом, светлая — белый с синим.</p>

      <SectionTitle>Рубашка карт</SectionTitle>
      <div className="grid grid-cols-3 gap-3">
        {CARD_SKINS.map((skin: CardSkin) => {
          const info = CARD_SKIN_INFO[skin];
          const locked = me.user.level < info.minLevel;
          const active = s.cardSkin === skin;
          return (
            <button
              key={skin}
              type="button"
              disabled={locked}
              onClick={() => { haptic.tap(); sfx.card(); void save({ cardSkin: skin }); }}
              className={cx('glass relative flex flex-col items-center rounded-3xl px-2 pt-4 pb-3 transition-all', active && 'outline-2 outline-solid outline-accent', locked && 'opacity-55')}
              aria-pressed={active}
            >
              <PlayingCard faceDown skin={skin} width={54} />
              <span className="mt-2 text-xs font-bold">{info.title}</span>
              <span className="text-[10px] text-muted">{locked ? `с ${info.minLevel} уровня` : active ? 'выбрана' : 'доступна'}</span>
              {active && <Check className="absolute top-2 right-2 size-4 text-accent" />}
              {locked && <Lock className="absolute top-2 right-2 size-4 text-muted" />}
            </button>
          );
        })}
      </div>

      <Glass className="mt-4 overflow-hidden">
        <Toggle checked={s.fourColorSuits} onChange={(v) => void save({ fourColorSuits: v })} icon={<Palette className="size-4" />} label="Четырёхцветные масти" description="Разные цвета для ♠ ♥ ♦ ♣ — легче различать" />
        <div className="flex justify-center gap-2 pb-4">
          {(['spades', 'hearts', 'diamonds', 'clubs'] as const).map((suit) => (
            <PlayingCard key={suit} suit={suit} rank="A" width={40} fourColor={s.fourColorSuits} />
          ))}
        </div>
      </Glass>

      <SectionTitle>Игра</SectionTitle>
      <Glass className="divide-y divide-line overflow-hidden">
        <Toggle checked={s.sound} onChange={(v) => void save({ sound: v })} icon={<Volume2 className="size-4" />} label="Звуки" description="Звуки карт и интерфейса" />
        <Toggle checked={s.haptics} onChange={(v) => void save({ haptics: v })} icon={<Vibrate className="size-4" />} label="Вибрация" description="Тактильный отклик Telegram" />
        <Toggle checked={s.notifications} onChange={(v) => void save({ notifications: v })} icon={<Bell className="size-4" />} label="Уведомления от бота" description="Приглашения, ваш ход, турниры" />
      </Glass>

      <p className="mt-8 text-center text-xs text-muted">CARD ARENA · v0.1 · без ставок и реальных денег</p>
    </div>
  );
}
