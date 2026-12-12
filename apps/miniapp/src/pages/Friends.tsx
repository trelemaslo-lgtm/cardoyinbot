import { Send, UserPlus, Users } from 'lucide-react';
import { Button, EmptyState, Glass, PageHeader, PhaseNotice, SectionTitle } from '../components/ui';
import { shareInvite } from '../lib/telegram';
import { useMe } from '../state/session';

export function FriendsPage() {
  const me = useMe();
  const invite = () => shareInvite(`ref_${me.user.telegramId}`, 'Заходи в CARD ARENA — сыграем в Дурака, Козла, 108 или Тысячу 🃏');
  return (
    <div>
      <PageHeader title="Друзья" subtitle="Играйте вместе и следите за успехами" />
      <Glass strong className="flex items-center gap-4 p-5">
        <span className="bg-accent-gradient grid size-12 place-items-center rounded-2xl text-on-accent"><UserPlus className="size-6" /></span>
        <div className="flex-1">
          <p className="font-bold">Пригласите друзей</p>
          <p className="text-xs text-muted">Отправьте ссылку в любой чат Telegram</p>
        </div>
      </Glass>
      <Button className="mt-3" block onClick={invite} icon={<Send className="size-5" />}>Пригласить</Button>

      <SectionTitle>Список друзей</SectionTitle>
      <EmptyState icon={<Users className="size-7" />} title="Пока пусто" text="Здесь появятся друзья, заявки и их статус онлайн." />
      <div className="mt-3">
        <PhaseNotice phase={4}>Заявки в друзья, блокировка и жалобы — фаза 4. Таблицы и политики доступа уже есть в базе.</PhaseNotice>
      </div>
    </div>
  );
}
