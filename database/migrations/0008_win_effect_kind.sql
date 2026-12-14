-- CARD ARENA — new cosmetic kind for victory animations.
-- Run this file ON ITS OWN, before 0009_seasons.sql: Postgres only lets a new enum value be used
-- after the statement that adds it has been committed.
alter type public.cosmetic_kind add value if not exists 'win_effect';
