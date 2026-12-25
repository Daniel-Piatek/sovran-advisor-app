-- Your Offering Unfolds, the Destiny Quest (2026-12-25, the owner's wish): the cloud side of offering.js.
-- Run after group-feed.sql. Safe to run again: it adds what is missing and never touches a row.
--
-- What is kept here: the words of the page and its steps (put in by hand, never from a public repository), how far each
-- student is open, and what a student's own computer sends Daniel: each saved choice (unless he switched that off for
-- them), the chart reading their own AI wrote, and the messages the two write to each other about a step.
-- Never here: a student's notes, talks with Sovran Advisor, journal, or what they set aside. No function takes them.
--
-- Nothing is open until a row in offering.access says so, so running this file changes nothing for any student.

CREATE SCHEMA IF NOT EXISTS offering;

CREATE TABLE IF NOT EXISTS offering.page (                    -- one row: mission, note, stages, shared guide, sheet…
  id   boolean PRIMARY KEY DEFAULT true CHECK (id),
  body jsonb NOT NULL
);
CREATE TABLE IF NOT EXISTS offering.steps (
  n       integer PRIMARY KEY CHECK (n BETWEEN 1 AND 99),
  name    text NOT NULL,
  touches integer[] NOT NULL DEFAULT '{}',                    -- the later steps that may need another look when this one changes
  body    jsonb NOT NULL DEFAULT '{}'::jsonb                  -- ask, teach, guide… ({} until the step's words are ready)
);
-- How many stages are open, for a whole group ('group:SQ01') or one student ('student:<id>'); the higher one counts.
CREATE TABLE IF NOT EXISTS offering.access (
  owner     text PRIMARY KEY CHECK (owner ~ '^(group|student):.+'),
  open      integer NOT NULL CHECK (open BETWEEN 0 AND 9),
  opened_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS offering.students (                -- only those Daniel changed something for
  student_id text PRIMARY KEY,
  send       boolean NOT NULL DEFAULT true                    -- false: only that a step is decided comes, never the words
);
CREATE TABLE IF NOT EXISTS offering.choices (
  student_id text NOT NULL,
  step       integer NOT NULL,
  text       text CHECK (length(text) <= 4000),               -- NULL: left out, or the student's choices are not sent
  before     text,                                            -- the words this choice replaced
  left_out   boolean NOT NULL DEFAULT false,
  saved_at   timestamptz NOT NULL,                            -- when the student saved it
  PRIMARY KEY (student_id, step)
);
CREATE TABLE IF NOT EXISTS offering.readings (
  student_id text NOT NULL,
  step       integer NOT NULL,
  body       jsonb NOT NULL,
  ai         text NOT NULL DEFAULT '',                        -- claude or chatgpt
  made_at    timestamptz NOT NULL DEFAULT now(),
  mark       text CHECK (mark IN ('good', 'work')),           -- Daniel's: Reads well, Needs work
  why        text NOT NULL DEFAULT '',
  marked_at  timestamptz,
  PRIMARY KEY (student_id, step)
);
CREATE TABLE IF NOT EXISTS offering.messages (
  id           bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  student_id   text NOT NULL,
  step         integer NOT NULL,
  from_daniel  boolean NOT NULL,
  body         text NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
  wants_answer boolean NOT NULL DEFAULT false,
  at           timestamptz NOT NULL DEFAULT now(),
  read_at      timestamptz                                    -- when the other one opened it
);
CREATE INDEX IF NOT EXISTS offering_messages_student ON offering.messages (student_id, step, id);

ALTER TABLE offering.page ENABLE ROW LEVEL SECURITY;          -- no policies: only the function's owner role gets in
ALTER TABLE offering.steps ENABLE ROW LEVEL SECURITY;
ALTER TABLE offering.access ENABLE ROW LEVEL SECURITY;
ALTER TABLE offering.students ENABLE ROW LEVEL SECURITY;
ALTER TABLE offering.choices ENABLE ROW LEVEL SECURITY;
ALTER TABLE offering.readings ENABLE ROW LEVEL SECURITY;
ALTER TABLE offering.messages ENABLE ROW LEVEL SECURITY;

-- ---- Who and how far ----
-- The student behind a library key, if they are in a group. A phone's key is for the Group Circle only and gets nothing.
CREATE OR REPLACE FUNCTION offering.student_of(p_key_hash text) RETURNS text
LANGUAGE sql STABLE AS $$
  SELECT s.id FROM library.students s JOIN group_feed.members m ON m.student_id = s.id WHERE s.key_hash = p_key_hash AND s.active
$$;
CREATE OR REPLACE FUNCTION offering.open_for(p_student text) RETURNS integer
LANGUAGE sql STABLE AS $$
  SELECT coalesce(max(a.open), 0) FROM offering.access a
  WHERE a.owner = 'student:' || p_student
     OR a.owner = 'group:' || (SELECT group_code FROM group_feed.members WHERE student_id = p_student)
$$;
CREATE OR REPLACE FUNCTION offering.sends(p_student text) RETURNS boolean
LANGUAGE sql STABLE AS $$ SELECT coalesce((SELECT send FROM offering.students WHERE student_id = p_student), true) $$;
-- The last step of the stages that are open.
CREATE OR REPLACE FUNCTION offering.last_step(p_open integer) RETURNS integer
LANGUAGE sql STABLE AS $$
  SELECT coalesce(sum((s.stage->>'count')::int), 0)::int
  FROM offering.page p, jsonb_array_elements(p.body->'stages') WITH ORDINALITY AS s(stage, i) WHERE s.i <= p_open
$$;
CREATE OR REPLACE FUNCTION offering.step_open(p_student text, p_step integer) RETURNS boolean
LANGUAGE sql STABLE AS $$ SELECT coalesce(p_step BETWEEN 1 AND offering.last_step(offering.open_for(p_student)), false) $$;

-- ---- The student's side ----
-- The page as this student has it: every step's name, the words only of the stages that are open.
-- → { open, send, page, steps, messages, missing: [steps whose words went nowhere while the sending was off] }
CREATE OR REPLACE FUNCTION offering.for_student(p_key_hash text) RETURNS jsonb
LANGUAGE plpgsql STABLE AS $$
DECLARE s text := offering.student_of(p_key_hash); o integer; upto integer; p jsonb; on_ boolean;
BEGIN
  IF s IS NULL THEN RETURN jsonb_build_object('error', 'nokey'); END IF;
  o := offering.open_for(s);
  SELECT body INTO p FROM offering.page;
  IF o = 0 OR p IS NULL THEN RETURN jsonb_build_object('open', 0, 'steps', '[]'::jsonb, 'messages', '[]'::jsonb); END IF;
  upto := offering.last_step(o);
  on_ := offering.sends(s);
  RETURN jsonb_build_object('open', o, 'send', on_,
    'page', p || jsonb_build_object('stages', (SELECT jsonb_agg(CASE WHEN i <= o THEN stage
        ELSE jsonb_strip_nulls(jsonb_build_object('title', stage->'title', 'count', stage->'count', 'target', stage->'target')) END ORDER BY i)
      FROM jsonb_array_elements(p->'stages') WITH ORDINALITY AS x(stage, i))),
    'steps', coalesce((SELECT jsonb_agg((CASE WHEN n <= upto THEN body ELSE '{}'::jsonb END)
        || jsonb_build_object('n', n, 'name', name, 'touches', to_jsonb(touches)) ORDER BY n) FROM offering.steps), '[]'::jsonb),
    'messages', coalesce((SELECT jsonb_agg(jsonb_build_object('id', id, 'step', step, 'from_daniel', from_daniel, 'body', body,
        'wants_answer', wants_answer, 'at', at, 'read_at', read_at) ORDER BY id) FROM offering.messages WHERE student_id = s), '[]'::jsonb),
    'missing', CASE WHEN on_ THEN coalesce((SELECT jsonb_agg(step ORDER BY step) FROM offering.choices
        WHERE student_id = s AND text IS NULL AND NOT left_out), '[]'::jsonb) ELSE '[]'::jsonb END);
END $$;

-- A saved choice. One that is older than what is here changes nothing. With the sending off, the words are never kept,
-- whatever the app sent.
CREATE OR REPLACE FUNCTION offering.save(p_key_hash text, p_step integer, p_text text, p_left_out boolean, p_at timestamptz) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE s text := offering.student_of(p_key_hash); words text := nullif(btrim(p_text), ''); time_ timestamptz := least(coalesce(p_at, now()), now());
BEGIN
  IF s IS NULL THEN RETURN jsonb_build_object('error', 'nokey'); END IF;
  IF NOT offering.step_open(s, p_step) OR length(words) > 4000 THEN RETURN jsonb_build_object('error', 'bad'); END IF;
  IF p_left_out IS TRUE OR NOT offering.sends(s) THEN words := NULL; END IF;
  INSERT INTO offering.choices AS c (student_id, step, text, left_out, saved_at) VALUES (s, p_step, words, p_left_out IS TRUE, time_)
    ON CONFLICT (student_id, step) DO UPDATE SET text = EXCLUDED.text, left_out = EXCLUDED.left_out, saved_at = EXCLUDED.saved_at,
      before = CASE WHEN NOT offering.sends(s) THEN NULL WHEN c.text IS NOT NULL AND c.text IS DISTINCT FROM EXCLUDED.text THEN c.text ELSE c.before END
    WHERE EXCLUDED.saved_at >= c.saved_at;
  RETURN jsonb_build_object('ok', true);
END $$;

-- The chart reading the student's own AI wrote for one step. A new one starts without Daniel's mark.
CREATE OR REPLACE FUNCTION offering.reading(p_key_hash text, p_step integer, p_reading jsonb, p_ai text) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE s text := offering.student_of(p_key_hash);
BEGIN
  IF s IS NULL THEN RETURN jsonb_build_object('error', 'nokey'); END IF;
  IF NOT offering.step_open(s, p_step) OR p_reading IS NULL OR jsonb_typeof(p_reading) <> 'object' OR length(p_reading::text) > 20000 THEN
    RETURN jsonb_build_object('error', 'bad');
  END IF;
  INSERT INTO offering.readings (student_id, step, body, ai) VALUES (s, p_step, p_reading, left(coalesce(p_ai, ''), 20))
    ON CONFLICT (student_id, step) DO UPDATE SET body = EXCLUDED.body, ai = EXCLUDED.ai, made_at = now(), mark = NULL, why = '', marked_at = NULL
    WHERE offering.readings.body IS DISTINCT FROM EXCLUDED.body; -- the same one sent twice keeps its mark
  RETURN jsonb_build_object('ok', true);
END $$;

CREATE OR REPLACE FUNCTION offering.message(m offering.messages) RETURNS jsonb
LANGUAGE sql IMMUTABLE AS $$
  SELECT jsonb_build_object('id', m.id, 'step', m.step, 'from_daniel', m.from_daniel, 'body', m.body, 'wants_answer', m.wants_answer, 'at', m.at, 'read_at', m.read_at)
$$;
-- The student writes to Daniel about a step.
CREATE OR REPLACE FUNCTION offering.write(p_key_hash text, p_step integer, p_body text) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE s text := offering.student_of(p_key_hash); m offering.messages;
BEGIN
  IF s IS NULL THEN RETURN jsonb_build_object('error', 'nokey'); END IF;
  IF NOT offering.step_open(s, p_step) OR p_body IS NULL OR length(btrim(p_body)) NOT BETWEEN 1 AND 4000 THEN RETURN jsonb_build_object('error', 'bad'); END IF;
  IF (SELECT count(*) FROM offering.messages WHERE student_id = s AND NOT from_daniel AND at > now() - interval '1 day') >= 60 THEN
    RETURN jsonb_build_object('error', 'toomany');
  END IF;
  INSERT INTO offering.messages (student_id, step, from_daniel, body) VALUES (s, p_step, false, btrim(p_body)) RETURNING * INTO m;
  RETURN jsonb_build_object('message', offering.message(m));
END $$;
-- They opened what Daniel wrote on a step.
CREATE OR REPLACE FUNCTION offering.seen(p_key_hash text, p_step integer) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE s text := offering.student_of(p_key_hash);
BEGIN
  IF s IS NULL THEN RETURN jsonb_build_object('error', 'nokey'); END IF;
  UPDATE offering.messages SET read_at = now() WHERE student_id = s AND step = p_step AND from_daniel AND read_at IS NULL;
  RETURN jsonb_build_object('ok', true);
END $$;

-- ---- Daniel's side (his guide key only) ----
-- Every student of a group: which steps are settled, when they last saved, and which steps hold a message he hasn't read.
-- → { stages: [{ title, count, target }], steps: [{ n, name, no_charts }], students: [{ student_id, name, open, send, done: [n], left_out: [n], last_saved, wrote: [n] }] }
CREATE OR REPLACE FUNCTION offering.desk(p_key_hash text, p_group text) RETURNS jsonb
LANGUAGE plpgsql STABLE AS $$
BEGIN
  IF NOT group_feed.is_guide(p_key_hash) THEN RETURN jsonb_build_object('error', 'guideonly'); END IF;
  IF NOT EXISTS (SELECT 1 FROM group_feed.groups WHERE code = p_group) THEN RETURN jsonb_build_object('error', 'group'); END IF;
  RETURN jsonb_build_object(
    'stages', coalesce((SELECT jsonb_agg(jsonb_build_object('title', x.stage->'title', 'count', x.stage->'count', 'target', x.stage->'target') ORDER BY x.i)
      FROM offering.page p, jsonb_array_elements(p.body->'stages') WITH ORDINALITY AS x(stage, i)), '[]'::jsonb),
    'steps', coalesce((SELECT jsonb_agg(jsonb_build_object('n', n, 'name', name, 'no_charts', body ? 'no_charts') ORDER BY n) FROM offering.steps), '[]'::jsonb),
    'students', coalesce((SELECT jsonb_agg(jsonb_build_object('student_id', m.student_id, 'name', m.name,
        'open', offering.open_for(m.student_id), 'send', offering.sends(m.student_id),
        'done', coalesce((SELECT jsonb_agg(c.step ORDER BY c.step) FROM offering.choices c WHERE c.student_id = m.student_id AND NOT c.left_out), '[]'::jsonb),
        'left_out', coalesce((SELECT jsonb_agg(c.step ORDER BY c.step) FROM offering.choices c WHERE c.student_id = m.student_id AND c.left_out), '[]'::jsonb),
        'last_saved', (SELECT max(c.saved_at) FROM offering.choices c WHERE c.student_id = m.student_id),
        'wrote', coalesce((SELECT jsonb_agg(DISTINCT g.step) FROM offering.messages g WHERE g.student_id = m.student_id AND NOT g.from_daniel AND g.read_at IS NULL), '[]'::jsonb))
      ORDER BY m.joined_at) FROM group_feed.members m WHERE m.group_code = p_group), '[]'::jsonb));
END $$;

-- One student: their choices, chart readings and messages, by step.
CREATE OR REPLACE FUNCTION offering.student(p_key_hash text, p_student text) RETURNS jsonb
LANGUAGE plpgsql STABLE AS $$
BEGIN
  IF NOT group_feed.is_guide(p_key_hash) THEN RETURN jsonb_build_object('error', 'guideonly'); END IF;
  IF NOT EXISTS (SELECT 1 FROM group_feed.members WHERE student_id = p_student) THEN RETURN jsonb_build_object('error', 'nostudent'); END IF;
  RETURN jsonb_build_object('student_id', p_student, 'open', offering.open_for(p_student), 'send', offering.sends(p_student),
    'choices', coalesce((SELECT jsonb_agg(jsonb_build_object('step', step, 'text', text, 'before', before, 'left_out', left_out, 'saved_at', saved_at) ORDER BY step)
      FROM offering.choices WHERE student_id = p_student), '[]'::jsonb),
    'readings', coalesce((SELECT jsonb_agg(jsonb_build_object('step', step, 'reading', body, 'ai', ai, 'made_at', made_at, 'mark', mark, 'why', why) ORDER BY step)
      FROM offering.readings WHERE student_id = p_student), '[]'::jsonb),
    'messages', coalesce((SELECT jsonb_agg(offering.message(m) ORDER BY m.id) FROM offering.messages m WHERE student_id = p_student), '[]'::jsonb));
END $$;

-- Daniel's mark on a chart reading: 'good', 'work' (with why), or NULL to take it off.
CREATE OR REPLACE FUNCTION offering.mark(p_key_hash text, p_student text, p_step integer, p_mark text, p_why text) RETURNS jsonb
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT group_feed.is_guide(p_key_hash) THEN RETURN jsonb_build_object('error', 'guideonly'); END IF;
  IF p_mark IS NOT NULL AND p_mark NOT IN ('good', 'work') THEN RETURN jsonb_build_object('error', 'bad'); END IF;
  UPDATE offering.readings SET mark = p_mark, why = CASE WHEN p_mark = 'work' THEN left(btrim(coalesce(p_why, '')), 2000) ELSE '' END,
    marked_at = CASE WHEN p_mark IS NOT NULL THEN now() END WHERE student_id = p_student AND step = p_step;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'bad'); END IF;
  RETURN jsonb_build_object('ok', true);
END $$;

-- Daniel writes to a student about a step. Writing counts as having read what they wrote there.
CREATE OR REPLACE FUNCTION offering.tell(p_key_hash text, p_student text, p_step integer, p_body text, p_wants_answer boolean) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE m offering.messages;
BEGIN
  IF NOT group_feed.is_guide(p_key_hash) THEN RETURN jsonb_build_object('error', 'guideonly'); END IF;
  IF NOT EXISTS (SELECT 1 FROM group_feed.members WHERE student_id = p_student) THEN RETURN jsonb_build_object('error', 'nostudent'); END IF;
  -- only on a step this student can open: anywhere else they would never see it
  IF NOT offering.step_open(p_student, p_step) OR p_body IS NULL OR length(btrim(p_body)) NOT BETWEEN 1 AND 4000 THEN RETURN jsonb_build_object('error', 'bad'); END IF;
  UPDATE offering.messages SET read_at = now() WHERE student_id = p_student AND step = p_step AND NOT from_daniel AND read_at IS NULL;
  INSERT INTO offering.messages (student_id, step, from_daniel, body, wants_answer) VALUES (p_student, p_step, true, btrim(p_body), p_wants_answer IS TRUE) RETURNING * INTO m;
  RETURN jsonb_build_object('message', offering.message(m));
END $$;
CREATE OR REPLACE FUNCTION offering.guide_seen(p_key_hash text, p_student text, p_step integer) RETURNS jsonb
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT group_feed.is_guide(p_key_hash) THEN RETURN jsonb_build_object('error', 'guideonly'); END IF;
  UPDATE offering.messages SET read_at = now() WHERE student_id = p_student AND step = p_step AND NOT from_daniel AND read_at IS NULL;
  RETURN jsonb_build_object('ok', true);
END $$;

-- "Sends you their choices", for one student. Off: the words already here are deleted, and only which steps are settled
-- stays. On again: their app sends the words once more (offer_page's `missing`).
CREATE OR REPLACE FUNCTION offering.switch(p_key_hash text, p_student text, p_on boolean) RETURNS jsonb
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT group_feed.is_guide(p_key_hash) THEN RETURN jsonb_build_object('error', 'guideonly'); END IF;
  IF p_on IS NULL THEN RETURN jsonb_build_object('error', 'bad'); END IF;
  IF NOT EXISTS (SELECT 1 FROM group_feed.members WHERE student_id = p_student) THEN RETURN jsonb_build_object('error', 'nostudent'); END IF;
  INSERT INTO offering.students (student_id, send) VALUES (p_student, p_on) ON CONFLICT (student_id) DO UPDATE SET send = EXCLUDED.send;
  IF NOT p_on THEN UPDATE offering.choices SET text = NULL, before = NULL WHERE student_id = p_student; END IF;
  RETURN jsonb_build_object('send', p_on);
END $$;

DO $$
DECLARE f regprocedure;
BEGIN
  FOR f IN SELECT p.oid::regprocedure FROM pg_proc p WHERE p.pronamespace = 'offering'::regnamespace LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', f);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon, authenticated', f); END IF;
  END LOOP;
  REVOKE ALL ON SCHEMA offering FROM PUBLIC;
END $$;
