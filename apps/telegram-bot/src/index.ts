import { callTelegram, escapeHtml, type InlineButton } from './telegram';

export interface Env {
  TELEGRAM_BOT_TOKEN: string;
  TELEGRAM_WEBHOOK_SECRET: string;
  INTERNAL_NOTIFY_SECRET: string;
  MINIAPP_URL: string;
  BOT_USERNAME: string;
  MINIAPP_SHORT_NAME: string;
}

interface Update {
  update_id: number;
  message?: {
    message_id: number;
    chat: { id: number; type: string };
    from?: { id: number; first_name: string; language_code?: string };
    text?: string;
  };
}

/** start_param values we accept: room_XXXXXX (room code), ref_<digits> (referral). */
const START_PARAM = /^(room_[A-Z0-9]{6}|ref_\d{1,20})$/;

function appLink(env: Env, startParam?: string): string {
  const base = `https://t.me/${env.BOT_USERNAME}/${env.MINIAPP_SHORT_NAME}`;
  return startParam ? `${base}?startapp=${encodeURIComponent(startParam)}` : base;
}

function shareLink(env: Env, url: string, text: string): string {
  return `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`;
}

async function handleStart(env: Env, chatId: number, firstName: string, arg: string | undefined) {
  const startParam = arg && START_PARAM.test(arg) ? arg : undefined;
  // web_app buttons only work in private chats; elsewhere use the t.me deep link.
  const openUrl = startParam ? `${env.MINIAPP_URL}/?startapp=${encodeURIComponent(startParam)}` : env.MINIAPP_URL;
  const keyboard: InlineButton[][] = [
    [{ text: startParam?.startsWith('room_') ? '🃏 Войти в комнату' : '🃏 Играть', web_app: { url: openUrl } }],
    [{ text: '👥 Пригласить друзей', url: shareLink(env, appLink(env, `ref_${chatId}`), 'Сыграем в карты в CARD ARENA? Дурак, Козёл, 108, Тысяча 🃏') }],
  ];
  const text = startParam?.startsWith('room_')
    ? `<b>${escapeHtml(firstName)}</b>, вас пригласили в комнату <code>${startParam.slice(5)}</code>. Нажмите кнопку, чтобы сесть за стол.`
    : `Добро пожаловать в <b>CARD ARENA</b>, ${escapeHtml(firstName)}!\n\nКлассические карточные игры онлайн: Дурак, Козёл, 108 и Тысяча. Играйте с друзьями или случайными соперниками.\n\nБез ставок и реальных денег — только игра, рейтинг и достижения.`;
  await callTelegram(env.TELEGRAM_BOT_TOKEN, 'sendMessage', {
    chat_id: chatId,
    text,
    parse_mode: 'HTML',
    reply_markup: { inline_keyboard: keyboard },
  });
}

async function handleUpdate(env: Env, update: Update) {
  const msg = update.message;
  if (!msg?.text || msg.chat.type !== 'private') return;
  const [command, arg] = msg.text.trim().split(/\s+/, 2);
  const name = msg.from?.first_name ?? 'игрок';
  switch (command?.split('@')[0]) {
    case '/start':
      return handleStart(env, msg.chat.id, name, arg);
    case '/invite':
      return callTelegram(env.TELEGRAM_BOT_TOKEN, 'sendMessage', {
        chat_id: msg.chat.id,
        text: 'Отправьте друзьям ссылку — они сразу попадут в CARD ARENA:',
        reply_markup: { inline_keyboard: [[{ text: '📨 Поделиться', url: shareLink(env, appLink(env, `ref_${msg.chat.id}`), 'Заходи в CARD ARENA 🃏') }]] },
      });
    case '/help':
      return callTelegram(env.TELEGRAM_BOT_TOKEN, 'sendMessage', {
        chat_id: msg.chat.id,
        text: '/start — открыть игру\n/invite — пригласить друзей\n/help — помощь',
      });
    default:
      return handleStart(env, msg.chat.id, name, undefined);
  }
}

type NotifyKind = 'room_invite' | 'tournament_starting' | 'your_turn';
interface NotifyBody {
  kind: NotifyKind;
  telegramId: number;
  roomCode?: string;
  fromName?: string;
  tournamentTitle?: string;
}

/** Internal endpoint for other Workers. Users never call this; requires INTERNAL_NOTIFY_SECRET. */
async function handleNotify(env: Env, body: NotifyBody): Promise<Response> {
  if (!Number.isSafeInteger(body.telegramId) || body.telegramId <= 0) return new Response('bad telegramId', { status: 400 });
  let text: string;
  let startParam: string | undefined;
  switch (body.kind) {
    case 'room_invite':
      if (!body.roomCode || !/^[A-Z0-9]{6}$/.test(body.roomCode)) return new Response('bad roomCode', { status: 400 });
      startParam = `room_${body.roomCode}`;
      text = `🃏 <b>${escapeHtml((body.fromName ?? 'Друг').slice(0, 64))}</b> приглашает вас в комнату <code>${body.roomCode}</code>`;
      break;
    case 'your_turn':
      if (!body.roomCode || !/^[A-Z0-9]{6}$/.test(body.roomCode)) return new Response('bad roomCode', { status: 400 });
      startParam = `room_${body.roomCode}`;
      text = '⏳ Ваш ход! Соперники ждут.';
      break;
    case 'tournament_starting':
      text = `🏆 Турнир «${escapeHtml((body.tournamentTitle ?? '').slice(0, 96))}» скоро начнётся!`;
      break;
    default:
      return new Response('bad kind', { status: 400 });
  }
  try {
    await callTelegram(env.TELEGRAM_BOT_TOKEN, 'sendMessage', {
      chat_id: body.telegramId,
      text,
      parse_mode: 'HTML',
      reply_markup: { inline_keyboard: [[{ text: 'Открыть', url: appLink(env, startParam) }]] },
    });
  } catch (e) {
    // 403 = user never started the bot / blocked it. Not an error for the caller.
    return Response.json({ delivered: false, reason: String(e).includes('403') ? 'blocked' : 'failed' }, { status: 200 });
  }
  return Response.json({ delivered: true });
}

function safeEqual(a: string, b: string): boolean {
  if (!a || a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === 'POST' && url.pathname === '/webhook') {
      if (!safeEqual(request.headers.get('x-telegram-bot-api-secret-token') ?? '', env.TELEGRAM_WEBHOOK_SECRET)) {
        return new Response('forbidden', { status: 403 });
      }
      const update = (await request.json().catch(() => null)) as Update | null;
      if (update) {
        try {
          await handleUpdate(env, update);
        } catch (e) {
          console.error('update failed', e);
        }
      }
      // Always 200 so Telegram does not retry-storm on a bad update.
      return new Response('ok');
    }
    if (request.method === 'POST' && url.pathname === '/internal/notify') {
      const auth = request.headers.get('authorization') ?? '';
      if (!safeEqual(auth, `Bearer ${env.INTERNAL_NOTIFY_SECRET}`)) return new Response('forbidden', { status: 403 });
      const body = (await request.json().catch(() => null)) as NotifyBody | null;
      if (!body) return new Response('bad json', { status: 400 });
      return handleNotify(env, body);
    }
    if (url.pathname === '/health') return Response.json({ ok: true, service: 'card-arena-bot' });
    return new Response('not found', { status: 404 });
  },
};
