import { Bot, Play } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router';
import { Button, cx, Glass, PageHeader, SectionTitle, Segmented, Toggle } from '../components/ui';
import { haptic } from '../lib/telegram';

function Count({ value, options, onChange, note }: { value: number; options: number[]; onChange: (n: number) => void; note: string }) {
  return (
    <>
      <div className="flex gap-2">
        {options.map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => { haptic.tap(); onChange(n); }}
            aria-pressed={n === value}
            className={cx('h-12 flex-1 rounded-2xl text-lg font-extrabold tabular-nums transition-all', n === value ? 'bg-accent-gradient text-on-accent' : 'glass text-muted')}
          >
            {n}
          </button>
        ))}
      </div>
      <p className="mt-2 px-1 text-xs text-muted">{note}</p>
    </>
  );
}

function Rules({ items }: { items: ReactNode[] }) {
  return (
    <Glass className="p-4">
      <ul className="list-disc space-y-1.5 pl-4 text-sm text-muted">
        {items.map((x, i) => <li key={i}>{x}</li>)}
      </ul>
    </Glass>
  );
}

function Shell({ title, subtitle, children, onStart }: { title: string; subtitle: string; children: ReactNode; onStart: () => void }) {
  return (
    <div>
      <PageHeader title={title} subtitle={subtitle} />
      {children}
      <Button className="mt-6" block icon={<Play className="size-5" />} onClick={onStart}>
        Начать игру
      </Button>
      <p className="mt-3 flex items-center justify-center gap-1.5 text-center text-xs text-muted">
        <Bot className="size-3.5" /> Партии с ботами не влияют на рейтинг и опыт
      </p>
    </div>
  );
}

function Level({ value, onChange }: { value: 'easy' | 'normal'; onChange: (v: 'easy' | 'normal') => void }) {
  return (
    <>
      <SectionTitle>Сложность</SectionTitle>
      <Segmented value={value} onChange={onChange} options={[{ value: 'easy', label: 'Лёгкий' }, { value: 'normal', label: 'Средний' }]} />
    </>
  );
}

export const KOZEL_RULES = [
  '1 на 1 или 2 на 2 (партнёр сидит напротив). Колода 36 карт.',
  'Очки: туз 11, десятка 10, король 4, дама 3, валет 2, 9–6 — 0. Всего 120, для победы в игре нужно 61.',
  'Каждому по 4 карты, остальные — колода. В самом низу лежит закрытый козырь, над ним — открытый козырь, его видят все.',
  'Когда открытый козырь взят, следующий игрок забирает закрытый — его масть становится новым козырем.',
  'Ход: одна или несколько карт одной масти. Остальные по часовой стрелке отвечают тем же числом карт: бьют (старшей картой той же масти или козырем) или сбрасывают столько же карт.',
  'Карты раунда забирает последний, кто побил. Он первым добирает из колоды до 4 карт и ходит следующим.',
  'С четырьмя картами одной масти можно ходить вне очереди; если таких двое — право у того, чья очередь раньше.',
  'Очки партнёров складываются. Забравший последние карты начинает следующую игру.',
  'Штраф проигравшим за игру: 30 очков и больше — −2, от 1 до 29 — −4, ни одного очка — −6. При 60:60 штрафа нет.',
  'Штрафы копятся. Кто первым набрал −12, проиграл партию.',
];

export function KozelSetupPage() {
  const navigate = useNavigate();
  const [level, setLevel] = useState<'easy' | 'normal'>('normal');
  const [mode, setMode] = useState<'2' | '4'>('4');
  return (
    <Shell
      title="Козёл с ботами"
      subtitle={mode === '4' ? '2 на 2: вы и бот-партнёр против двух ботов' : '1 на 1 против бота'}
      onStart={() => navigate(`/bot/kozel/play?${new URLSearchParams({ level, players: mode })}`)}
    >
      <SectionTitle>Режим</SectionTitle>
      <Segmented value={mode} onChange={setMode} options={[{ value: '2', label: '1 на 1' }, { value: '4', label: '2 на 2' }]} />
      <Level value={level} onChange={setLevel} />
      <SectionTitle>Как играть</SectionTitle>
      <Rules items={KOZEL_RULES} />
    </Shell>
  );
}

