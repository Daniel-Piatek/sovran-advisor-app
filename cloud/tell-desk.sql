-- Student reports desk (2026-12-14, the owner's wish: "make it as simple as possible for them to send that, and make it
-- as simple as possible for me to deal with it... an automated system of receiving and processing... keeping track and
-- logging these things so that, over time, we can start seeing... repeated patterns"). Run after tell-daniel.sql and
-- group-alerts.sql. Safe to run again.
--
-- What it adds to Tell Daniel:
--   * Problems: each report is filed under a known problem (or starts one), so five students with the same trouble are
--     one problem, not five complaints. A problem has a cause from one fixed list, a state, what Claude found, what
--     Daniel needs to do, and a fix (a GitHub pull request) when there is one.
--   * Needs: what a report waits for from Daniel, if anything: a reply to send (Claude's draft), or a teaching question
--     only he can answer. A fix waits for him on its problem (fix_waiting). Everything else Claude carries on with.
--   * History: every step on a report or a problem, and every switch of a helper, is one line in tell_daniel.events,
--     with who did it (Claude, Daniel, the student, the app) and when.
--   * Helpers: the things that run by themselves (the hourly check, the "Got it" message, urgent alerts, the Sunday
--     summary), each with an on/off switch that Daniel flips in APP Daniel, and when it last ran. The hourly check reads
--     its switch first, and says when it ran, so APP Daniel can warn when it is off or has stopped running.
--   * "Got it": the moment a report lands, an automatic message on it tells the student it arrived and is being looked
--     into (Daniel chose this, 14 Dec 2026). It is marked automatic and never counts as Daniel's reply.
--   * Urgent: Claude can mark a report urgent (the app won't work, a student seems distressed, something private shows
--     where it shouldn't, or the same problem from three students: Daniel's list, 14 Dec 2026). Daniel gets an alert.
--   * Sunday summary: Claude writes one every Sunday morning; the newest is on the desk.
-- Students never see problems, causes, drafts, urgency, the history or the summary: tell_daniel.mine is unchanged.
-- Only the group-feed web function (with the guide key) and Daniel's own Claude (the Supabase connector) use these.

CREATE TABLE IF NOT EXISTS tell_daniel.problems (
  id         bigserial PRIMARY KEY,
  title      text NOT NULL CHECK (length(btrim(title)) BETWEEN 1 AND 120),
  cause      text NOT NULL CHECK (cause IN ('broke', 'wrong_place', 'library', 'answered_badly', 'unclear', 'app_confusing', 'teaching', 'not_a_problem')),
  state      text NOT NULL DEFAULT 'looking'
             CHECK (state IN ('looking', 'needs_daniel', 'fix_waiting', 'fix_approved', 'fixed_watching', 'closed')),
  finding    text CHECK (finding IS NULL OR length(finding) <= 4000),      -- what Claude found
  next_step  text CHECK (next_step IS NULL OR length(next_step) <= 600),   -- what Daniel needs to do, in plain words
  pr         text CHECK (pr IS NULL OR (pr ~ '^https://github\.com/[^ ]+$' AND length(pr) <= 300)),
  first_seen timestamptz NOT NULL DEFAULT now(),
  fixed_at   timestamptz,
  closed_at  timestamptz,
  updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE tell_daniel.problems ENABLE ROW LEVEL SECURITY;

ALTER TABLE tell_daniel.reports ADD COLUMN IF NOT EXISTS problem_id bigint REFERENCES tell_daniel.problems (id) ON DELETE SET NULL;
ALTER TABLE tell_daniel.reports ADD COLUMN IF NOT EXISTS cause text
  CHECK (cause IS NULL OR cause IN ('broke', 'wrong_place', 'library', 'answered_badly', 'unclear', 'app_confusing', 'teaching', 'not_a_problem'));
ALTER TABLE tell_daniel.reports ADD COLUMN IF NOT EXISTS needs text CHECK (needs IS NULL OR needs IN ('reply', 'teaching'));
ALTER TABLE tell_daniel.reports ADD COLUMN IF NOT EXISTS draft text CHECK (draft IS NULL OR length(draft) <= 4000);
ALTER TABLE tell_daniel.reports ADD COLUMN IF NOT EXISTS later_at timestamptz;    -- Daniel kept it for Sunday
CREATE INDEX IF NOT EXISTS reports_problem ON tell_daniel.reports (problem_id);

CREATE TABLE IF NOT EXISTS tell_daniel.events (
  id         bigserial PRIMARY KEY,
  at         timestamptz NOT NULL DEFAULT now(),
  problem_id bigint REFERENCES tell_daniel.problems (id) ON DELETE CASCADE,
  report_id  bigint REFERENCES tell_daniel.reports (id) ON DELETE CASCADE,
  helper     text,                                           -- a helper's switch was flipped
  who        text NOT NULL CHECK (who IN ('claude', 'daniel', 'student', 'app')),
  what       text NOT NULL CHECK (length(btrim(what)) BETWEEN 1 AND 500)
);
CREATE INDEX IF NOT EXISTS events_problem ON tell_daniel.events (problem_id, id);
CREATE INDEX IF NOT EXISTS events_report ON tell_daniel.events (report_id, id);
CREATE INDEX IF NOT EXISTS events_helper ON tell_daniel.events (helper, id) WHERE helper IS NOT NULL;
ALTER TABLE tell_daniel.events ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS tell_daniel.helpers (
  name        text PRIMARY KEY CHECK (name IN ('check', 'got_it', 'urgent', 'summary')),
  title       text NOT NULL,
  what        text NOT NULL,
  on_off      boolean NOT NULL DEFAULT true,
  every_hours int,                                           -- how often it should run (NULL: when something happens)
  last_ran    timestamptz,
  last_result text CHECK (last_result IS NULL OR length(last_result) <= 300)
);
ALTER TABLE tell_daniel.helpers ENABLE ROW LEVEL SECURITY;
INSERT INTO tell_daniel.helpers (name, title, what, every_hours) VALUES
  ('check', 'Hourly check', 'Claude looks into each new report, every hour, day and night, and answers Ask Claude.', 1),
  ('got_it', '“Got it” message', 'Tells the student at once that their report arrived and is being looked into.', NULL),
  ('urgent', 'Urgent alerts', 'Tells you at once when something can’t wait.', NULL),
  ('summary', 'Sunday summary', 'Every Sunday morning: what came in, what got fixed, what keeps coming back.', 168)
  ON CONFLICT (name) DO NOTHING;
-- The hourly check's story so far, so the desk shows it from the first day (only written once).
INSERT INTO tell_daniel.events (at, helper, who, what)
  SELECT x.at, 'check', 'daniel', x.what FROM (VALUES
    (timestamptz '2026-11-22 17:22:00+00', 'Hourly check set up, 8 AM to 10 PM. Claude did it when you asked for diagnoses.'),
    (timestamptz '2026-11-30 22:32:00+00', 'Hourly check switched off. You wrote “stop the hourly check”.'),
    (timestamptz '2026-12-14 11:21:00+00', 'Hourly check switched back on, every hour, day and night. You chose it.')) x(at, what)
  WHERE NOT EXISTS (SELECT 1 FROM tell_daniel.events WHERE helper = 'check');

CREATE TABLE IF NOT EXISTS tell_daniel.summaries (
  id      bigserial PRIMARY KEY,
  week_of date NOT NULL,
  body    text NOT NULL CHECK (length(btrim(body)) BETWEEN 1 AND 8000),
  at      timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE tell_daniel.summaries ENABLE ROW LEVEL SECURITY;

-- Words for the desk and for the history lines.
CREATE OR REPLACE FUNCTION tell_daniel.cause_words(p text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p WHEN 'broke' THEN 'Something broke' WHEN 'wrong_place' THEN 'The AI looked in the wrong place'
    WHEN 'library' THEN 'The Library was missing something, or wrong' WHEN 'answered_badly' THEN 'The AI had what it needed but answered badly'
    WHEN 'unclear' THEN 'The answer was fine but unclear' WHEN 'app_confusing' THEN 'The app was hard to understand'
    WHEN 'teaching' THEN 'A teaching question for you' WHEN 'not_a_problem' THEN 'Not a problem' END $$;
CREATE OR REPLACE FUNCTION tell_daniel.state_words(p text) RETURNS text LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE p WHEN 'looking' THEN 'Looking into it' WHEN 'needs_daniel' THEN 'Waiting for you' WHEN 'fix_waiting' THEN 'Fix waiting for you'
    WHEN 'fix_approved' THEN 'Fix approved, going live' WHEN 'fixed_watching' THEN 'Fixed, watching' WHEN 'closed' THEN 'Closed' END $$;
CREATE OR REPLACE FUNCTION tell_daniel.log(p_who text, p_what text, p_problem bigint DEFAULT NULL, p_report bigint DEFAULT NULL, p_helper text DEFAULT NULL)
RETURNS void LANGUAGE sql AS $$
  INSERT INTO tell_daniel.events (who, what, problem_id, report_id, helper) VALUES (p_who, left(btrim(p_what), 500), p_problem, p_report, p_helper) $$;

-- "Got it": the moment a report lands (when the switch is on).
CREATE OR REPLACE FUNCTION tell_daniel.got_it() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  PERFORM tell_daniel.log('student', 'Report sent from ' || NEW.place || '.', NULL, NEW.id);
  IF coalesce((SELECT on_off FROM tell_daniel.helpers WHERE name = 'got_it'), false) THEN
    INSERT INTO tell_daniel.messages (report_id, from_daniel, auto, body, read_at) VALUES (NEW.id, true, true,
      'Got it, thank you. Claude, who helps Daniel, is looking into it now, and Daniel sees what it finds. You’ll hear back here.', now());
    PERFORM tell_daniel.log('app', '“Got it” sent to the student.', NULL, NEW.id);
    UPDATE tell_daniel.helpers SET last_ran = now(), last_result = 'Sent' WHERE name = 'got_it';
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN RETURN NEW;                     -- a report is never lost because "Got it" failed
END $$;
DROP TRIGGER IF EXISTS got_it ON tell_daniel.reports;
CREATE TRIGGER got_it AFTER INSERT ON tell_daniel.reports FOR EACH ROW EXECUTE FUNCTION tell_daniel.got_it();

-- One report as the desk shows it.
CREATE OR REPLACE FUNCTION tell_daniel.report_json(p_id bigint) RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT jsonb_build_object('id', r.id, 'student', coalesce(m.name, st.label, 'A student'), 'group', m.group_code,
    'kind', r.kind, 'why', r.why, 'place', r.place, 'context', r.context, 'app_version', r.app_version,
    'status', r.status, 'note', r.note, 'created_at', r.created_at,
    'problem_id', r.problem_id, 'cause', r.cause, 'cause_words', tell_daniel.cause_words(r.cause),
    'finding', r.diagnosis, 'looked_at', r.diagnosed_at, 'pr', r.diagnosis_pr, 'needs', r.needs, 'draft', r.draft,
    'urgent_at', r.urgent_at, 'urgent_why', r.urgent_why, 'later_at', r.later_at,
    'ask_claude', r.ask_claude, 'asked_at', r.asked_at, 'claude_answer', r.claude_answer, 'claude_draft', r.claude_draft,
    'answered_at', r.answered_at,
    'messages', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', x.id, 'from_daniel', x.from_daniel, 'auto', x.auto,
       'body', x.body, 'created_at', x.created_at, 'read_at', x.read_at) ORDER BY x.id), '[]'::jsonb) FROM tell_daniel.messages x WHERE x.report_id = r.id),
    'history', (SELECT coalesce(jsonb_agg(jsonb_build_object('at', e.at, 'who', e.who, 'what', e.what) ORDER BY e.id), '[]'::jsonb)
       FROM tell_daniel.events e WHERE e.report_id = r.id))
  FROM tell_daniel.reports r
  LEFT JOIN group_feed.members m ON m.student_id = r.student_id
  LEFT JOIN library.students st ON st.id = r.student_id
  WHERE r.id = p_id $$;

-- Daniel's desk, everything in one answer:
--   needs     reports waiting for him (a reply to send, a teaching question), urgent first, then oldest first
--   fixes     problems whose fix waits for his yes
--   later     reports he kept for Sunday
--   problems  every problem not closed (and closed ones from the last 30 days), with how many students and its history
--   working   how many reports Claude is still on (nothing needed from Daniel yet)
--   helpers   the switches, with when each last ran and whether it looks stopped
--   changes   the last 20 switch changes
--   summary   the newest Sunday summary
CREATE OR REPLACE FUNCTION tell_daniel.desk(p_key_hash text) RETURNS jsonb LANGUAGE plpgsql STABLE AS $$
BEGIN
  IF NOT group_feed.is_guide(p_key_hash) THEN RETURN jsonb_build_object('error', 'guideonly'); END IF;
  RETURN jsonb_build_object(
    'needs', (SELECT coalesce(jsonb_agg(tell_daniel.report_json(r.id) ORDER BY r.urgent_at IS NULL, r.id), '[]'::jsonb)
      FROM tell_daniel.reports r WHERE r.needs IS NOT NULL AND r.status <> 'done' AND r.later_at IS NULL),
    'later', (SELECT coalesce(jsonb_agg(tell_daniel.report_json(r.id) ORDER BY r.id), '[]'::jsonb)
      FROM tell_daniel.reports r WHERE r.needs IS NOT NULL AND r.status <> 'done' AND r.later_at IS NOT NULL),
    'fixes', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'title', p.title, 'cause_words', tell_daniel.cause_words(p.cause),
        'finding', p.finding, 'next_step', p.next_step, 'pr', p.pr, 'first_seen', p.first_seen,
        'students', (SELECT count(DISTINCT student_id) FROM tell_daniel.reports WHERE problem_id = p.id)) ORDER BY p.id), '[]'::jsonb)
      FROM tell_daniel.problems p WHERE p.state = 'fix_waiting'),
    'problems', (SELECT coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'title', p.title, 'cause', p.cause,
        'cause_words', tell_daniel.cause_words(p.cause), 'state', p.state, 'state_words', tell_daniel.state_words(p.state),
        'finding', p.finding, 'next_step', p.next_step, 'pr', p.pr, 'first_seen', p.first_seen, 'fixed_at', p.fixed_at,
        'closed_at', p.closed_at, 'updated_at', p.updated_at,
        'students', (SELECT count(DISTINCT student_id) FROM tell_daniel.reports WHERE problem_id = p.id),
        'reports', (SELECT count(*) FROM tell_daniel.reports WHERE problem_id = p.id),
        'history', (SELECT coalesce(jsonb_agg(jsonb_build_object('at', e.at, 'who', e.who, 'what', e.what) ORDER BY e.id), '[]'::jsonb)
          FROM (SELECT * FROM tell_daniel.events WHERE problem_id = p.id ORDER BY id DESC LIMIT 30) e))
        ORDER BY p.state = 'closed', p.updated_at DESC), '[]'::jsonb)
      FROM tell_daniel.problems p WHERE p.state <> 'closed' OR p.closed_at > now() - interval '30 days'),
    'working', (SELECT count(*) FROM tell_daniel.reports WHERE needs IS NULL AND status <> 'done'),
    'helpers', (SELECT coalesce(jsonb_agg(jsonb_build_object('name', h.name, 'title', h.title, 'what', h.what, 'on', h.on_off,
        'every_hours', h.every_hours, 'last_ran', h.last_ran, 'last_result', h.last_result,
        'stopped', h.on_off AND h.every_hours IS NOT NULL AND (h.last_ran IS NULL OR h.last_ran < now() - make_interval(hours => h.every_hours * 2 + 1)))
        ORDER BY array_position(ARRAY['check', 'got_it', 'urgent', 'summary'], h.name)), '[]'::jsonb) FROM tell_daniel.helpers h),
    'changes', (SELECT coalesce(jsonb_agg(jsonb_build_object('at', e.at, 'who', e.who, 'what', e.what) ORDER BY e.id DESC), '[]'::jsonb)
      FROM (SELECT * FROM tell_daniel.events WHERE helper IS NOT NULL ORDER BY id DESC LIMIT 20) e),
    'summary', (SELECT jsonb_build_object('week_of', s.week_of, 'body', s.body, 'at', s.at) FROM tell_daniel.summaries s ORDER BY s.id DESC LIMIT 1),
    'now', now());
