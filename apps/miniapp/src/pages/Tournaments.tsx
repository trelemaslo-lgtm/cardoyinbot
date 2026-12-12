import { Crown } from 'lucide-react';
import { EmptyState, PageHeader, PhaseNotice } from '../components/ui';

export function TournamentsPage() {
  return (
    <div>
      <PageHeader title="Турниры" subtitle="Олимпийская система, швейцарка, круговые" />
      <EmptyState
        icon={<Crown className="size-7" />}
        title="Нет активных турниров"
        text="Призы в турнирах — только опыт и косметика. Никаких ставок и реальных денег."
      />
      <div className="mt-3">
        <PhaseNotice phase={4}>Регистрация, сетки и уведомления о старте через бота появятся в фазе 4.</PhaseNotice>
      </div>
    </div>
  );
}
