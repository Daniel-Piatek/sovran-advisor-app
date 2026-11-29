-- Checks for cloud/quest-remind.sql. Run on a THROWAWAY Postgres only, never the Sovran cloud, after group-feed.test.sql,
-- tell-daniel.test.sql, group-alerts.test.sql and group-push.test.sql (it uses their stand-in students and phone):
--   psql -v ON_ERROR_STOP=1 -d gf_test -f cloud/quest-remind.test.sql
\set ON_ERROR_STOP 1
\ir quest-remind.sql
\ir quest-remind.sql

CREATE OR REPLACE FUNCTION pg_temp.ok(cond boolean, what text) RETURNS void LANGUAGE plpgsql AS $$
BEGIN IF cond IS NOT TRUE THEN RAISE EXCEPTION 'FAILED: %', what; END IF; RAISE NOTICE 'ok: %', what; END $$;

DO $$
DECLARE A text := repeat('a', 64); P text := repeat('7', 64); X text := repeat('9', 64);
        E text := 'https://web.push.apple.com/QGuQyavXutnMH-reminders';
        tz text := 'Europe/Athens'; today date := (now() AT TIME ZONE 'Europe/Athens')::date;
        at1305 timestamptz; at1325 timestamptz; at1400 timestamptz; at2010 timestamptz; s bigint; r jsonb; n int;