export function G108SetupPage() {
  const navigate = useNavigate();
  const [n, setN] = useState(2);
  const [level, setLevel] = useState<'easy' | 'normal'>('normal');
  const [half, setHalf] = useState(false);
  return (
    <Shell
      title="108 с ботами"
      subtitle="Избавьтесь от карт первым и не наберите больше 108"
      onStart={() => navigate(`/bot/108/play?${new URLSearchParams({ n: String(n), level, reset: half ? 'half' : 'zero' })}`)}
    >
      <SectionTitle>Соперники-боты</SectionTitle>
      <Count value={n} options={[1, 2, 3, 4, 5]} onChange={setN} note={`Всего за столом: ${n + 1} игрока`} />
      <Level value={level} onChange={setLevel} />
      <SectionTitle>Правила</SectionTitle>
      <Glass className="divide-y divide-line overflow-hidden">
        <Toggle checked={half} onChange={setHalf} label="Ровно 108 — счёт делится пополам" description="Иначе ровно 108 обнуляет счёт" />
      </Glass>
      <SectionTitle>Как играть</SectionTitle>
      <Rules
        items={[
          'По 5 карт каждому, одна карта открывается. Кладите карту той же масти или того же достоинства.',
          'Дама кладётся на любую карту — вы заказываете масть.',
          '6 — следующий берёт 1 карту и пропускает ход; 7 — берёт 2 и пропускает; туз — пропуск хода.',
          '8 нужно сразу накрыть своей картой; нечем — берите из колоды, пока не накроете.',
          'Нет подходящей карты — возьмите одну; не подошла — «Пас».',
          'Кто избавился от карт — выиграл кон. Остальным пишутся очки за карты на руках: 6–10 по номиналу, В 2, Д 3, К 4, Т 11. Закончить дамой: −20 (пиковой: −40).',
          'Перебор больше 108 — выбывание. Побеждает последний оставшийся.',
        ]}
      />
    </Shell>
  );
}

export function ThousandSetupPage() {
  const navigate = useNavigate();
  const [n, setN] = useState(2);
  const [level, setLevel] = useState<'easy' | 'normal'>('normal');
  const [step, setStep] = useState<'5' | '10'>('5');
  const [barrel, setBarrel] = useState(true);
  const [bolts, setBolts] = useState(true);
  const [dump, setDump] = useState(false);
  return (
    <Shell
      title="Тысяча с ботами"
      subtitle="Торгуйтесь, берите прикуп, объявляйте марьяжи"
      onStart={() =>
        navigate(`/bot/1000/play?${new URLSearchParams({ n: String(n), level, step, barrel: barrel ? '1' : '0', bolts: bolts ? '1' : '0', dump: dump ? '1' : '0' })}`)
      }
    >
      <SectionTitle>Соперники-боты</SectionTitle>
      <Count value={n} options={[1, 2, 3]} onChange={setN} note={n === 3 ? 'Вчетвером: сдающий пропускает раздачу' : `Всего за столом: ${n + 1} игрока`} />
      <Level value={level} onChange={setLevel} />
      <SectionTitle>Правила</SectionTitle>
      <Segmented value={step} onChange={setStep} options={[{ value: '5', label: 'Шаг торга 5' }, { value: '10', label: 'Шаг торга 10' }]} />
      <Glass className="mt-3 divide-y divide-line overflow-hidden">
        <Toggle checked={barrel} onChange={setBarrel} label="Бочка (880)" description="На 880 очках нужно сыграть свой заказ за 3 раздачи, иначе −120" />
        <Toggle checked={bolts} onChange={setBolts} label="Болты" description="Раздача без очков — болт; каждый третий болт −120" />
        <Toggle checked={dump} onChange={setDump} label="Самосвал 555" description="Ровно 555 очков обнуляют счёт" />
      </Glass>
      <SectionTitle>Как играть</SectionTitle>
      <Rules
        items={[
          '24 карты (9–Т). Втроём по 7 карт и 3 в прикуп, вдвоём по 10 и 4 в прикуп.',
          'Очки: туз 11, десятка 10, король 4, дама 3, валет 2. Старшинство: Т > 10 > К > Д > В > 9.',
          'Торг начинается со 100 (первый игрок обязан). Без марьяжа на руках — не больше 120.',
          'Заказавший берёт прикуп и отдаёт по карте соперникам (вдвоём — сносит 4 карты), может повысить заказ.',
          'Нужно ходить в масть; нет масти — бить козырем, если он объявлен.',
          'Марьяж (К+Д одной масти) объявляется, когда вы заходите королём или дамой пары, взяв хотя бы одну взятку: ♠40, ♣60, ♦80, ♥100. Эта масть становится козырем.',
          'Сыграл заказ — +заказ, нет — −заказ. Остальные записывают свои очки (округление до 5). Побеждает первый, набравший 1000.',
        ]}
      />
    </Shell>
  );
}
