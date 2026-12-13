-- CARD ARENA — more cosmetics: card backs and table cloths, earned by level (never sold).
-- Adds user_settings.table_skin and teaches get_me / update_user_settings about it.

begin;

alter table public.user_settings
  add column if not exists table_skin text not null default 'green' check (char_length(table_skin) <= 32);

insert into public.cosmetic_items (id, kind, title, unlock_rule, sort_order) values
  ('classic',     'card_back', 'Классика',           '{"level": 1}',  10),
  ('emerald',     'card_back', 'Изумруд',            '{"level": 2}',  15),
  ('arctic-blue', 'card_back', 'Арктика',            '{"level": 3}',  20),
  ('sunset',      'card_back', 'Закат',              '{"level": 4}',  25),
  ('royal-gold',  'card_back', 'Королевское золото', '{"level": 5}',  30),
  ('samarkand',   'card_back', 'Самарканд',          '{"level": 6}',  35),
  ('sakura',      'card_back', 'Сакура',             '{"level": 8}',  40),
  ('midnight',    'card_back', 'Полночь',            '{"level": 10}', 45),
  ('neon',        'card_back', 'Неон',               '{"level": 12}', 50),
  ('obsidian',    'card_back', 'Обсидиан',           '{"level": 15}', 55),
  ('green',       'table',     'Зелёное сукно',      '{"level": 1}',  110),
  ('navy',        'table',     'Ночной синий',       '{"level": 2}',  120),
  ('burgundy',    'table',     'Бордо',              '{"level": 4}',  130),
  ('purple',      'table',     'Аметист',            '{"level": 6}',  140),
  ('teal',        'table',     'Лазурь',             '{"level": 8}',  150),
  ('walnut',      'table',     'Орех',               '{"level": 10}', 160),
  ('onyx',        'table',     'Оникс',              '{"level": 14}', 170)
on conflict (id) do update set kind = excluded.kind, title = excluded.title,
  unlock_rule = excluded.unlock_rule, sort_order = excluded.sort_order;

create or replace function public.get_me(p_user_id uuid) returns jsonb
language sql stable security definer
set search_path = public, pg_temp
as $$
  select jsonb_build_object(
    'user', jsonb_build_object(
      'id', u.id, 'telegramId', u.telegram_id, 'username', u.username,
      'firstName', u.first_name, 'lastName', u.last_name, 'photoUrl', u.photo_url,
      'xp', u.xp, 'level', u.level, 'createdAt', u.created_at,
      'isBanned', u.is_banned),
    'settings', jsonb_build_object(
      'theme', s.theme, 'language', s.language, 'sound', s.sound, 'haptics', s.haptics,
      'notifications', s.notifications, 'cardSkin', s.card_skin, 'tableSkin', s.table_skin,
      'fourColorSuits', s.four_color_suits),
    'stats', coalesce((
      select jsonb_agg(jsonb_build_object(
        'gameType', st.game_type, 'played', st.played, 'wins', st.wins, 'losses', st.losses,
        'draws', st.draws, 'rating', st.rating, 'bestStreak', st.best_streak,
        'currentStreak', st.current_streak) order by st.game_type)
      from public.user_statistics st where st.user_id = u.id), '[]'::jsonb)
  )
  from public.users u
  join public.user_settings s on s.user_id = u.id
  where u.id = p_user_id
$$;

-- Cosmetics are earned, never trusted from the client: unlock level is enforced here.
create or replace function public.check_cosmetic(p_user_id uuid, p_item text, p_kind public.cosmetic_kind) returns void
language plpgsql stable security definer
set search_path = public, pg_temp
as $$
declare
  v_required integer;
begin
  select coalesce((unlock_rule->>'level')::integer, 1) into v_required
    from public.cosmetic_items where id = p_item and kind = p_kind;
  if v_required is null then
    raise exception 'unknown_skin' using errcode = 'P0001';
  end if;
  if v_required > (select level from public.users where id = p_user_id) then
    raise exception 'skin_locked' using errcode = 'P0001';
  end if;
end $$;

create or replace function public.update_user_settings(p_user_id uuid, p_patch jsonb) returns jsonb
language plpgsql security definer
set search_path = public, pg_temp
as $$
begin
  if p_patch ? 'cardSkin' then
    perform public.check_cosmetic(p_user_id, p_patch->>'cardSkin', 'card_back');
  end if;
  if p_patch ? 'tableSkin' then
    perform public.check_cosmetic(p_user_id, p_patch->>'tableSkin', 'table');
  end if;

  update public.user_settings set
    theme            = coalesce(p_patch->>'theme', theme),
    language         = coalesce(p_patch->>'language', language),
    sound            = coalesce((p_patch->>'sound')::boolean, sound),
    haptics          = coalesce((p_patch->>'haptics')::boolean, haptics),
    notifications    = coalesce((p_patch->>'notifications')::boolean, notifications),
    card_skin        = coalesce(p_patch->>'cardSkin', card_skin),
    table_skin       = coalesce(p_patch->>'tableSkin', table_skin),
    four_color_suits = coalesce((p_patch->>'fourColorSuits')::boolean, four_color_suits)
  where user_id = p_user_id;
  if not found then
    raise exception 'settings not found' using errcode = 'P0002';
  end if;
  return public.get_me(p_user_id);
end $$;

-- Only the Worker (service_role) may call these.
revoke all on function public.check_cosmetic(uuid, text, public.cosmetic_kind) from public, anon, authenticated;
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'service_role') then
    grant execute on function public.check_cosmetic(uuid, text, public.cosmetic_kind) to service_role;
  end if;
end $$;

commit;

notify pgrst, 'reload schema';
