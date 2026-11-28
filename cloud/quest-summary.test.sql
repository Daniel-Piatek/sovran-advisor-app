-- Checks for cloud/quest-summary.sql. Run on a THROWAWAY Postgres only, never the Sovran cloud, after the other checks
-- (group-feed, tell-daniel, group-alerts, group-push, quest-remind, quest-ticks: it uses their stand-in students):
--   psql -v ON_ERROR_STOP=1 -d gf_test -f cloud/quest-summary.test.sql
\set ON_ERROR_STOP 1
\ir quest-summary.sql
\ir quest-summary.sql

CREATE OR REPLACE FUNCTION pg_temp.ok(cond boolean, what text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', what; END IF; RAISE NOTICE 'ok: %', what; END $$;

DO $$
DECLARE A text := repeat('a', 64); B text := repeat('b', 64); P text := repeat('7', 64); X text := repeat('9', 64); G text := repeat('f', 64);
        today date := current_date; r jsonb; a_row jsonb; b_row jsonb;
BEGIN
  DELETE FROM group_feed.quest_ticks; DELETE FROM group_feed.quest_marks;
  PERFORM group_feed.phone_key(A, P);

  PERFORM pg_temp.ok(group_feed.quest_mark_set(X, 'SQ01-2', 'film', 'f1', true)->>'error' = 'nokey', 'an unknown key keeps no marks');
  PERFORM pg_temp.ok(group_feed.quest_mark_set(A, 'SQ01-2', 'journal', 'f1', true)->>'error' = 'bad', 'only lessons and homework');
  PERFORM pg_temp.ok(group_feed.quest_mark_set(A, 'SQ01-2', 'film', 'f 1', true)->>'error' = 'bad', 'an item id is checked');

  -- Ana watches a lesson on her phone and marks homework on her computer; ticks on both.
  PERFORM pg_temp.ok((group_feed.quest_mark_set(P, 'SQ01-2', 'film', 'f1', true)->>'ok')::boolean, 'a lesson watched, from the phone');
  PERFORM group_feed.quest_mark_set(A, 'SQ01-2', 'homework', '1', true);
  PERFORM group_feed.quest_mark_set(A, 'SQ01-2', 'homework', '2', true);
  PERFORM group_feed.quest_mark_set(A, 'SQ01-2', 'homework', '2', false); -- not Done after all
  PERFORM group_feed.quest_tick_set(A, 'SQ01-2', today, 'p1', 2);
  PERFORM group_feed.quest_tick_set(P, 'SQ01-1', today - 7, 'p1', 3);
  PERFORM group_feed.quest_tick_set(B, 'OTHER-1', today, 'p1', 1); -- another group's week is never in SQ01's summary

  PERFORM pg_temp.ok(group_feed.quest_summary(A, 'SQ01')->>'error' = 'guideonly', 'only Daniel reads the summary');
  PERFORM pg_temp.ok(group_feed.quest_summary(G, 'NOPE')->>'error' = 'group', 'a group that exists');
  r := group_feed.quest_summary(G, 'SQ01');
  SELECT s INTO a_row FROM jsonb_array_elements(r->'students') s WHERE s->>'student_id' = 'client-aaaaaaaaaaaa';
  SELECT s INTO b_row FROM jsonb_array_elements(r->'students') s WHERE s->>'student_id' = 'client-bbbbbbbbbbbb';
  PERFORM pg_temp.ok((a_row #>> ARRAY['ticks', 'SQ01-2', today::text, 'p1'])::int = 2 AND (a_row #>> ARRAY['ticks', 'SQ01-1', (today - 7)::text, 'p1'])::int = 3,
    'Daniel sees each week''s rings, from phone and computer');
  PERFORM pg_temp.ok(a_row #> ARRAY['films', 'SQ01-2'] = '["f1"]'::jsonb, 'and the lessons watched');
  PERFORM pg_temp.ok(a_row #> ARRAY['homework', 'SQ01-2'] = '["1"]'::jsonb, 'and the homework Done (not what was undone)');
  PERFORM pg_temp.ok(a_row->>'last_tick' IS NOT NULL, 'and when the last tick was');
  PERFORM pg_temp.ok(b_row->'ticks' = '{}'::jsonb AND b_row->>'last_tick' IS NULL OR b_row #> ARRAY['ticks', 'OTHER-1'] IS NULL, 'another group''s weeks stay out');
  PERFORM pg_temp.ok(jsonb_array_length(r->'students') = (SELECT count(*) FROM group_feed.members WHERE group_code = 'SQ01'), 'every student of the group, even with nothing yet');
  PERFORM pg_temp.ok(NOT (r::text ~* 'journal|chat|quote'), 'nothing they wrote');
  PERFORM group_feed.phone_key(A, NULL);
END $$;