END $$;

-- Daniel sends the reply (Claude's draft, changed or not): it goes to the student, and the report is dealt with.
CREATE OR REPLACE FUNCTION tell_daniel.send(p_key_hash text, p_id bigint, p_body text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE r jsonb;
BEGIN
  IF NOT group_feed.is_guide(p_key_hash) THEN RETURN jsonb_build_object('error', 'guideonly'); END IF;
  r := tell_daniel.reply(p_key_hash, p_id, p_body);
  IF r ? 'error' THEN RETURN r; END IF;
  UPDATE tell_daniel.reports SET status = 'done', status_at = now(), needs = NULL, later_at = NULL WHERE id = p_id;
  PERFORM tell_daniel.log('daniel', 'You sent the reply.', (SELECT problem_id FROM tell_daniel.reports WHERE id = p_id), p_id);
  RETURN jsonb_build_object('id', p_id, 'sent', true);
END $$;

-- Daniel keeps a report for Sunday (p_later true), or brings it back.
CREATE OR REPLACE FUNCTION tell_daniel.later(p_key_hash text, p_id bigint, p_later boolean) RETURNS jsonb LANGUAGE plpgsql AS $$
BEGIN
  IF NOT group_feed.is_guide(p_key_hash) THEN RETURN jsonb_build_object('error', 'guideonly'); END IF;
  UPDATE tell_daniel.reports SET later_at = CASE WHEN p_later THEN now() END WHERE id = p_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'gone'); END IF;
  PERFORM tell_daniel.log('daniel', CASE WHEN p_later THEN 'You kept it for Sunday.' ELSE 'You brought it back.' END, NULL, p_id);
  RETURN jsonb_build_object('id', p_id, 'later', p_later);
END $$;

-- Daniel says yes or not now to a fix. A yes lets Claude put it live (the hourly check merges it); not now sends the
-- problem back to Claude with his words.
CREATE OR REPLACE FUNCTION tell_daniel.approve(p_key_hash text, p_problem bigint, p_yes boolean, p_words text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql AS $$
BEGIN
  IF NOT group_feed.is_guide(p_key_hash) THEN RETURN jsonb_build_object('error', 'guideonly'); END IF;
  UPDATE tell_daniel.problems SET state = CASE WHEN p_yes THEN 'fix_approved' ELSE 'looking' END, updated_at = now()
    WHERE id = p_problem AND state = 'fix_waiting';
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'gone'); END IF;
  PERFORM tell_daniel.log('daniel', CASE WHEN p_yes THEN 'You approved the fix.' ELSE 'You said not now to the fix'
    || coalesce(': ' || nullif(btrim(p_words), ''), '.') END, p_problem);
  RETURN jsonb_build_object('id', p_problem, 'approved', p_yes);
END $$;

-- Daniel flips a helper on or off in APP Daniel. Every flip is written down.
CREATE OR REPLACE FUNCTION tell_daniel.switch(p_key_hash text, p_name text, p_on boolean) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE t text;
BEGIN
  IF NOT group_feed.is_guide(p_key_hash) THEN RETURN jsonb_build_object('error', 'guideonly'); END IF;
  UPDATE tell_daniel.helpers SET on_off = p_on WHERE name = p_name AND on_off IS DISTINCT FROM p_on RETURNING title INTO t;
  IF t IS NULL THEN RETURN jsonb_build_object('name', p_name, 'on', p_on); END IF;
  PERFORM tell_daniel.log('daniel', t || ' switched ' || CASE WHEN p_on THEN 'on' ELSE 'off' END || '. You did it in APP Daniel.', NULL, NULL, p_name);
  RETURN jsonb_build_object('name', p_name, 'on', p_on);
END $$;

-- ---- Claude's part (Daniel's own Claude, through the Supabase connector; never an app) ----

