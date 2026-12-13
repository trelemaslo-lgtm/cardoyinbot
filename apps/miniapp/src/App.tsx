import { MotionConfig } from 'framer-motion';
import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router';
import { AppShell } from './components/AppShell';
import { ErrorScreen, LoadingScreen, OutsideTelegramScreen } from './components/StatusScreens';
import { Skeleton } from './components/ui';
import { HomePage } from './pages/Home';
import { SessionProvider, useSession } from './state/session';
import { useApplyTheme } from './state/theme';
import { DEFAULT_SETTINGS } from '@card-arena/shared-types';

// Secondary screens are code-split to keep the first load small on mobile networks.
const GamesPage = lazy(() => import('./pages/Games').then((m) => ({ default: m.GamesPage })));
const GameDetailPage = lazy(() => import('./pages/GameDetail').then((m) => ({ default: m.GameDetailPage })));
const PlayOnlinePage = lazy(() => import('./pages/PlayOnline').then((m) => ({ default: m.PlayOnlinePage })));
const CreateRoomPage = lazy(() => import('./pages/CreateRoom').then((m) => ({ default: m.CreateRoomPage })));
const FriendsPage = lazy(() => import('./pages/Friends').then((m) => ({ default: m.FriendsPage })));
const TournamentsPage = lazy(() => import('./pages/Tournaments').then((m) => ({ default: m.TournamentsPage })));
const LeaderboardPage = lazy(() => import('./pages/Leaderboard').then((m) => ({ default: m.LeaderboardPage })));
const ProfilePage = lazy(() => import('./pages/Profile').then((m) => ({ default: m.ProfilePage })));
const BotSetupPage = lazy(() => import('./pages/BotSetup').then((m) => ({ default: m.BotSetupPage })));
const BotGamePage = lazy(() => import('./pages/BotGame').then((m) => ({ default: m.BotGamePage })));
const SettingsPage = lazy(() => import('./pages/Settings').then((m) => ({ default: m.SettingsPage })));

function Gate() {
  const { status, error, retry, me } = useSession();
  useApplyTheme(me?.settings.theme ?? DEFAULT_SETTINGS.theme);

  if (status === 'loading') return <LoadingScreen />;
  if (status === 'outside-telegram') return <OutsideTelegramScreen />;
  if (status === 'error' || !me) return <ErrorScreen message={error ?? 'Неизвестная ошибка'} onRetry={retry} />;

  return (
    <AppShell>
      <Suspense fallback={<div className="space-y-3"><Skeleton className="h-10 w-1/2" /><Skeleton className="h-40" /><Skeleton className="h-40" /></div>}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/games" element={<GamesPage />} />
          <Route path="/games/:id" element={<GameDetailPage />} />
          <Route path="/play" element={<PlayOnlinePage />} />
          <Route path="/create" element={<CreateRoomPage />} />
          <Route path="/friends" element={<FriendsPage />} />
          <Route path="/tournaments" element={<TournamentsPage />} />
          <Route path="/leaderboard" element={<LeaderboardPage />} />
          <Route path="/profile" element={<ProfilePage />} />
          <Route path="/settings" element={<SettingsPage />} />
          <Route path="/bot" element={<BotSetupPage />} />
          <Route path="/bot/game" element={<BotGamePage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </AppShell>
  );
}

export function App() {
  return (
    <MotionConfig reducedMotion="user">
      <BrowserRouter>
        <SessionProvider>
          <Gate />
        </SessionProvider>
      </BrowserRouter>
    </MotionConfig>
  );
}
