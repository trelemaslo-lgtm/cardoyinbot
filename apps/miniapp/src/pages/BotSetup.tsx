import { Bot, Play } from 'lucide-react';
import { useState } from 'react';
import { useNavigate } from 'react-router';
import { Glass, PageHeader, SectionTitle, Segmented, Toggle, Button, cx } from '../components/ui';
import { haptic } from '../lib/telegram';
import { tr } from '../i18n';

export function BotSetupPage() {
  const navigate = useNavigate();
  const [variant, setVariant] = useState<'podkidnoy' | 'perevodnoy'>('podkidnoy');
  const [opponents, setOpponents] = useState(1);
  const [level, setLevel] = useState<'easy' | 'normal'>('normal');
  const [first5, setFirst5] = useState(true);
  const [throwIn, setThrowIn] = useState<'all' | 'neighbors'>('all');

  const start = () => {
    const q = new URLSearchParams({ variant, n: String(opponents), level, first: first5 ? '5' : '6', throwIn });
    navigate(`/bot/game?${q}`);
  };

  return (
    <div>
      <PageHeader title={tr('Дурак с ботами')} subtitle={tr('Тренировка без ожидания соперников')} />

      <SectionTitle>{tr('Вариант')}</SectionTitle>
      <Segmented value={variant} onChange={setVariant} options={[{ value: 'podkidnoy', label: tr('Подкидной') }, { value: 'perevodnoy', label: tr('Переводной') }]} />

      <SectionTitle>{tr('Соперники-боты')}</SectionTitle>
      <div className="flex gap-2">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" onClick={() => { haptic.tap(); setOpponents(n); }} aria-pressed={n === opponents}
            className={cx('h-12 flex-1 rounded-2xl text-lg font-extrabold tabular-nums transition-all', n === opponents ? 'bg-accent-gradient text-on-accent' : 'glass text-muted')}>
            {n}
          </button>
        ))}
      </div>
      <p className="mt-2 px-1 text-xs text-muted">{tr('Всего за столом:')} {opponents + 1} {tr('игрока')}</p>

      <SectionTitle>{tr('Сложность')}</SectionTitle>
      <Segmented value={level} onChange={setLevel} options={[{ value: 'easy', label: tr('Лёгкий') }, { value: 'normal', label: tr('Средний') }]} />

      <SectionTitle>{tr('Правила')}</SectionTitle>
      <Glass className="divide-y divide-line overflow-hidden">
        <Toggle checked={first5} onChange={setFirst5} label={tr('Первый отбой — 5 карт')} description={tr('В самом первом отбое можно подкинуть не больше 5 карт')} />
        {opponents >= 2 && (
          <Toggle
            checked={throwIn === 'neighbors'}
            onChange={(v) => setThrowIn(v ? 'neighbors' : 'all')}
            label={tr('Подкидывают только соседи')}
            description={tr('Иначе подкидывать может любой игрок, кроме отбивающегося')}
          />
        )}
      </Glass>

      <Button className="mt-6" block icon={<Play className="size-5" />} onClick={start}>
        {tr('Начать игру')}
      </Button>
      <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-xs text-muted">
        <Bot className="size-3.5" /> {tr('Партии с ботами не влияют на рейтинг и опыт')}
      </p>
    </div>
  );
}