-- Is this helper switched on? The hourly check and the Sunday summary ask first and stop if not.
CREATE OR REPLACE FUNCTION tell_daniel.helper_on(p_name text) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT coalesce((SELECT on_off FROM tell_daniel.helpers WHERE name = p_name), false) $$;
-- A helper ran (or was switched off when it woke: p_result says so). Keeps when, so the desk can see it stopping.
CREATE OR REPLACE FUNCTION tell_daniel.ran(p_name text, p_result text) RETURNS void LANGUAGE sql AS $$
  UPDATE tell_daniel.helpers SET last_ran = now(), last_result = left(btrim(coalesce(p_result, '')), 300) WHERE name = p_name $$;

-- Claude files a report after looking into it:
--   p_problem    a known problem's id, or NULL with p_new_title to start a new problem
--   p_cause      one of the fixed list (cause_words)
--   p_finding    what Claude found, plainly, for Daniel
--   p_needs      'reply' (Daniel sends p_draft, changed or not), 'teaching' (only Daniel can answer) or NULL (nothing)
--   p_urgent_why set when it can't wait: Daniel gets an alert
CREATE OR REPLACE FUNCTION tell_daniel.file(p_report bigint, p_problem bigint, p_new_title text, p_cause text, p_finding text,
  p_needs text, p_draft text DEFAULT NULL, p_urgent_why text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE pid bigint := p_problem; was bigint;
BEGIN
  SELECT problem_id INTO was FROM tell_daniel.reports WHERE id = p_report;
  IF NOT FOUND THEN RETURN jsonb_build_object('error', 'gone'); END IF;
  IF pid IS NULL AND nullif(btrim(coalesce(p_new_title, '')), '') IS NOT NULL THEN
    INSERT INTO tell_daniel.problems (title, cause, finding, first_seen)
      VALUES (btrim(p_new_title), p_cause, btrim(p_finding), (SELECT created_at FROM tell_daniel.reports WHERE id = p_report)) RETURNING id INTO pid;
    PERFORM tell_daniel.log('claude', 'New problem: ' || btrim(p_new_title) || '.', pid);
  ELSIF pid IS NOT NULL AND NOT EXISTS (SELECT 1 FROM tell_daniel.problems WHERE id = pid) THEN
    RETURN jsonb_build_object('error', 'noproblem');
  END IF;
  IF p_needs = 'teaching' AND p_draft IS NOT NULL THEN RETURN jsonb_build_object('error', 'bad'); END IF; -- only Daniel answers those
  UPDATE tell_daniel.reports SET problem_id = pid, cause = p_cause, diagnosis = btrim(p_finding), diagnosed_at = now(),
    needs = p_needs, draft = nullif(btrim(coalesce(p_draft, '')), ''),
    urgent_at = CASE WHEN nullif(btrim(coalesce(p_urgent_why, '')), '') IS NOT NULL THEN coalesce(urgent_at, now()) END,
    urgent_why = nullif(btrim(coalesce(p_urgent_why, '')), ''),
    status = CASE WHEN status = 'new' THEN 'digging' ELSE status END,
    status_at = CASE WHEN status = 'new' THEN now() ELSE status_at END
  WHERE id = p_report;
  IF pid IS NOT NULL THEN
    UPDATE tell_daniel.problems SET updated_at = now(),
      state = CASE WHEN state IN ('fixed_watching', 'closed') THEN 'looking' ELSE state END,   -- it came back
      fixed_at = CASE WHEN state IN ('fixed_watching', 'closed') THEN NULL ELSE fixed_at END,
      closed_at = CASE WHEN state = 'closed' THEN NULL ELSE closed_at END
    WHERE id = pid;
  END IF;
  PERFORM tell_daniel.log('claude', 'Claude looked into it: ' || tell_daniel.cause_words(p_cause) || '.'
    || CASE p_needs WHEN 'reply' THEN ' A reply waits for you.' WHEN 'teaching' THEN ' Only you can answer it.' ELSE '' END, pid, p_report);
  IF pid IS NOT NULL AND pid IS DISTINCT FROM was THEN
    PERFORM tell_daniel.log('claude', 'Another report joined this problem.', pid);
  END IF;
  IF nullif(btrim(coalesce(p_urgent_why, '')), '') IS NOT NULL THEN
    PERFORM tell_daniel.log('claude', 'Marked urgent: ' || btrim(p_urgent_why), pid, p_report);
  END IF;
  RETURN jsonb_build_object('report', p_report, 'problem', pid);
EXCEPTION WHEN check_violation OR not_null_violation THEN RETURN jsonb_build_object('error', 'bad');
END $$;

-- Claude moves a problem on: its state, what it found, what Daniel needs to do, its fix.
CREATE OR REPLACE FUNCTION tell_daniel.problem_update(p_problem bigint, p_state text, p_finding text DEFAULT NULL,
  p_next_step text DEFAULT NULL, p_pr text DEFAULT NULL, p_title text DEFAULT NULL) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE before text;
BEGIN
  SELECT state INTO before FROM tell_daniel.problems WHERE id = p_problem;
  IF before IS NULL THEN RETURN jsonb_build_object('error', 'gone'); END IF;
  UPDATE tell_daniel.problems SET state = coalesce(p_state, state), finding = coalesce(nullif(btrim(p_finding), ''), finding),
    next_step = CASE WHEN p_next_step IS NULL THEN next_step ELSE nullif(btrim(p_next_step), '') END,
    pr = coalesce(nullif(btrim(coalesce(p_pr, '')), ''), pr), title = coalesce(nullif(btrim(coalesce(p_title, '')), ''), title),
    fixed_at = CASE WHEN coalesce(p_state, state) = 'fixed_watching' AND before <> 'fixed_watching' THEN now() ELSE fixed_at END,
    closed_at = CASE WHEN coalesce(p_state, state) = 'closed' AND before <> 'closed' THEN now() ELSE closed_at END,
    updated_at = now()
  WHERE id = p_problem;
  IF p_state IS NOT NULL AND p_state <> before THEN
    PERFORM tell_daniel.log('claude', 'Now: ' || tell_daniel.state_words(p_state) || '.', p_problem);
  END IF;
  RETURN jsonb_build_object('id', p_problem, 'state', coalesce(p_state, before));
EXCEPTION WHEN check_violation THEN RETURN jsonb_build_object('error', 'bad');
END $$;

-- A line of Claude's own on a problem or a report ("Fix is live in version 0.12").
CREATE OR REPLACE FUNCTION tell_daniel.note_step(p_problem bigint, p_report bigint, p_what text) RETURNS void LANGUAGE sql AS $$
  SELECT tell_daniel.log('claude', p_what, p_problem, p_report) $$;

-- The Sunday summary.
CREATE OR REPLACE FUNCTION tell_daniel.write_summary(p_body text) RETURNS jsonb LANGUAGE plpgsql AS $$
DECLARE new_id bigint;
BEGIN
  INSERT INTO tell_daniel.summaries (week_of, body) VALUES (current_date - 6, btrim(p_body)) RETURNING id INTO new_id;
  PERFORM tell_daniel.ran('summary', 'Written');
  RETURN jsonb_build_object('id', new_id);
EXCEPTION WHEN check_violation OR not_null_violation THEN RETURN jsonb_build_object('error', 'bad');
END $$;

REVOKE ALL ON ALL FUNCTIONS IN SCHEMA tell_daniel FROM PUBLIC;
DO $$ BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    EXECUTE 'REVOKE ALL ON ALL FUNCTIONS IN SCHEMA tell_daniel FROM anon, authenticated';
    EXECUTE 'REVOKE ALL ON ALL TABLES IN SCHEMA tell_daniel FROM anon, authenticated';
  END IF;
END $$;
