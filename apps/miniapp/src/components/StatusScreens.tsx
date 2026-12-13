import { motion } from 'framer-motion';
import { PlayingCard } from '@card-arena/ui';
import { RefreshCw, Send, WifiOff } from 'lucide-react';
import { botLink } from '../lib/telegram';
import { Logo } from './Logo';
import { Button } from './ui';
import { tr } from '../i18n';

function Frame({ children }: { children: React.ReactNode }) {
  return (
    <div className="safe-top safe-bottom flex min-h-full flex-col items-center justify-center px-8 text-center">
      <div className="ca-backdrop" />
      {children}
    </div>
  );
}

export function LoadingScreen() {
  return (
    <Frame>
      <motion.div animate={{ rotateY: [0, 180, 360] }} transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }} style={{ transformStyle: 'preserve-3d' }}>
        <PlayingCard faceDown skin="royal-gold" width={68} />
      </motion.div>
      <div className="mt-8">
        <Logo size="lg" />
      </div>
      <p className="mt-3 text-sm text-muted">{tr('Раздаём карты…')}</p>
    </Frame>
  );
}

export function OutsideTelegramScreen() {
  return (
    <Frame>
      <div className="flex -space-x-6">
        <PlayingCard suit="spades" rank="A" width={70} style={{ transform: 'rotate(-12deg)' }} />
        <PlayingCard suit="hearts" rank="K" width={70} style={{ transform: 'translateY(-8px)' }} />
        <PlayingCard suit="diamonds" rank="Q" width={70} style={{ transform: 'rotate(12deg)' }} />
      </div>
      <div className="mt-8">
        <Logo size="lg" />
      </div>
      <p className="mt-4 max-w-xs text-sm leading-relaxed text-muted">
        {tr('CARD ARENA работает внутри Telegram. Откройте игру через нашего бота — вход выполнится автоматически и безопасно.')}
      </p>
      <a href={botLink} className="mt-8 w-full max-w-xs">
        <Button block icon={<Send className="size-5" />}>{tr('Открыть в Telegram')}</Button>
      </a>
    </Frame>
  );
}

export function ErrorScreen({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <Frame>
      <div className="grid size-16 place-items-center rounded-2xl bg-danger/15 text-danger">
        <WifiOff className="size-8" />
      </div>
      <h1 className="mt-5 text-xl font-bold">{tr('Не удалось подключиться')}</h1>
      <p className="mt-2 max-w-xs text-sm text-muted">{message}</p>
      <Button className="mt-8" onClick={onRetry} icon={<RefreshCw className="size-5" />}>
        {tr('Повторить')}
      </Button>
    </Frame>
  );
}
