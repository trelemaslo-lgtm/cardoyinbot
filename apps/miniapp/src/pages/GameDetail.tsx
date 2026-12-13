import { Bot, Layers, Plus, Swords, Users } from 'lucide-react';
import { GAMES } from '@card-arena/shared-types';
import { Navigate, useNavigate, useParams } from 'react-router';
import { GameArt } from '../components/GameArt';
import { Badge, Button, Glass, PhaseNotice, SectionTitle } from '../components/ui';
import { useMe } from '../state/session';

export function GameDetailPage() {
  const { id } = useParams();
  const me = useMe();
  const navigate = useNavigate();
  const game = GAMES.find((g) => g.id === id);
  if (!game) return <Navigate to="/games" replace />;

  return (
    <div>
      <Glass strong className="flex flex-col items-center px-5 pt-7 pb-6 text-center">
        <GameArt game={game.id} fourColor={me.settings.fourColorSuits} width={64} />
        <h1 className="mt-4 text-3xl font-extrabold">{game.title}</h1>
        <p className="text-sm text-muted">{game.subtitle}</p>
        <div className="mt-4 flex flex-wrap justify-center gap-2">
          <Badge><Users className="size-3" /> {game.minPlayers === game.maxPlayers ? game.minPlayers : `${game.minPlayers}–${game.maxPlayers}`}</Badge>
          <Badge><Layers className="size-3" /> {game.deck} карт</Badge>
          {game.teams && <Badge>Команды</Badge>}
        </div>
      </Glass>

      <SectionTitle>Кратко о правилах</SectionTitle>
      <Glass className="p-5 text-[15px] leading-relaxed">{game.summary}</Glass>

      {game.variants.length > 1 && (
        <>
          <SectionTitle>Варианты</SectionTitle>
          <div className="flex flex-wrap gap-2">
            {game.variants.map((v) => (
              <span key={v.id} className="glass rounded-2xl px-4 py-2 text-sm font-semibold">{v.title}</span>
            ))}
          </div>
        </>
      )}

      {game.id === 'durak' && (
        <Button className="mt-6" block onClick={() => navigate('/bot')} icon={<Bot className="size-5" />}>Играть с ботами</Button>
      )}
      <div className="mt-3 grid grid-cols-2 gap-3">
        <Button variant="secondary" onClick={() => navigate(`/play?game=${game.id}`)} icon={<Swords className="size-5" />}>Онлайн</Button>
        <Button variant="secondary" onClick={() => navigate(`/create?game=${game.id}`)} icon={<Plus className="size-5" />}>Комната</Button>
      </div>
      <div className="mt-4">
        <PhaseNotice phase={game.phase}>
          {game.id === 'durak'
            ? 'Игра с ботами уже доступна. Онлайн-комнаты с живыми соперниками подключаются в фазе 2.'
            : `Движок «${game.title}» с настраиваемыми правилами подключается в фазе ${game.phase}.`}
        </PhaseNotice>
      </div>
    </div>
  );
}
