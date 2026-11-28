-- Ticks on Every day, shared (2026-11-28, the owner's wish: "I need them to sync with their desktop app"). A tick made on
-- go Sovran shows in Sovran Central and the other way round. Run after quest-remind.sql. Safe to run again.
--
-- Whose ticks: a student's, whichever of their keys says it (their computer's library key or their phone's key, which
-- group_feed.who finds to be the same student); or Daniel's (his guide key and his phone's). Only the count of each
-- ring is kept: which week, day and practice, and how many times. Later Daniel's summary of each student reads them.
-- A STOP Training tick also tells the student's phone reminders (quest-remind.sql), so a time ticked on the computer is
-- not reminded either.

CREATE TABLE IF NOT EXISTS group_feed.quest_ticks (
  owner     text NOT NULL,                                  -- 'student:<id>' or 'guide:<key hash of Daniel's own key>'
  week      text NOT NULL,                                  -- the week's key, 'SQ01-2'
  day       date NOT NULL,
  practice  text NOT NULL,                                  -- the practice's id in that week
  count     int NOT NULL CHECK (count BETWEEN 0 AND 9),
  at        timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner, week, day, practice)
);
ALTER TABLE group_feed.quest_ticks ENABLE ROW LEVEL SECURITY; -- no policies: only the function's owner role gets in

-- The owner of a key's ticks, or NULL for a key in no group.
CREATE OR REPLACE FUNCTION group_feed.quest_owner(p_key_hash text) RETURNS text LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN x.w IS NULL THEN NULL
    WHEN (x.w->>'guide')::boolean THEN 'guide:' || coalesce((SELECT g.phone_of FROM group_feed.guides g WHERE g.key_hash = p_key_hash), p_key_hash)
    ELSE 'student:' || (x.w->>'student') END
  FROM (SELECT group_feed.who(p_key_hash) AS w) x $$;

-- Every key of an owner (their computer's and their phone's), for the reminders.
CREATE OR REPLACE FUNCTION group_feed.quest_owner_keys(p_owner text) RETURNS SETOF text LANGUAGE sql STABLE AS $$
  SELECT s.key_hash FROM library.students s WHERE p_owner = 'student:' || s.id
  UNION SELECT pk.key_hash FROM group_feed.phone_keys pk WHERE p_owner = 'student:' || pk.student_id
  UNION SELECT g.key_hash FROM group_feed.guides g WHERE p_owner = 'guide:' || coalesce(g.phone_of, g.key_hash) $$;

-- One ring: how many times a practice was done on a day. p_stop: it is the week's STOP Training.
CREATE OR REPLACE FUNCTION group_feed.quest_tick_set(p_key_hash text, p_week text, p_day date, p_practice text, p_count int, p_stop boolean DEFAULT false) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE o text := group_feed.quest_owner(p_key_hash);
BEGIN
  IF o IS NULL THEN RETURN jsonb_build_object('error', 'nokey'); END IF;
  IF p_week IS NULL OR p_week !~ '^[A-Za-z0-9_-]{1,20}-[0-9]{1,3}$' OR p_practice IS NULL OR p_practice !~ '^[A-Za-z0-9_.:-]{1,80}$'
    OR p_count IS NULL OR p_count < 0 OR p_count > 9 OR p_day IS NULL OR p_day < current_date - 60 OR p_day > current_date + 1 THEN
    RETURN jsonb_build_object('error', 'bad');
  END IF;
  INSERT INTO group_feed.quest_ticks (owner, week, day, practice, count) VALUES (o, p_week, p_day, p_practice, p_count)
    ON CONFLICT (owner, week, day, practice) DO UPDATE SET count = EXCLUDED.count, at = now();
  IF coalesce(p_stop, false) AND p_day >= current_date - 2 THEN
    UPDATE group_feed.quest_reminders r SET ticked = (SELECT coalesce(jsonb_object_agg(k, v), '{}') FROM jsonb_each(r.ticked) e(k, v) WHERE k::date >= current_date - 7)
      || jsonb_build_object(p_day::text, least(p_count, 5)) WHERE r.key_hash IN (SELECT group_feed.quest_owner_keys(o));
  END IF;
  RETURN jsonb_build_object('ok', true);
END $$;

-- All of an owner's rings of the last 120 days: { ticks: { week: { day: { practice: count } } } }.
CREATE OR REPLACE FUNCTION group_feed.quest_ticks_get(p_key_hash text) RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN group_feed.quest_owner(p_key_hash) IS NULL THEN jsonb_build_object('error', 'nokey')
    ELSE jsonb_build_object('ticks', coalesce((
      SELECT jsonb_object_agg(week, days) FROM (
        SELECT week, jsonb_object_agg(day::text, prs) AS days FROM (
          SELECT week, day, jsonb_object_agg(practice, count) AS prs FROM group_feed.quest_ticks
          WHERE owner = group_feed.quest_owner(p_key_hash) AND day >= current_date - 120 GROUP BY week, day) a
        GROUP BY week) b), '{}'::jsonb)) END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['quest_owner(text)', 'quest_owner_keys(text)', 'quest_tick_set(text,text,date,text,int,boolean)', 'quest_ticks_get(text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION group_feed.%s FROM PUBLIC', f);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON FUNCTION group_feed.%s FROM anon, authenticated', f);
    END IF;
  END LOOP;
END $$;