BEGIN
  at1305 := (today + time '13:05') AT TIME ZONE tz;
  at1325 := (today + time '13:25') AT TIME ZONE tz;
  at1400 := (today + time '14:00') AT TIME ZONE tz;
  at2010 := (today + time '20:10') AT TIME ZONE tz;
  DELETE FROM group_feed.quest_reminders;
  PERFORM group_feed.phone_key(A, P);
  PERFORM group_feed.push_sub(P, E, '{news}');
  SELECT id INTO s FROM group_feed.push_subs WHERE endpoint = E;
  UPDATE group_feed.push_subs SET waiting = '[]' WHERE id = s;

  PERFORM pg_temp.ok(group_feed.quest_remind_set(X, true, '{1,2,3,4,5}', '{08:00}', tz)->>'error' = 'nokey', 'an unknown key keeps no reminders');
  PERFORM pg_temp.ok(group_feed.quest_remind_set(P, true, '{1,7}', '{08:00}', tz)->>'error' = 'bad', 'days are 0 to 6');
  PERFORM pg_temp.ok(group_feed.quest_remind_set(P, true, '{1}', '{8:00}', tz)->>'error' = 'bad', 'times are HH:MM');
  PERFORM pg_temp.ok(group_feed.quest_remind_set(P, true, '{1}', '{}', tz)->>'error' = 'bad', 'at least one time');
  PERFORM pg_temp.ok(group_feed.quest_remind_set(P, true, '{1}', '{08:00,09:00,10:00,11:00,12:00,13:00}', tz)->>'error' = 'bad', 'at most five times');
  PERFORM pg_temp.ok(group_feed.quest_remind_set(P, true, '{1}', '{08:00}', 'Mars/Olympus')->>'error' = 'bad', 'a real time zone');

  -- Today is a reminder day (whatever day the check runs on), with three times.
  PERFORM pg_temp.ok((group_feed.quest_remind_set(P, true, '{0,1,2,3,4,5,6}', '{08:00,13:00,20:00}', tz)->>'ok')::boolean, 'a phone keeps its three times');
  PERFORM pg_temp.ok(NOT group_feed.quest_remind_due((today + time '12:00') AT TIME ZONE tz), 'nothing is due at 12:00');
  PERFORM pg_temp.ok(group_feed.quest_remind_due(at1305), 'the 2nd training is due at 13:05');
  SELECT count(*) INTO n FROM group_feed.quest_remind_run(at1305) x WHERE x.sub_id = s;
  PERFORM pg_temp.ok(n = 1, 'the phone is woken');
  SELECT waiting -> 0 INTO r FROM group_feed.push_subs WHERE id = s;
  PERFORM pg_temp.ok(r->>'kind' = 'training' AND (r->>'n')::int = 2 AND (r->>'of')::int = 3 AND r->>'day' = today::text, 'it waits as "2nd of 3 today"');
  PERFORM pg_temp.ok(NOT group_feed.quest_remind_due(at1325), 'said once only');
  SELECT count(*) INTO n FROM group_feed.quest_remind_run(at1325);
  PERFORM pg_temp.ok(n = 0, 'no second wake');
  PERFORM pg_temp.ok(NOT group_feed.quest_remind_due(at1400), 'a time is never said late');
  -- The phone fetches it, and it is let go.
  r := group_feed.push_take(P, E);
  PERFORM pg_temp.ok(r->'items'->0->>'kind' = 'training', 'the phone fetches the reminder');

  -- A tick already made skips its reminder.
  PERFORM pg_temp.ok((group_feed.quest_ticked(P, today, 3)->>'ok')::boolean, 'the phone says three ticks today');
  PERFORM pg_temp.ok(group_feed.quest_ticked(P, today + 5, 1)->>'error' = 'bad', 'only today and the days just before');
  PERFORM pg_temp.ok(group_feed.quest_ticked(X, today, 1)->>'error' = 'nokey', 'only with a known key');
  PERFORM pg_temp.ok(NOT group_feed.quest_remind_due(at2010), 'the 3rd is ticked already: no reminder at 20:00');
  PERFORM group_feed.quest_ticked(P, today, 2);
  PERFORM pg_temp.ok(group_feed.quest_remind_due(at2010), 'unticked again: the 3rd is due');

  -- Changing the times: a time moved later is said again when it comes.
  PERFORM group_feed.quest_ticked(P, today, 1);
  PERFORM group_feed.quest_remind_set(P, true, '{0,1,2,3,4,5,6}', '{08:00,13:20,20:00}', tz);
  PERFORM pg_temp.ok(group_feed.quest_remind_due(at1325), 'the 2nd, moved to 13:20, is said at 13:25');

  -- Switched off, or not a reminder day: nothing.
  PERFORM group_feed.quest_remind_set(P, false, '{0,1,2,3,4,5,6}', '{08:00,13:00,20:00}', tz);
  PERFORM pg_temp.ok(NOT group_feed.quest_remind_due(at1305), 'Remind me off: nothing');
  PERFORM group_feed.quest_remind_set(P, true, (SELECT array_agg(d) FROM generate_series(0, 6) d WHERE d <> extract(dow FROM today)::int), '{08:00,13:00,20:00}', tz);
  PERFORM pg_temp.ok(NOT group_feed.quest_remind_due(at1305), 'not a reminder day: nothing');

  -- The phone's own clock decides: 13:05 in Athens is 11:05 in London, where nothing is due.
  PERFORM group_feed.quest_remind_set(P, true, '{0,1,2,3,4,5,6}', '{08:00,13:00,20:00}', 'Europe/London');
  PERFORM pg_temp.ok(NOT group_feed.quest_remind_due(at1305), 'times are on the phone''s own clock');

  -- Daniel's own phone keeps a push address and reminders; his computer's key does not.
  PERFORM pg_temp.ok(group_feed.push_sub(repeat('f', 64), 'https://web.push.apple.com/daniel-computer', '{}')->>'error' = 'nokey', 'not the guide key itself');
  PERFORM group_feed.phone_key(repeat('f', 64), repeat('6', 64));
  PERFORM pg_temp.ok((group_feed.push_sub(repeat('6', 64), 'https://web.push.apple.com/daniel-phone', '{}')->>'on')::boolean, 'Daniel''s phone keeps a push address');
  PERFORM pg_temp.ok((group_feed.quest_remind_set(repeat('6', 64), true, '{0,1,2,3,4,5,6}', '{13:00}', tz)->>'ok')::boolean, 'and its reminders');
  PERFORM pg_temp.ok(EXISTS (SELECT 1 FROM group_feed.quest_remind_run(at1305) x WHERE x.endpoint = 'https://web.push.apple.com/daniel-phone'), 'Daniel''s phone is woken');
  r := group_feed.push_take(repeat('6', 64), 'https://web.push.apple.com/daniel-phone');
  PERFORM pg_temp.ok(r->'items'->0->>'kind' = 'training', 'Daniel''s phone fetches its reminder');
  PERFORM pg_temp.ok((group_feed.push_state(repeat('6', 64), 'https://web.push.apple.com/daniel-phone')->>'on')::boolean, 'and its alerts show as on');
  -- Group Circle's alerts on Daniel's phone too (29 Nov 2026), with its own switches.
  PERFORM pg_temp.ok(group_feed.push_sub(repeat('6', 64), 'https://web.push.apple.com/daniel-phone', '{news,feed,report,due}')->'kinds' = '["feed","news","report"]',
    'Daniel''s phone keeps its own switches (a student''s "due" is not one of them)');
  PERFORM pg_temp.ok(group_feed.push_state(repeat('6', 64), 'https://web.push.apple.com/daniel-phone')->'kinds' = '["feed","news","report"]', 'and shows them');
  UPDATE group_feed.guide_push_subs SET last_at = now() - interval '1 minute', waiting = '[]' WHERE key_hash = repeat('6', 64);
  INSERT INTO group_feed.posts (group_code, tab, kind, guide_name, body) VALUES (NULL, 'news', 'announcement', 'Daniel', 'A word for everyone');
  INSERT INTO group_feed.posts (group_code, tab, kind, student_id, body)
    SELECT m.group_code, 'feed', 'post', m.student_id, 'My first post' FROM group_feed.members m LIMIT 1;
  PERFORM pg_temp.ok(EXISTS (SELECT 1 FROM group_feed.push_run(true) x WHERE x.endpoint = 'https://web.push.apple.com/daniel-phone'), 'a new announcement and a Circle post wake Daniel''s phone');
  r := group_feed.push_take(repeat('6', 64), 'https://web.push.apple.com/daniel-phone');
  PERFORM pg_temp.ok(EXISTS (SELECT 1 FROM jsonb_array_elements(r->'items') i WHERE i->>'kind' = 'news' AND i->>'text' = 'A word for everyone')
    AND EXISTS (SELECT 1 FROM jsonb_array_elements(r->'items') i WHERE i->>'kind' = 'feed' AND i->>'text' = 'My first post'), 'it fetches both, as a student''s phone would');
  PERFORM group_feed.push_sub(repeat('6', 64), 'https://web.push.apple.com/daniel-phone', '{report}');
  UPDATE group_feed.guide_push_subs SET last_at = now() - interval '1 minute' WHERE key_hash = repeat('6', 64);
  PERFORM pg_temp.ok(NOT EXISTS (SELECT 1 FROM group_feed.push_run(true) x WHERE x.endpoint = 'https://web.push.apple.com/daniel-phone'), 'with those switches off, nothing wakes it');
  PERFORM group_feed.phone_key(repeat('f', 64), NULL);
  PERFORM pg_temp.ok(NOT EXISTS (SELECT 1 FROM group_feed.all_push_subs WHERE key_hash = repeat('6', 64)) AND NOT EXISTS (SELECT 1 FROM group_feed.quest_reminders WHERE key_hash = repeat('6', 64)),
    'his phone switched off: its address and reminders go with it');

  -- A phone with no alerts switched on is never woken.
  PERFORM group_feed.quest_remind_set(P, true, '{0,1,2,3,4,5,6}', '{08:00,13:00,20:00}', tz);
  DELETE FROM group_feed.push_subs WHERE id = s;
  PERFORM pg_temp.ok(NOT group_feed.quest_remind_due(at1305), 'no alerts on this phone: nothing to wake');
  -- A student's phone switched off takes its address and reminders with it.
  PERFORM group_feed.push_sub(P, E, '{news}');
  PERFORM group_feed.phone_key(A, NULL);
  PERFORM pg_temp.ok(NOT EXISTS (SELECT 1 FROM group_feed.push_subs WHERE key_hash = P) AND NOT EXISTS (SELECT 1 FROM group_feed.quest_reminders WHERE key_hash = P), 'a phone switched off: nothing of it is kept');
END $$;
