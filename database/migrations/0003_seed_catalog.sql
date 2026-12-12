-- Static catalogue data: achievements, daily missions, cosmetics. Idempotent.
begin;

insert into public.achievements (id, title, description, icon, game_type, goal, xp_reward, sort_order) values
  ('first_game',     'Первая партия',     'Сыграйте свою первую партию',          'cards',  null,      1,   50, 10),
  ('first_win',      'Первая победа',     'Выиграйте первую партию',              'trophy', null,      1,  100, 20),
  ('durak_10_wins',  'Не дурак',          'Выиграйте 10 партий в Дурака',         'crown',  'durak',  10,  250, 30),
  ('streak_5',       'Серия',             'Выиграйте 5 партий подряд',            'flame',  null,      5,  300, 40),
  ('kozel_team_10',  'Командный игрок',   'Выиграйте 10 партий в Козла',          'users',  'kozel',  10,  250, 50),
  ('thousand_1000',  'Тысячник',          'Выиграйте партию в Тысячу',            'star',   'thousand', 1, 200, 60),
  ('games_100',      'Завсегдатай',       'Сыграйте 100 партий',                  'medal',  null,    100,  500, 70)
on conflict (id) do update set title = excluded.title, description = excluded.description,
  icon = excluded.icon, game_type = excluded.game_type, goal = excluded.goal,
  xp_reward = excluded.xp_reward, sort_order = excluded.sort_order;

insert into public.daily_missions (id, title, description, game_type, goal, xp_reward) values
  ('play_3',        'Разминка',        'Сыграйте 3 партии',                   null,     3, 60),
  ('win_1',         'Победитель дня',  'Выиграйте 1 партию',                  null,     1, 80),
  ('durak_play_2',  'Дурак дня',       'Сыграйте 2 партии в Дурака',          'durak',  2, 50),
  ('with_friend',   'Вместе веселее',  'Сыграйте партию в комнате с другом',  null,     1, 70)
on conflict (id) do update set title = excluded.title, description = excluded.description,
  game_type = excluded.game_type, goal = excluded.goal, xp_reward = excluded.xp_reward;

insert into public.cosmetic_items (id, kind, title, unlock_rule, sort_order) values
  ('classic',     'card_back', 'Классика',           '{"level": 1}', 10),
  ('arctic-blue', 'card_back', 'Арктика',            '{"level": 3}', 20),
  ('royal-gold',  'card_back', 'Королевское золото', '{"level": 5}', 30)
on conflict (id) do update set kind = excluded.kind, title = excluded.title,
  unlock_rule = excluded.unlock_rule, sort_order = excluded.sort_order;

commit;
