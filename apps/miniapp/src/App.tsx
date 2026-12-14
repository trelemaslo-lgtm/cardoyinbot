import { CardFaceContext } from '@card-arena/ui';
import { MotionConfig } from 'framer-motion';
import { Component, lazy as reactLazy, Suspense, type ComponentType, type ReactNode } from 'react';
import { BrowserRouter, Navigate, Route, Routes, useLocation } from 'react-router';
import { AppShell } from './components/AppShell';
import { ErrorScreen, LoadingScreen, OutsideTelegramScreen } from './components/StatusScreens';
import { Skeleton } from './components/ui';
import { HomePage } from './pages/Home';
import { SessionProvider, useSession } from './state/session';
import { useApplyTheme } from './state/theme';
import { DEFAULT_SETTINGS } from '@card-arena/shared-types';
import { tr } from './i18n';

/**
 * lazy() that survives a new deployment: if an old cached page asks for a chunk that no longer exists,
 * reload once to pick up the new index.html instead of showing an empty screen.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function lazy<T extends ComponentType<any>>(load: () => Promise<{ default: T }>) {
  return reactLazy(() =>
    load().then(
      (m) => {
        sessionStorage.removeItem('ca:chunk-reload');
        return m;
      },
      (err: unknown) => {
        if (!sessionStorage.getItem('ca:chunk-reload')) {
          sessionStorage.setItem('ca:chunk-reload', '1');
          window.location.reload();
          return new Promise<never>(() => undefined);
        }
        throw err;
      },
    ),
  );
}

/** Shows what went wrong instead of a blank page. */
class PageErrorBoundary extends Component<{ children: ReactNode; resetKey: string }, { error: Error | null }> {
  override state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  override componentDidUpdate(prev: { resetKey: string }) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null });
  }
  override render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="py-16 text-center">
        <p className="text-lg font-bold">{tr('Не удалось открыть экран')}</p>
        <p className="mt-1 text-xs break-words text-muted">{this.state.error.message}</p>
        <button type="button" className="mt-5 rounded-2xl bg-accent px-5 py-3 font-bold text-on-accent" onClick={() => window.location.reload()}>
          {tr('Обновить')}
        </button>
      </div>
    );
  }
}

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
const KozelSetupPage = lazy(() => import('./pages/BotSetupMore').then((m) => ({ default: m.KozelSetupPage })));
const G108SetupPage = lazy(() => import('./pages/BotSetupMore').then((m) => ({ default: m.G108SetupPage })));
const ThousandSetupPage = lazy(() => import('./pages/BotSetupMore').then((m) => ({ default: m.ThousandSetupPage })));
const KozelGamePage = lazy(() => import('./pages/KozelGame').then((m) => ({ default: m.KozelGamePage })));
const G108GamePage = lazy(() => import('./pages/G108Game').then((m) => ({ default: m.G108GamePage })));
const ThousandGamePage = lazy(() => import('./pages/ThousandGame').then((m) => ({ default: m.ThousandGamePage })));
const RoomPage = lazy(() => import('./pages/Room').then((m) => ({ default: m.RoomPage })));
const ShopPage = lazy(() => import('./pages/Shop').then((m) => ({ default: m.ShopPage })));
const InvitePage = lazy(() => import('./pages/Invite').then((m) => ({ default: m.InvitePage })));
const StatsPage = lazy(() => import('./pages/Stats').then((m) => ({ default: m.StatsPage })));
const SettingsPage = lazy(() => import('./pages/Settings').then((m) => ({ default: m.SettingsPage })));

function Gate() {
  const { status, error, retry, me } = useSession();
  const location = useLocation();
  useApplyTheme(me?.settings.theme ?? DEFAULT_SETTINGS.theme);

  if (status === 'loading') return <LoadingScreen />;
  if (status === 'outside-telegram') return <OutsideTelegramScreen />;
  if (status === 'error' || !me) return <ErrorScreen message={error ?? tr('Неизвестная ошибка')} onRetry={retry} />;

  return (
    <CardFaceContext.Provider value={me.settings.cardFace ?? 'face-classic'}>
    <AppShell>
      <PageErrorBoundary resetKey={location.pathname}>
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
          <Route path="/shop" element={<ShopPage />} />
          <Route path="/invite" element={<InvitePage />} />
          <Route path="/stats" element={<StatsPage />} />
          <Route path="/room/:code" element={<RoomPage />} />
          <Route path="/bot" element={<BotSetupPage />} />
          <Route path="/bot/game" element={<BotGamePage />} />
          <Route path="/bot/kozel" element={<KozelSetupPage />} />
          <Route path="/bot/kozel/play" element={<KozelGamePage />} />
          <Route path="/bot/108" element={<G108SetupPage />} />
          <Route path="/bot/108/play" element={<G108GamePage />} />
          <Route path="/bot/1000" element={<ThousandSetupPage />} />
          <Route path="/bot/1000/play" element={<ThousandGamePage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
      </PageErrorBoundary>
    </AppShell>
    </CardFaceContext.Provider>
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
