import { Bell, Check, Languages, Lock, Monitor, Moon, Palette, Sun, Vibrate, Volume2 } from 'lucide-react';
import { CARD_SKIN_INFO, CARD_SKINS, type CardSkin, type SettingsPatch } from '@card-arena/shared-types';
import { PlayingCard } from '@card-arena/ui';
import { useState } from 'react';
import { Glass, PageHeader, SectionTitle, Segmented, Toggle, cx } from '../components/ui';
import { ApiRequestError } from '../lib/api';
import { haptic } from '../lib/telegram';
import { sfx } from '../lib/sound';
import { useMe, useSession } from '../state/session';
import { LANGS, getLang, setLang, tr, type Lang } from '../i18n';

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
      setError(e instanceof ApiRequestError && e.message === 'skin_locked' ? tr('Эта рубашка ещё не открыта') : tr('Не удалось сохранить настройки'));
    }
  };

  return (
    <div>
      <PageHeader title={tr('Настройки')} subtitle={tr('Сохраняются в вашем аккаунте')} />
      {error && <p role="alert" className="mb-3 rounded-2xl bg-danger/15 px-4 py-2.5 text-sm font-semibold text-danger">{error}</p>}

      <SectionTitle>{tr('Язык')}</SectionTitle>
      <Segmented
        value={getLang()}
        onChange={(lang: Lang) => { haptic.tap(); setLang(lang); }}
        options={LANGS.map((l) => ({ value: l.id, label: <><Languages className="size-4" /> {l.title}</> }))}
      />

      <SectionTitle>{tr('Оформление')}</SectionTitle>
      <Segmented
        value={s.theme}
        onChange={(theme) => void save({ theme })}
        options={[
          { value: 'system', label: <><Monitor className="size-4" /> {tr('Авто')}</> },
          { value: 'dark', label: <><Moon className="size-4" /> {tr('Тёмная')}</> },
          { value: 'light', label: <><Sun className="size-4" /> {tr('Светлая')}</> },
        ]}
      />
      <p className="mt-2 px-1 text-xs text-muted">{tr('«Авто» следует теме Telegram. Тёмная — чёрный с золотом, светлая — белый с синим.')}</p>

      <SectionTitle>{tr('Рубашка карт')}</SectionTitle>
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
              <span className="mt-2 text-xs font-bold">{tr(info.title)}</span>
              <span className="text-[10px] text-muted">{locked ? tr('с {0} уровня', { 0: info.minLevel }) : active ? tr('выбрана') : tr('доступна')}</span>
              {active && <Check className="absolute top-2 right-2 size-4 text-accent" />}
              {locked && <Lock className="absolute top-2 right-2 size-4 text-muted" />}
            </button>
          );
        })}
      </div>

      <Glass className="mt-4 overflow-hidden">
        <Toggle checked={s.fourColorSuits} onChange={(v) => void save({ fourColorSuits: v })} icon={<Palette className="size-4" />} label={tr('Четырёхцветные масти')} description={tr('Разные цвета для ♠ ♥ ♦ ♣ — легче различать')} />
        <div className="flex justify-center gap-2 pb-4">
          {(['spades', 'hearts', 'diamonds', 'clubs'] as const).map((suit) => (
            <PlayingCard key={suit} suit={suit} rank="A" width={40} fourColor={s.fourColorSuits} />
          ))}
        </div>
      </Glass>

      <SectionTitle>{tr('Игра')}</SectionTitle>
      <Glass className="divide-y divide-line overflow-hidden">
        <Toggle checked={s.sound} onChange={(v) => void save({ sound: v })} icon={<Volume2 className="size-4" />} label={tr('Звуки')} description={tr('Звуки карт и интерфейса')} />
        <Toggle checked={s.haptics} onChange={(v) => void save({ haptics: v })} icon={<Vibrate className="size-4" />} label={tr('Вибрация')} description={tr('Тактильный отклик Telegram')} />
        <Toggle checked={s.notifications} onChange={(v) => void save({ notifications: v })} icon={<Bell className="size-4" />} label={tr('Уведомления от бота')} description={tr('Приглашения, ваш ход, турниры')} />
      </Glass>

      <p className="mt-8 text-center text-xs text-muted">{tr('CARD ARENA · v0.1 · без ставок и реальных денег')}</p>
    </div>
  );
}
