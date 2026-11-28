-- Daniel's summary of each student (2026-11-28, the owner's design: the Students tab on APP Daniel's Sovran Quest page).
-- Run after quest-ticks.sql. Safe to run again.
--
-- Beside the rings (quest-ticks.sql), a student's phone and computer keep here which lessons they watched to the end
-- and which homework they marked Done: a mark per item, nothing they wrote. Daniel's guide key reads, for one group,
-- each student's rings, lessons watched and homework Done (quest_summary). Never a journal, a chat or a highlight.

CREATE TABLE IF NOT EXISTS group_feed.quest_marks (
  owner  text NOT NULL,                                     -- as in quest_ticks: 'student:<id>' or 'guide:<key hash>'
  week   text NOT NULL,                                     -- the week's key, 'SQ01-2'
  kind   text NOT NULL CHECK (kind IN ('film', 'homework')),
  item   text NOT NULL,                                     -- the film's id, or the homework's number
  done   boolean NOT NULL,
  at     timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (owner, week, kind, item)
);
ALTER TABLE group_feed.quest_marks ENABLE ROW LEVEL SECURITY; -- no policies: only the function's owner role gets in

-- A lesson watched to the end, or a homework marked Done (or not Done again).
CREATE OR REPLACE FUNCTION group_feed.quest_mark_set(p_key_hash text, p_week text, p_kind text, p_item text, p_done boolean) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE o text := group_feed.quest_owner(p_key_hash);
BEGIN
  IF o IS NULL THEN RETURN jsonb_build_object('error', 'nokey'); END IF;
  IF p_week IS NULL OR p_week !~ '^[A-Za-z0-9_-]{1,20}-[0-9]{1,3}$' OR p_kind IS NULL OR p_kind NOT IN ('film', 'homework')
    OR p_item IS NULL OR p_item !~ '^[A-Za-z0-9_.:-]{1,80}$' OR p_done IS NULL THEN
    RETURN jsonb_build_object('error', 'bad');
  END IF;
  INSERT INTO group_feed.quest_marks (owner, week, kind, item, done) VALUES (o, p_week, p_kind, p_item, p_done)
    ON CONFLICT (owner, week, kind, item) DO UPDATE SET done = EXCLUDED.done, at = now();
  RETURN jsonb_build_object('ok', true);
END $$;

-- For Daniel: each student of a group, with their rings, lessons watched and homework Done, by week.
-- → { students: [{ student_id, name, ticks: { week: { day: { practice: count } } }, films: { week: [id] },
--      homework: { week: [number] }, last_tick }] }
CREATE OR REPLACE FUNCTION group_feed.quest_summary(p_key_hash text, p_group text) RETURNS jsonb
LANGUAGE plpgsql STABLE AS $$
BEGIN
  IF NOT group_feed.is_guide(p_key_hash) THEN RETURN jsonb_build_object('error', 'guideonly'); END IF;
  IF NOT EXISTS (SELECT 1 FROM group_feed.groups WHERE code = p_group) THEN RETURN jsonb_build_object('error', 'group'); END IF;
  RETURN jsonb_build_object('students', coalesce((SELECT jsonb_agg(jsonb_build_object(
      'student_id', m.student_id, 'name', m.name,
      'ticks', coalesce((SELECT jsonb_object_agg(week, days) FROM (
          SELECT week, jsonb_object_agg(day::text, prs) AS days FROM (
            SELECT t.week, t.day, jsonb_object_agg(t.practice, t.count) AS prs FROM group_feed.quest_ticks t
            WHERE t.owner = 'student:' || m.student_id AND t.week LIKE p_group || '-%' GROUP BY t.week, t.day) a
          GROUP BY week) b), '{}'::jsonb),
      'films', coalesce((SELECT jsonb_object_agg(week, items) FROM (SELECT q.week, jsonb_agg(q.item ORDER BY q.item) AS items
          FROM group_feed.quest_marks q WHERE q.owner = 'student:' || m.student_id AND q.kind = 'film' AND q.done AND q.week LIKE p_group || '-%' GROUP BY q.week) f), '{}'::jsonb),
      'homework', coalesce((SELECT jsonb_object_agg(week, items) FROM (SELECT q.week, jsonb_agg(q.item ORDER BY q.item) AS items
          FROM group_feed.quest_marks q WHERE q.owner = 'student:' || m.student_id AND q.kind = 'homework' AND q.done AND q.week LIKE p_group || '-%' GROUP BY q.week) h), '{}'::jsonb),
      'last_tick', (SELECT max(t.at) FROM group_feed.quest_ticks t WHERE t.owner = 'student:' || m.student_id AND t.count > 0))
    ORDER BY m.joined_at)
    FROM group_feed.members m WHERE m.group_code = p_group), '[]'::jsonb));
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['quest_mark_set(text,text,text,text,boolean)', 'quest_summary(text,text)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION group_feed.%s FROM PUBLIC', f);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON FUNCTION group_feed.%s FROM anon, authenticated', f);
    END IF;
  END LOOP;
END $$;
