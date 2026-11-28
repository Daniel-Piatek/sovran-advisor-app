-- Checks for cloud/quest-ticks.sql. Run on a THROWAWAY Postgres only, never the Sovran cloud, after the other checks
-- (group-feed, tell-daniel, group-alerts, group-push, quest-remind: it uses their stand-in students and phone):
--   psql -v ON_ERROR_STOP=1 -d gf_test -f cloud/quest-ticks.test.sql
\set ON_ERROR_STOP 1
\ir quest-ticks.sql
\ir quest-ticks.sql

CREATE OR REPLACE FUNCTION pg_temp.ok(cond boolean, what text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', what; END IF; RAISE NOTICE 'ok: %', what; END $$;

DO $$
DECLARE A text := repeat('a', 64); P text := repeat('7', 64); X text := repeat('9', 64); G text := repeat('f', 64); GP text := repeat('6', 64);
        today date := current_date; r jsonb;
BEGIN
  DELETE FROM group_feed.quest_ticks;
  PERFORM group_feed.phone_key(A, P);

  PERFORM pg_temp.ok(group_feed.quest_tick_set(X, 'SQ01-2', today, 'p1', 1)->>'error' = 'nokey', 'an unknown key keeps no ticks');
  PERFORM pg_temp.ok(group_feed.quest_tick_set(A, 'no week', today, 'p1', 1)->>'error' = 'bad', 'a week key is checked');
  PERFORM pg_temp.ok(group_feed.quest_tick_set(A, 'SQ01-2', today, 'p 1', 1)->>'error' = 'bad', 'a practice id is checked');
  PERFORM pg_temp.ok(group_feed.quest_tick_set(A, 'SQ01-2', today, 'p1', 10)->>'error' = 'bad', 'a count from 0 to 9');
  PERFORM pg_temp.ok(group_feed.quest_tick_set(A, 'SQ01-2', today + 3, 'p1', 1)->>'error' = 'bad', 'not a day to come');

  -- The computer ticks; the phone sees it, and the other way round.
  PERFORM pg_temp.ok((group_feed.quest_tick_set(A, 'SQ01-2', today, 'p1', 2)->>'ok')::boolean, 'the computer ticks twice');
  r := group_feed.quest_ticks_get(P);
  PERFORM pg_temp.ok((r #>> ARRAY['ticks', 'SQ01-2', today::text, 'p1'])::int = 2, 'the phone sees the computer''s ticks');
  PERFORM group_feed.quest_tick_set(P, 'SQ01-2', today, 'p1', 3);
  PERFORM group_feed.quest_tick_set(P, 'SQ01-2', today - 1, 'p2', 1);
  r := group_feed.quest_ticks_get(A);
  PERFORM pg_temp.ok((r #>> ARRAY['ticks', 'SQ01-2', today::text, 'p1'])::int = 3 AND (r #>> ARRAY['ticks', 'SQ01-2', (today - 1)::text, 'p2'])::int = 1,
    'the computer sees the phone''s ticks');
  PERFORM pg_temp.ok((SELECT count(*) FROM group_feed.quest_ticks) = 2, 'one row a ring, changed in place');
  PERFORM pg_temp.ok(group_feed.quest_ticks_get(X)->>'error' = 'nokey', 'an unknown key reads nothing');

  -- A STOP Training tick on the computer reaches the phone's reminders.
  PERFORM group_feed.quest_remind_set(P, true, '{0,1,2,3,4,5,6}', '{08:00,13:00,20:00}', 'Europe/Athens');
  PERFORM group_feed.quest_tick_set(A, 'SQ01-2', today, 'stop', 2, true);
  PERFORM pg_temp.ok((SELECT (ticked->>today::text)::int FROM group_feed.quest_reminders WHERE key_hash = P) = 2, 'a STOP tick on the computer skips the phone''s reminder');

  -- Daniel's computer and his phone share theirs, apart from any student's.
  PERFORM group_feed.phone_key(G, GP);
  PERFORM group_feed.quest_tick_set(GP, 'SAMPLE-2', today, 'sp1', 1);
  r := group_feed.quest_ticks_get(G);
  PERFORM pg_temp.ok((r #>> ARRAY['ticks', 'SAMPLE-2', today::text, 'sp1'])::int = 1, 'Daniel''s computer sees his phone''s ticks');
  PERFORM pg_temp.ok(group_feed.quest_ticks_get(A) #> ARRAY['ticks', 'SAMPLE-2'] IS NULL, 'and no student sees them');
  PERFORM group_feed.phone_key(G, NULL);
  PERFORM group_feed.phone_key(A, NULL);
END $$;
