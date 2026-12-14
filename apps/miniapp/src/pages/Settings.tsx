import { Bell, Check, Languages, Lock, Monitor, Moon, Palette, Sun, Vibrate, Volume2 } from 'lucide-react';
import { CARD_FACE_INFO, CARD_FACES, CARD_SKIN_INFO, CARD_SKINS, TABLE_SKIN_INFO, TABLE_SKINS, WIN_EFFECT_INFO, WIN_EFFECTS, type CardFace, type CardSkin, type SettingsPatch, type TableSkin, type WinEffect } from '@card-arena/shared-types';
import { PlayingCard } from '@card-arena/ui';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { ShoppingBag } from 'lucide-react';
import { itemStatus } from '../lib/cosmetics';
import { Glass, PageHeader, SectionTitle, Segmented, Toggle, cx } from '../components/ui';
import { ApiRequestError, errorText } from '../lib/api';
import { haptic } from '../lib/telegram';
import { sfx } from '../lib/sound';
import { useMe, useSession } from '../state/session';
import { LANGS, getLang, setLang, tr, type Lang } from '../i18n';

export function SettingsPage() {
  const me = useMe();
  const { updateSettings } = useSession();
  const navigate = useNavigate();
  const shopLink = (
    <button type="button" onClick={() => navigate('/shop')} className="flex items-center gap-1 text-xs font-bold text-accent">
      <ShoppingBag className="size-3.5" /> {tr('Ещё в магазине')}
    </button>
  );
  const s = me.settings;
  const [error, setError] = useState<string | null>(null);

  const save = async (patch: SettingsPatch) => {
    setError(null);
    try {
      await updateSettings(patch);
      if (patch.sound) sfx.success();
    } catch (e) {
      setError(e instanceof ApiRequestError && e.status === 403 ? errorText(e) : tr('Не удалось сохранить настройки'));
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

      <SectionTitle right={shopLink}>{tr('Рубашка карт')}</SectionTitle>
      <div className="grid grid-cols-3 gap-3">
        {CARD_SKINS.filter((k) => (!CARD_SKIN_INFO[k].price && !CARD_SKIN_INFO[k].premium) || itemStatus(me, 'card_back', k) === 'ok').map((skin: CardSkin) => {
          const info = CARD_SKIN_INFO[skin];
          const locked = itemStatus(me, 'card_back', skin) !== 'ok';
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

      <SectionTitle right={shopLink}>{tr('Стол')}</SectionTitle>
      <div className="grid grid-cols-3 gap-3">
        {TABLE_SKINS.filter((k) => (!TABLE_SKIN_INFO[k].price && !TABLE_SKIN_INFO[k].premium) || itemStatus(me, 'table', k) === 'ok').map((felt: TableSkin) => {
          const info = TABLE_SKIN_INFO[felt];
          const locked = itemStatus(me, 'table', felt) !== 'ok';
          const active = (s.tableSkin ?? 'green') === felt;
          return (
            <button
              key={felt}
              type="button"
              disabled={locked}
              onClick={() => { haptic.tap(); void save({ tableSkin: felt }); }}
              className={cx('glass relative flex flex-col items-center rounded-3xl px-2 pt-3 pb-3 transition-all', active && 'outline-2 outline-solid outline-accent', locked && 'opacity-55')}
              aria-pressed={active}
            >
              <span
                className="grid h-[58px] w-full place-items-center rounded-2xl ring-1 ring-white/15"
                style={{ background: `radial-gradient(110% 90% at 50% 0%, ${info.color}, #07070a 120%)` }}
              >
                <PlayingCard faceDown skin={s.cardSkin} width={30} />
              </span>
              <span className="mt-2 text-center text-xs leading-tight font-bold">{tr(info.title)}</span>
              <span className="text-[10px] text-muted">{locked ? tr('с {0} уровня', { 0: info.minLevel }) : active ? tr('выбран') : tr('доступен')}</span>
              {active && <Check className="absolute top-2 right-2 size-4 text-accent" />}
              {locked && <Lock className="absolute top-2 right-2 size-4 text-muted" />}
            </button>
          );
        })}
      </div>

      <SectionTitle right={shopLink}>{tr('Карты')}</SectionTitle>
      <div className="grid grid-cols-2 gap-3">
        {CARD_FACES.filter((k) => itemStatus(me, 'card_face', k) === 'ok').map((face: CardFace) => {
          const active = (s.cardFace ?? 'face-classic') === face;
          return (
            <button key={face} type="button" onClick={() => { haptic.tap(); sfx.card(); void save({ cardFace: face }); }}
              className={cx('glass relative flex flex-col items-center rounded-3xl px-2 pt-3 pb-2', active && 'outline-2 outline-solid outline-accent')} aria-pressed={active}>
              <span className="flex gap-1">
                <PlayingCard suit="hearts" rank="Q" width={40} faceTheme={face} fourColor={s.fourColorSuits} />
                <PlayingCard suit="clubs" rank="A" width={40} faceTheme={face} fourColor={s.fourColorSuits} />
              </span>
              <span className="mt-1.5 text-xs font-bold">{tr(CARD_FACE_INFO[face].title)}</span>
              {active && <Check className="absolute top-2 right-2 size-4 text-accent" />}
            </button>
          );
        })}
      </div>

      <SectionTitle right={shopLink}>{tr('Анимация победы')}</SectionTitle>
      <div className="grid grid-cols-3 gap-3">
        {WIN_EFFECTS.filter((k) => itemStatus(me, 'win_effect', k) === 'ok').map((fx: WinEffect) => {
          const active = (s.winEffect ?? 'win-confetti') === fx;
          return (
            <button key={fx} type="button" onClick={() => { haptic.tap(); void save({ winEffect: fx }); }}
              className={cx('glass relative flex flex-col items-center rounded-3xl px-2 py-3', active && 'outline-2 outline-solid outline-accent')} aria-pressed={active}>
              <span className="text-3xl">{WIN_EFFECT_INFO[fx].icon}</span>
              <span className="mt-1 text-center text-xs leading-tight font-bold">{tr(WIN_EFFECT_INFO[fx].title)}</span>
              {active && <Check className="absolute top-2 right-2 size-4 text-accent" />}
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
