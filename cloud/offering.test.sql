-- Checks for cloud/offering.sql. Run on a THROWAWAY Postgres only, never the Sovran cloud, after group-feed.test.sql
-- (it uses its stand-in students): psql -v ON_ERROR_STOP=1 -d gf_test -f cloud/offering.test.sql
\set ON_ERROR_STOP 1
\ir offering.sql
\ir offering.sql

CREATE OR REPLACE FUNCTION pg_temp.ok(cond boolean, what text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', what; END IF; RAISE NOTICE 'ok: %', what; END $$;

DO $$
DECLARE A text := repeat('a', 64); B text := repeat('b', 64); C text := repeat('c', 64); D text := repeat('d', 64); E text := repeat('e', 64);
        G text := repeat('f', 64); P text := repeat('7', 64); an text := 'client-aaaaaaaaaaaa'; bn text := 'client-bbbbbbbbbbbb';
        r jsonb; t0 timestamptz := now() - interval '1 hour';
BEGIN
  DELETE FROM offering.page; DELETE FROM offering.steps; DELETE FROM offering.access; DELETE FROM offering.students;
  DELETE FROM offering.choices; DELETE FROM offering.readings; DELETE FROM offering.messages;
  UPDATE group_feed.members SET group_code = 'SQ02' WHERE student_id = 'client-cccccccccccc'; -- the check before this one moved them

  PERFORM pg_temp.ok(offering.for_student(A) = '{"open": 0, "steps": [], "messages": []}'::jsonb, 'with nothing put in, nothing is open');
  INSERT INTO offering.page (body) VALUES ('{"note": "n", "stages": [{"title": "One", "count": 2, "mission": "m1"}, {"title": "Two", "count": 1, "target": "May", "mission": "m2"}]}');
  INSERT INTO offering.steps (n, name, touches, body) VALUES (1, 'First', '{2,3}', '{"ask": "a1"}'), (2, 'Second', '{}', '{"ask": "a2", "no_charts": "none"}'), (3, 'Third', '{}', '{"ask": "a3"}');
  PERFORM pg_temp.ok((offering.for_student(A)->>'open')::int = 0 AND NOT offering.for_student(A) ? 'page', 'the words alone open nothing');
  PERFORM pg_temp.ok(offering.save(A, 1, 'x', false, now())->>'error' = 'bad', 'and nothing can be saved');

  -- Opened for one student, then for the group.
  INSERT INTO offering.access (owner, open) VALUES ('student:' || an, 1);
  r := offering.for_student(A);
  PERFORM pg_temp.ok((r->>'open')::int = 1 AND r->'steps'->0->>'ask' = 'a1' AND r->'steps'->0->'touches' = '[2, 3]'::jsonb, 'open for one student: the steps'' words');
  PERFORM pg_temp.ok(r->'steps'->2 = '{"n": 3, "name": "Third", "touches": []}'::jsonb, 'of a stage not open yet, a step''s name only');
  PERFORM pg_temp.ok(r->'page'->'stages'->0->>'mission' = 'm1' AND r->'page'->'stages'->1 = '{"title": "Two", "count": 1, "target": "May"}'::jsonb, 'and not its mission');
  PERFORM pg_temp.ok((offering.for_student(B)->>'open')::int = 0, 'nobody else has it');
  INSERT INTO offering.access (owner, open) VALUES ('group:SQ01', 1);
  PERFORM pg_temp.ok((offering.for_student(B)->>'open')::int = 1 AND (offering.for_student(C)->>'open')::int = 0, 'open for a group: that group only');
  PERFORM pg_temp.ok(offering.for_student(D)->>'error' = 'nokey' AND offering.for_student(E)->>'error' = 'nokey', 'a key that is off or in no group gets nothing');
  PERFORM group_feed.phone_key(A, P);
  PERFORM pg_temp.ok(offering.for_student(P)->>'error' = 'nokey', 'nor a phone''s key');
  PERFORM group_feed.phone_key(A, NULL);

  -- Choices.
  PERFORM pg_temp.ok((offering.save(A, 1, ' garden ', false, t0)->>'ok')::boolean, 'a choice is kept');
  PERFORM offering.save(A, 1, 'garden for neighbors', false, t0 + interval '1 minute');
  PERFORM offering.save(A, 1, 'too old', false, t0 - interval '1 day');
  PERFORM offering.save(A, 2, 'ignored', true, t0);
  PERFORM pg_temp.ok(offering.save(A, 3, 'x', false, now())->>'error' = 'bad', 'not on a step that isn''t open');
  PERFORM pg_temp.ok(offering.save(A, 1, repeat('x', 4001), false, now())->>'error' = 'bad', 'not an endless one');
  r := offering.student(G, an);
  PERFORM pg_temp.ok(r->'choices'->0->>'text' = 'garden for neighbors' AND r->'choices'->0->>'before' = 'garden', 'Daniel sees the choice and the one before; an older one arriving late changes nothing');
  PERFORM pg_temp.ok(r->'choices'->1->>'text' IS NULL AND (r->'choices'->1->>'left_out')::boolean, 'a step left out has no words');
  PERFORM offering.save(A, 1, 'from a fast clock', false, now() + interval '3 days');
  PERFORM pg_temp.ok((SELECT saved_at <= now() FROM offering.choices WHERE student_id = an AND step = 1), 'a computer''s clock can''t save in the future');

  -- Readings and Daniel's marks.
  PERFORM pg_temp.ok((offering.reading(A, 1, '{"more": "slow"}', 'claude')->>'ok')::boolean, 'a chart reading is kept');
  PERFORM pg_temp.ok(offering.reading(A, 1, '"words"', 'claude')->>'error' = 'bad', 'only a whole one');
  PERFORM pg_temp.ok(offering.mark(A, an, 1, 'good', NULL)->>'error' = 'guideonly', 'a student marks nothing');
  PERFORM offering.mark(G, an, 1, 'work', ' too vague ');
  PERFORM pg_temp.ok(offering.student(G, an)->'readings'->0->>'why' = 'too vague', 'Daniel''s Needs work, with why');
  PERFORM offering.reading(A, 1, '{"more": "slow"}', 'claude');
  PERFORM pg_temp.ok(offering.student(G, an)->'readings'->0->>'mark' = 'work', 'the same reading sent twice keeps its mark');
  PERFORM offering.reading(A, 1, '{"more": "slower"}', 'chatgpt');
  PERFORM pg_temp.ok(offering.student(G, an)->'readings'->0->>'mark' IS NULL, 'a new reading starts without one');
  PERFORM pg_temp.ok(offering.mark(G, an, 2, 'good', NULL)->>'error' = 'bad', 'no mark where there is no reading');

  -- Messages.
  PERFORM pg_temp.ok(offering.write(A, 1, '  ')->>'error' = 'bad', 'an empty message goes nowhere');
  r := offering.write(A, 1, ' Is this enough? ');
  PERFORM pg_temp.ok(r->'message'->>'body' = 'Is this enough?' AND NOT (r->'message'->>'from_daniel')::boolean, 'a student writes to Daniel');
  PERFORM pg_temp.ok(offering.desk(A, 'SQ01')->>'error' = 'guideonly' AND offering.student(A, an)->>'error' = 'guideonly', 'a student never reads Daniel''s page');
  PERFORM pg_temp.ok(offering.desk(G, 'NOPE')->>'error' = 'group', 'a group that exists');
  r := (SELECT x FROM jsonb_array_elements(offering.desk(G, 'SQ01')->'students') x WHERE x->>'student_id' = an);
  PERFORM pg_temp.ok(r->'wrote' = '[1]'::jsonb AND r->'done' = '[1]'::jsonb AND r->'left_out' = '[2]'::jsonb AND r->>'last_saved' IS NOT NULL, 'and it waits on Daniel''s page');
  PERFORM pg_temp.ok(jsonb_array_length(offering.desk(G, 'SQ01')->'students') = (SELECT count(*) FROM group_feed.members WHERE group_code = 'SQ01'), 'every student of the group is there');
  PERFORM pg_temp.ok((offering.desk(G, 'SQ01')->'steps'->1->>'no_charts')::boolean AND NOT offering.desk(G, 'SQ01')->'steps'->1 ? 'ask', 'with the steps'' names, not their words');
  PERFORM offering.guide_seen(G, an, 1);
  PERFORM pg_temp.ok((SELECT x->'wrote' FROM jsonb_array_elements(offering.desk(G, 'SQ01')->'students') x WHERE x->>'student_id' = an) = '[]'::jsonb, 'read, it no longer waits');
  PERFORM pg_temp.ok((offering.tell(G, an, 1, 'What would small look like?', true)->'message'->>'wants_answer')::boolean, 'Daniel writes back and asks for an answer');
  PERFORM pg_temp.ok(offering.tell(G, an, 3, 'x', false)->>'error' = 'bad', 'not on a step the student can''t open');
  PERFORM pg_temp.ok(offering.tell(A, bn, 1, 'x', false)->>'error' = 'guideonly', 'no student writes as Daniel');
  r := offering.for_student(A)->'messages';
  PERFORM pg_temp.ok(jsonb_array_length(r) = 2 AND (r->1->>'from_daniel')::boolean AND r->1->>'read_at' IS NULL, 'the student has both');
  PERFORM pg_temp.ok(offering.for_student(B)->'messages' = '[]'::jsonb, 'and nobody else has them');
  PERFORM offering.seen(A, 1);
  PERFORM pg_temp.ok(offering.for_student(A)->'messages'->1->>'read_at' IS NOT NULL, 'opened, it is read');

  -- The switch: off deletes the words, on asks for them again.
  PERFORM pg_temp.ok(offering.switch(A, an, false)->>'error' = 'guideonly', 'only Daniel switches the sending');
  PERFORM offering.switch(G, an, false);
  PERFORM pg_temp.ok((SELECT count(*) FROM offering.choices WHERE student_id = an AND (text IS NOT NULL OR before IS NOT NULL)) = 0, 'off: no words are left');
  PERFORM offering.save(A, 1, 'secret', false, now());
  PERFORM pg_temp.ok(offering.student(G, an)::text NOT LIKE '%secret%' AND NOT (offering.for_student(A)->>'send')::boolean, 'and none come in, even if the app sends them');
  PERFORM pg_temp.ok(offering.student(G, an)->'readings'->0->'reading'->>'more' = 'slower', 'the chart readings stay');
  PERFORM pg_temp.ok(offering.for_student(A)->'missing' = '[]'::jsonb, 'nothing is asked for while it is off');
  PERFORM offering.switch(G, an, true);
  PERFORM pg_temp.ok(offering.for_student(A)->'missing' = '[1]'::jsonb, 'on again: the app is asked for the words (not for a step left out)');
  PERFORM offering.save(A, 1, 'garden again', false, now());
  PERFORM pg_temp.ok(offering.for_student(A)->'missing' = '[]'::jsonb AND offering.student(G, an)->'choices'->0->>'text' = 'garden again', 'and they are back');
END $$;

-- A step film's cover and closing slide (group-feed.sql picture_ok): Daniel's pictures, named in the step's film, for a
-- student whose stage with that step is open; nobody else.
DO $$
DECLARE A text := repeat('a', 64); C text := repeat('c', 64); E text := repeat('e', 64); G text := repeat('f', 64);
        cov text := 'ALL/' || repeat('c', 22) || '.jpg'; clo text := 'ALL/' || repeat('k', 22) || '.jpg';
        later text := 'ALL/' || repeat('l', 22) || '.jpg'; hers text := 'SQ01/' || repeat('h', 22) || '.jpg';
BEGIN
  DELETE FROM offering.access; DELETE FROM offering.steps;
  INSERT INTO group_feed.pictures (path, uploader, bytes) VALUES (cov, 'guide', 9), (clo, 'guide', 9), (later, 'guide', 9), (hers, 'client-bbbbbbbbbbbb', 9)
    ON CONFLICT DO NOTHING;
  INSERT INTO offering.steps (n, name, body) VALUES (1, 'First', jsonb_build_object('film', jsonb_build_object('cover', cov, 'closing', clo))),
    (2, 'Second', jsonb_build_object('film', jsonb_build_object('cover', hers))), (3, 'Third', jsonb_build_object('film', jsonb_build_object('cover', later)));
  PERFORM pg_temp.ok(NOT group_feed.picture_ok(A, cov), 'a step''s cover: not before its stage is open');
  INSERT INTO offering.access (owner, open) VALUES ('group:SQ01', 1);
  PERFORM pg_temp.ok(group_feed.picture_ok(A, cov) AND group_feed.picture_ok(A, clo), 'open: its cover and closing slide');
  PERFORM pg_temp.ok(NOT group_feed.picture_ok(A, later), 'not those of a stage still closed');
  PERFORM pg_temp.ok(NOT group_feed.picture_ok(C, cov) AND NOT group_feed.picture_ok(E, cov), 'nor for another group, or a key in no group');
  PERFORM pg_temp.ok(NOT group_feed.picture_ok(A, hers), 'a student''s own picture named in a film is not passed round');
  PERFORM pg_temp.ok(group_feed.picture_ok(G, later), 'Daniel sees them all');
END $$;
