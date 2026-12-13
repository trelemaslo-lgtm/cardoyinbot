import { Crown } from 'lucide-react';
import { EmptyState, PageHeader, PhaseNotice } from '../components/ui';
import { tr } from '../i18n';

export function TournamentsPage() {
  return (
    <div>
      <PageHeader title={tr('Турниры')} subtitle={tr('Олимпийская система, швейцарка, круговые')} />
      <EmptyState
        icon={<Crown className="size-7" />}
        title={tr('Нет активных турниров')}
        text={tr('Призы в турнирах — только опыт и косметика. Никаких ставок и реальных денег.')}
      />
      <div className="mt-3">
        <PhaseNotice phase={4}>{tr('Регистрация, сетки и уведомления о старте через бота появятся в фазе 4.')}</PhaseNotice>
      </div>
    </div>
  );
}
