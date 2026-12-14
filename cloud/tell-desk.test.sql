-- Checks for cloud/tell-desk.sql. Run on a THROWAWAY Postgres only, never the Sovran cloud, after group-feed.test.sql,
-- tell-daniel.test.sql and group-alerts.test.sql (it uses their stand-in students and guide):
--   psql -v ON_ERROR_STOP=1 -d gf_test -f cloud/tell-desk.test.sql
\set ON_ERROR_STOP 1
\ir tell-desk.sql
\ir tell-desk.sql
\ir group-alerts.sql

CREATE OR REPLACE FUNCTION pg_temp.ok(cond boolean, what text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', what; END IF; RAISE NOTICE 'ok: %', what; END $$;

DO $$
DECLARE A text := repeat('a', 64); B text := repeat('b', 64); G text := repeat('f', 64);
        r1 bigint; r2 bigint; r3 bigint; p1 bigint; d jsonb; f jsonb; t0 timestamptz := now() - interval '1 minute';
BEGIN
  PERFORM pg_temp.ok((SELECT count(*) FROM tell_daniel.helpers) = 4, 'four helpers, written once');
  PERFORM pg_temp.ok((SELECT count(*) FROM tell_daniel.events WHERE helper = 'check') = 3, 'the hourly check''s story so far, written once');
  -- "Got it"
  r1 := (tell_daniel.tell(A, 'off', 'The answer missed my journal', 'assistant', '{"question":"How was my week?"}'::jsonb, '0.12 (abc1234)')->>'id')::bigint;
  PERFORM pg_temp.ok((SELECT count(*) FROM tell_daniel.messages WHERE report_id = r1 AND auto AND from_daniel AND read_at IS NOT NULL) = 1,
    'a report gets the automatic "Got it" at once, already read');
  PERFORM pg_temp.ok(tell_daniel.mine(A)->'reports'->0->'messages'->0->>'body' LIKE 'Got it%', 'the student sees it under their report');
  PERFORM pg_temp.ok((tell_daniel.mine(A)->'reports'->0->'messages'->0->>'auto')::boolean, 'it is marked automatic, so the app says so');
  PERFORM pg_temp.ok(NOT EXISTS (SELECT 1 FROM jsonb_array_elements(group_feed.alerts(A, t0)->'items') x WHERE x->>'reply' = 'true'),
    'the automatic message is not "Daniel replied"');
  PERFORM tell_daniel.switch(G, 'got_it', false);
  r2 := (tell_daniel.tell(B, 'broken', 'Answers stop halfway', 'assistant', '{}'::jsonb, '0.12 · Windows')->>'id')::bigint;
  PERFORM pg_temp.ok(NOT EXISTS (SELECT 1 FROM tell_daniel.messages WHERE report_id = r2), 'switched off: no "Got it"');
  PERFORM tell_daniel.switch(G, 'got_it', true);
  PERFORM pg_temp.ok((SELECT count(*) FROM tell_daniel.events WHERE helper = 'got_it') = 2, 'each flip of a switch is written down');
  PERFORM pg_temp.ok(tell_daniel.switch(A, 'check', false)->>'error' = 'guideonly', 'a student cannot flip a switch');
  PERFORM tell_daniel.switch(G, 'check', true);
  PERFORM pg_temp.ok((SELECT count(*) FROM tell_daniel.events WHERE helper = 'check') = 3, 'switching on what is already on writes nothing');
  -- Claude files the reports
  f := tell_daniel.file(r1, NULL, 'The answer misses the journal', 'wrong_place', 'The app had no way to open a journal by day.', 'reply',
    'Hi, you were right. That is fixed now. Daniel');
  p1 := (f->>'problem')::bigint;
  PERFORM pg_temp.ok(p1 IS NOT NULL, 'a report starts a new problem');
  PERFORM pg_temp.ok((SELECT status FROM tell_daniel.reports WHERE id = r1) = 'digging' AND (SELECT diagnosis FROM tell_daniel.reports WHERE id = r1) LIKE 'The app had%',
    'filing writes the finding and moves New on');
  f := tell_daniel.file(r2, p1, NULL, 'wrong_place', 'Same cause.', 'reply', 'Hi, fixed now.');
  PERFORM pg_temp.ok((f->>'problem')::bigint = p1, 'a second report joins the known problem');
  PERFORM pg_temp.ok(tell_daniel.file(r2, NULL, NULL, 'guess', 'x', NULL)->>'error' = 'bad', 'only the fixed list of causes');
  PERFORM pg_temp.ok(tell_daniel.file(r2, 999999, NULL, 'broke', 'x', NULL)->>'error' = 'noproblem', 'only a problem that is there');
  PERFORM pg_temp.ok(tell_daniel.file(r2, p1, NULL, 'teaching', 'x', 'teaching', 'A draft')->>'error' = 'bad', 'no draft for a teaching question: only Daniel answers it');
  r3 := (tell_daniel.tell(A, 'question', 'I missed four days. Do I start again?', 'app', '{}'::jsonb, NULL)->>'id')::bigint;
  PERFORM tell_daniel.file(r3, NULL, 'Missed days of the practice', 'teaching', 'Nothing in the teaching answers this.', 'teaching', NULL, 'The student sounds very low');
  -- The desk
  PERFORM pg_temp.ok(tell_daniel.desk(A)->>'error' = 'guideonly', 'a student cannot open the desk');
  d := tell_daniel.desk(G);
  PERFORM pg_temp.ok(jsonb_array_length(d->'needs') = 3, 'three things need Daniel');
  PERFORM pg_temp.ok((d->'needs'->0->>'id')::bigint = r3 AND d->'needs'->0->>'urgent_why' = 'The student sounds very low', 'urgent first');
  PERFORM pg_temp.ok(d->'needs'->1->>'draft' = 'Hi, you were right. That is fixed now. Daniel', 'with Claude''s draft');
  PERFORM pg_temp.ok((SELECT (x->>'students')::int FROM jsonb_array_elements(d->'problems') x WHERE (x->>'id')::bigint = p1) = 2,
    'the problem counts two students');
  PERFORM pg_temp.ok((SELECT jsonb_array_length(x->'history') FROM jsonb_array_elements(d->'problems') x WHERE (x->>'id')::bigint = p1) >= 3,
    'with its history');
  PERFORM pg_temp.ok((SELECT x->>'on' FROM jsonb_array_elements(d->'helpers') x WHERE x->>'name' = 'check') = 'true'
    AND (SELECT x->>'stopped' FROM jsonb_array_elements(d->'helpers') x WHERE x->>'name' = 'check') = 'true',
    'a check that is on but has never said it ran shows as stopped');
  PERFORM tell_daniel.ran('check', 'Nothing new');
  PERFORM pg_temp.ok((SELECT x->>'stopped' FROM jsonb_array_elements(tell_daniel.desk(G)->'helpers') x WHERE x->>'name' = 'check') = 'false',
    'once it ran, it is not stopped');
  UPDATE tell_daniel.helpers SET last_ran = now() - interval '4 hours' WHERE name = 'check';
  PERFORM pg_temp.ok((SELECT x->>'stopped' FROM jsonb_array_elements(tell_daniel.desk(G)->'helpers') x WHERE x->>'name' = 'check') = 'true',
    'an hourly check that last ran 4 hours ago shows as stopped');
  PERFORM pg_temp.ok(jsonb_array_length(d->'changes') >= 5, 'the switch history is on the desk');
  PERFORM pg_temp.ok(tell_daniel.mine(A)::text NOT LIKE '%sounds very low%' AND tell_daniel.mine(A)::text NOT LIKE '%journal by day%',
    'the student never sees the finding, the urgency or the problem');
  -- Urgent reaches Daniel as an alert
  PERFORM pg_temp.ok(EXISTS (SELECT 1 FROM jsonb_array_elements(group_feed.alerts(G, t0)->'items') x WHERE x->>'kind' = 'urgent' AND (x->>'report')::bigint = r3),
    'an urgent report is an alert for Daniel');
  PERFORM pg_temp.ok(NOT EXISTS (SELECT 1 FROM jsonb_array_elements(group_feed.alerts(A, t0)->'items') x WHERE x->>'kind' = 'urgent'),
    'never for a student');
  -- Daniel's buttons
  PERFORM pg_temp.ok(tell_daniel.send(A, r1, 'x')->>'error' = 'guideonly', 'a student cannot send from the desk');
  PERFORM pg_temp.ok(tell_daniel.send(G, r1, 'Hi, you were right. Fixed now. Daniel')->>'sent' = 'true', 'Daniel sends the reply');
  PERFORM pg_temp.ok((SELECT status FROM tell_daniel.reports WHERE id = r1) = 'done' AND (SELECT needs FROM tell_daniel.reports WHERE id = r1) IS NULL,
    'and it is dealt with');
  PERFORM pg_temp.ok(EXISTS (SELECT 1 FROM jsonb_array_elements(group_feed.alerts(A, t0)->'items') x WHERE x->>'reply' = 'true'),
    'the student gets "Daniel replied" for the real reply');
  PERFORM tell_daniel.later(G, r2, true);
  d := tell_daniel.desk(G);
  PERFORM pg_temp.ok(jsonb_array_length(d->'needs') = 1 AND jsonb_array_length(d->'later') = 1, 'kept for Sunday leaves the list');
  -- A fix
  PERFORM tell_daniel.problem_update(p1, 'fix_waiting', 'The app stopped waiting too early.', 'Approve or turn down the fix.',
    'https://github.com/Daniel-Piatek/sovran-advisor-app/pull/999');
  d := tell_daniel.desk(G);
  PERFORM pg_temp.ok(jsonb_array_length(d->'fixes') = 1 AND d->'fixes'->0->>'pr' LIKE 'https://github.com/%', 'a fix waits for Daniel');
  PERFORM pg_temp.ok(tell_daniel.approve(G, p1, true)->>'approved' = 'true', 'Daniel approves it');
  PERFORM pg_temp.ok((SELECT state FROM tell_daniel.problems WHERE id = p1) = 'fix_approved', 'the problem moves on');
  PERFORM pg_temp.ok(tell_daniel.approve(G, p1, true)->>'error' = 'gone', 'only a fix that waits can be approved');
  PERFORM tell_daniel.problem_update(p1, 'fixed_watching');
  PERFORM pg_temp.ok((SELECT fixed_at FROM tell_daniel.problems WHERE id = p1) IS NOT NULL, 'fixed is dated');
  r1 := (tell_daniel.tell(B, 'off', 'Missed my journal again', 'assistant', '{}'::jsonb, NULL)->>'id')::bigint;
  PERFORM tell_daniel.file(r1, p1, NULL, 'wrong_place', 'It came back.', 'reply', 'Hi.');
  PERFORM pg_temp.ok((SELECT state FROM tell_daniel.problems WHERE id = p1) = 'looking' AND (SELECT fixed_at FROM tell_daniel.problems WHERE id = p1) IS NULL,
    'a fixed problem that comes back reopens by itself');
  -- The Sunday summary
  PERFORM pg_temp.ok(tell_daniel.write_summary('Six reports came in.')->>'id' IS NOT NULL, 'Claude writes the summary');
  PERFORM pg_temp.ok(tell_daniel.desk(G)->'summary'->>'body' = 'Six reports came in.', 'the newest is on the desk');
  PERFORM pg_temp.ok(tell_daniel.helper_on('summary') AND (SELECT last_ran FROM tell_daniel.helpers WHERE name = 'summary') IS NOT NULL, 'and it says it ran');
  PERFORM tell_daniel.switch(G, 'summary', false);
  PERFORM pg_temp.ok(NOT tell_daniel.helper_on('summary'), 'a helper switched off says so when asked');
  RAISE NOTICE 'ALL TELL DESK CHECKS PASSED';
END $$;
