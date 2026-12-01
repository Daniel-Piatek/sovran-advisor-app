-- Training Reminders (2026-11-28, the owner's design, screen 6 of the phone sketch): go Sovran reminds a student to do
-- their STOP Training at the times they pick (3 to begin with, up to 5), on the days they pick (Monday to Friday to
-- begin with). Run after group-push.sql (and again whenever that is run again: this file takes over its push_sub, push_take, push_run,
-- push_result and push_state). Safe to
-- run again. The every-minute check is in quest-remind-cron.sql.
--
-- How it goes:
--   1. On go Sovran's Training Reminders screen the student picks days and times; the phone keeps them here with its
--      own key and its time zone (quest_remind_set). A tick for STOP Training on the phone is said here too
--      (quest_ticked), so a time already ticked is not reminded.
--   2. Every minute the database asks quest_remind_due() whether any time has just come. Only then does it call the
--      web function group-feed (action remind_tick), which runs quest_remind_run(): the reminder joins `waiting` of
--      that phone's alerts (group-push.sql) and the phone is woken with an empty message, as for every alert.
--   3. The phone fetches it with its own key (push_take) and shows "Sovran Quest · Time for your STOP Training ·
--      2nd of 3 today". A tap opens Every day on today.
-- A time is said once, within 20 minutes after it comes, and never later (a phone switched off all morning gets no
-- pile of old reminders).

CREATE TABLE IF NOT EXISTS group_feed.quest_reminders (
  key_hash text PRIMARY KEY,                                   -- the phone's own key (or Daniel's guide key)
  remind   boolean NOT NULL DEFAULT true,                      -- the Remind me switch
  days     int[] NOT NULL DEFAULT '{1,2,3,4,5}',               -- 0 Sunday to 6 Saturday
  times    text[] NOT NULL DEFAULT '{08:00,13:00,20:00}',      -- 'HH:MM' on the phone's clock, 1st to 5th training
  tz       text NOT NULL DEFAULT 'Europe/Athens',              -- the phone's time zone
  ticked   jsonb NOT NULL DEFAULT '{}',                        -- {"2026-11-25": 2}: STOP Training ticked that many times
  said     jsonb NOT NULL DEFAULT '{}',                        -- {"2026-11-25": [1, 2]}: the times already reminded
  set_at   timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE group_feed.quest_reminders ENABLE ROW LEVEL SECURITY; -- no policies: only the function's owner role gets in

-- Daniel's own phone (a guide key made for a phone, group_feed.guides.phone_of) may keep a push address too, so he gets
-- the reminders as a student does. push_subs is tied to students' phone keys (group_feed.phone_keys), so his is kept
-- beside it in guide_push_subs, with ids from the same sequence (an id names one address in either table). It goes
-- when his phone key is switched off or replaced. Nothing in push_subs changes.
-- Since 29 Nov 2026 (the owner: "have mine mirror the students' experience... including Group Circle alerts") his
-- phone also gets Group Circle's alerts, with switches of its own (kinds): what a student gets (news: a new
-- announcement, his own included, as students see it; feed: a new post in the Circle) and what he gets on his computer
-- as the guide (reply, report, claude, flag; group-alerts.sql). push_run below looks at his phone too.
CREATE TABLE IF NOT EXISTS group_feed.guide_push_subs (
  id        bigint PRIMARY KEY DEFAULT nextval('group_feed.push_subs_id_seq'),
  key_hash  text NOT NULL REFERENCES group_feed.guides(key_hash) ON DELETE CASCADE,
  endpoint  text NOT NULL UNIQUE CHECK (length(endpoint) <= 1000),
  waiting   jsonb NOT NULL DEFAULT '[]',
  fails     int NOT NULL DEFAULT 0,
  made_at   timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE group_feed.guide_push_subs ENABLE ROW LEVEL SECURITY; -- no policies: only the function's owner role gets in
ALTER TABLE group_feed.guide_push_subs ADD COLUMN IF NOT EXISTS kinds text[] NOT NULL DEFAULT '{news,feed,reply,report,claude,flag}';
ALTER TABLE group_feed.guide_push_subs ADD COLUMN IF NOT EXISTS last_at timestamptz NOT NULL DEFAULT now(); -- as in push_subs

-- The switches Daniel's phone can have.
CREATE OR REPLACE FUNCTION group_feed.guide_push_kinds(p text[]) RETURNS text[] LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(array_agg(DISTINCT k ORDER BY k), '{}') FROM unnest(p) k WHERE k IN ('news', 'feed', 'reply', 'report', 'claude', 'flag') $$;

-- What is new for Daniel's phone: his computer's alerts as the guide (group_feed.alerts), and, as a student's phone
-- gets them, every new announcement and every new post in a Circle, in all his groups.
CREATE OR REPLACE FUNCTION group_feed.guide_alerts(p_key_hash text, p_since timestamptz) RETURNS jsonb
LANGUAGE plpgsql STABLE AS $$
DECLARE r jsonb := group_feed.alerts(p_key_hash, p_since); since timestamptz; items jsonb;
BEGIN
  IF r ? 'error' OR NOT group_feed.guide_phone(p_key_hash) THEN RETURN r; END IF;
  since := greatest(coalesce(p_since, now()), now() - interval '7 days');
  SELECT coalesce(jsonb_agg(x ORDER BY (x->>'at') DESC), '[]') INTO items FROM (
    SELECT x FROM (
      SELECT jsonb_array_elements(r->'items') x
      UNION ALL
      SELECT jsonb_build_object('kind', CASE WHEN p.tab = 'news' THEN 'news' ELSE 'feed' END, 'post', p.id, 'tab', p.tab, 'group', p.group_code,
        'post_kind', p.kind, 'author', group_feed.author_name(p.student_id, p.guide_name),
        'text', left(p.body, 160), 'pictures', cardinality(p.pictures), 'at', p.created_at)
        FROM group_feed.posts p
        WHERE p.created_at > since AND p.deleted_at IS NULL AND p.hidden_at IS NULL
          AND (p.tab = 'news' OR p.student_id IS NOT NULL)
    ) a ORDER BY (x->>'at') DESC LIMIT 30) b;
  RETURN jsonb_build_object('now', r->'now', 'items', items);
END $$;

-- Every push address, a student's phone or Daniel's.
CREATE OR REPLACE VIEW group_feed.all_push_subs AS
  SELECT id, key_hash, endpoint, waiting FROM group_feed.push_subs
  UNION ALL SELECT id, key_hash, endpoint, waiting FROM group_feed.guide_push_subs;

CREATE OR REPLACE FUNCTION group_feed.guide_phone(p_key_hash text) RETURNS boolean LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM group_feed.guides g WHERE g.key_hash = p_key_hash AND g.phone_of IS NOT NULL) $$;

-- A phone's reminders go with its key.
CREATE OR REPLACE FUNCTION group_feed.quest_remind_gone() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM group_feed.quest_reminders WHERE key_hash = OLD.key_hash;
  RETURN OLD;
END $$;
CREATE OR REPLACE TRIGGER quest_remind_gone AFTER DELETE ON group_feed.phone_keys FOR EACH ROW EXECUTE FUNCTION group_feed.quest_remind_gone();
CREATE OR REPLACE TRIGGER quest_remind_gone AFTER DELETE ON group_feed.guides FOR EACH ROW EXECUTE FUNCTION group_feed.quest_remind_gone();

-- As in group-push.sql, and Daniel's phone's address in guide_push_subs.
CREATE OR REPLACE FUNCTION group_feed.push_sub(p_key_hash text, p_endpoint text, p_kinds text[], p_old text DEFAULT NULL) RETURNS jsonb
LANGUAGE plpgsql AS $$
BEGIN
  IF group_feed.guide_phone(p_key_hash) THEN
    IF p_old IS NOT NULL AND p_old IS DISTINCT FROM p_endpoint THEN
      DELETE FROM group_feed.guide_push_subs WHERE key_hash = p_key_hash AND endpoint = p_old;
    END IF;
    IF p_endpoint IS NULL THEN RETURN jsonb_build_object('on', false); END IF;
    IF NOT group_feed.push_endpoint_ok(p_endpoint) THEN RETURN jsonb_build_object('error', 'bad'); END IF;
    DELETE FROM group_feed.push_subs WHERE endpoint = p_endpoint;
    INSERT INTO group_feed.guide_push_subs (key_hash, endpoint, kinds) VALUES (p_key_hash, p_endpoint, group_feed.guide_push_kinds(coalesce(p_kinds, '{}')))
      ON CONFLICT (endpoint) DO UPDATE SET key_hash = EXCLUDED.key_hash, kinds = EXCLUDED.kinds, fails = 0;
    DELETE FROM group_feed.guide_push_subs WHERE key_hash = p_key_hash AND endpoint <> p_endpoint; -- one phone, one address
    RETURN jsonb_build_object('on', true, 'kinds', to_jsonb(group_feed.guide_push_kinds(coalesce(p_kinds, '{}'))));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM group_feed.phone_keys pk WHERE pk.key_hash = p_key_hash) OR group_feed.who(p_key_hash) IS NULL THEN
    RETURN jsonb_build_object('error', 'nokey');
  END IF;
  IF p_old IS NOT NULL AND p_old IS DISTINCT FROM p_endpoint THEN
    DELETE FROM group_feed.push_subs WHERE key_hash = p_key_hash AND endpoint = p_old;
  END IF;
  IF p_endpoint IS NULL THEN RETURN jsonb_build_object('on', false); END IF;
  IF NOT group_feed.push_endpoint_ok(p_endpoint) THEN RETURN jsonb_build_object('error', 'bad'); END IF;
  DELETE FROM group_feed.guide_push_subs WHERE endpoint = p_endpoint;
  INSERT INTO group_feed.push_subs (key_hash, endpoint, kinds) VALUES (p_key_hash, p_endpoint, group_feed.push_kinds(p_kinds))
    ON CONFLICT (endpoint) DO UPDATE SET key_hash = EXCLUDED.key_hash, kinds = EXCLUDED.kinds, fails = 0;
  DELETE FROM group_feed.push_subs WHERE key_hash = p_key_hash AND endpoint <> p_endpoint; -- one phone, one address
  RETURN jsonb_build_object('on', true, 'kinds', to_jsonb(group_feed.push_kinds(p_kinds)));
END $$;

-- As in group-push.sql, reading either table.
CREATE OR REPLACE FUNCTION group_feed.push_take(p_key_hash text, p_endpoint text) RETURNS jsonb
LANGUAGE plpgsql AS $$
DECLARE got jsonb;
BEGIN
  IF group_feed.who(p_key_hash) IS NULL THEN RETURN jsonb_build_object('error', 'nokey'); END IF;
  IF group_feed.guide_phone(p_key_hash) THEN
    SELECT waiting INTO got FROM group_feed.guide_push_subs WHERE key_hash = p_key_hash AND endpoint = p_endpoint FOR UPDATE;
    UPDATE group_feed.guide_push_subs SET waiting = '[]' WHERE key_hash = p_key_hash AND endpoint = p_endpoint;
  ELSE
    SELECT waiting INTO got FROM group_feed.push_subs WHERE key_hash = p_key_hash AND endpoint = p_endpoint FOR UPDATE;
    UPDATE group_feed.push_subs SET waiting = '[]' WHERE key_hash = p_key_hash AND endpoint = p_endpoint;
  END IF;
  RETURN jsonb_build_object('items', (SELECT coalesce(jsonb_agg(w ORDER BY w->>'at' DESC), '[]') FROM jsonb_array_elements(coalesce(got, '[]')) w));
END $$;

CREATE OR REPLACE FUNCTION group_feed.push_result(p_sub bigint, p_gone boolean) RETURNS void
LANGUAGE plpgsql AS $$
BEGIN
  IF p_gone IS NULL THEN
    UPDATE group_feed.push_subs SET fails = 0 WHERE id = p_sub;
    UPDATE group_feed.guide_push_subs SET fails = 0 WHERE id = p_sub;
    RETURN;
  END IF;
  DELETE FROM group_feed.push_subs WHERE id = p_sub AND (p_gone OR fails >= 19);
  UPDATE group_feed.push_subs SET fails = fails + 1 WHERE id = p_sub;
  DELETE FROM group_feed.guide_push_subs WHERE id = p_sub AND (p_gone OR fails >= 19);
  UPDATE group_feed.guide_push_subs SET fails = fails + 1 WHERE id = p_sub;
END $$;

CREATE OR REPLACE FUNCTION group_feed.push_state(p_key_hash text, p_endpoint text) RETURNS jsonb LANGUAGE sql STABLE AS $$
  SELECT CASE WHEN group_feed.who(p_key_hash) IS NULL THEN jsonb_build_object('error', 'nokey')
    WHEN group_feed.guide_phone(p_key_hash) THEN (SELECT jsonb_build_object('on', g.id IS NOT NULL,
      'kinds', to_jsonb(coalesce(g.kinds, '{news,feed,reply,report,claude,flag}'::text[])))
      FROM (SELECT 1) one LEFT JOIN group_feed.guide_push_subs g ON g.key_hash = p_key_hash AND g.endpoint = p_endpoint)
    ELSE jsonb_build_object('on', s.id IS NOT NULL, 'kinds', to_jsonb(coalesce(s.kinds, '{news,reply,due,answer}'::text[]))) END
  FROM (SELECT 1) one LEFT JOIN group_feed.push_subs s ON s.key_hash = p_key_hash AND s.endpoint = p_endpoint $$;

-- As in group-push.sql, and Daniel's phone (guide_alerts, his own switches).
CREATE OR REPLACE FUNCTION group_feed.push_run(p_force boolean) RETURNS TABLE (sub_id bigint, endpoint text)
LANGUAGE plpgsql AS $$
DECLARE s record; r jsonb; fresh jsonb; dues bigint[];
BEGIN
  IF NOT p_force AND EXISTS (SELECT 1 FROM group_feed.push_vapid v WHERE v.last_run > now() - interval '10 minutes') THEN RETURN; END IF;
  UPDATE group_feed.push_vapid SET last_run = now();
  FOR s IN SELECT * FROM group_feed.push_subs FOR UPDATE SKIP LOCKED LOOP
    r := group_feed.alerts(s.key_hash, s.last_at);
    IF r ? 'error' THEN CONTINUE; END IF;
    SELECT coalesce(jsonb_agg(x ORDER BY x->>'at'), '[]'),
           coalesce(array_agg((x->>'post')::bigint) FILTER (WHERE x->>'kind' = 'due'), '{}')
      INTO fresh, dues
      FROM jsonb_array_elements(r->'items') x
      WHERE x->>'kind' = ANY (s.kinds)
        AND (x->>'kind' <> 'due' OR ((x->>'due_on')::date = current_date + 1 AND NOT (x->>'post')::bigint = ANY (s.due_said)));
    UPDATE group_feed.push_subs SET last_at = (r->>'now')::timestamptz, due_said = (SELECT coalesce(array_agg(DISTINCT d), '{}') FROM unnest(due_said || dues) d),
      waiting = CASE WHEN jsonb_array_length(fresh) = 0 THEN waiting
                     ELSE (SELECT coalesce(jsonb_agg(w), '[]') FROM (SELECT w FROM jsonb_array_elements(waiting || fresh) WITH ORDINALITY t(w, n) ORDER BY n DESC LIMIT 10) z) END
      WHERE id = s.id;
    IF jsonb_array_length(fresh) > 0 THEN sub_id := s.id; endpoint := s.endpoint; RETURN NEXT; END IF;
  END LOOP;
  FOR s IN SELECT * FROM group_feed.guide_push_subs FOR UPDATE SKIP LOCKED LOOP
    r := group_feed.guide_alerts(s.key_hash, s.last_at);
    IF r ? 'error' THEN CONTINUE; END IF;
    SELECT coalesce(jsonb_agg(x ORDER BY x->>'at'), '[]') INTO fresh
      FROM jsonb_array_elements(r->'items') x WHERE x->>'kind' = ANY (s.kinds);
    UPDATE group_feed.guide_push_subs SET last_at = (r->>'now')::timestamptz,
      waiting = CASE WHEN jsonb_array_length(fresh) = 0 THEN waiting
                     ELSE (SELECT coalesce(jsonb_agg(w), '[]') FROM (SELECT w FROM jsonb_array_elements(waiting || fresh) WITH ORDINALITY t(w, n) ORDER BY n DESC LIMIT 10) z) END
      WHERE id = s.id;
    IF jsonb_array_length(fresh) > 0 THEN sub_id := s.id; endpoint := s.endpoint; RETURN NEXT; END IF;
  END LOOP;
END $$;

-- The days and times, checked: days 0 to 6, 1 to 5 times of the form HH:MM, a real time zone.
CREATE OR REPLACE FUNCTION group_feed.quest_remind_ok(p_days int[], p_times text[], p_tz text) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT p_days IS NOT NULL AND p_times IS NOT NULL AND p_tz IS NOT NULL
    AND cardinality(p_days) <= 7 AND NOT EXISTS (SELECT 1 FROM unnest(p_days) d WHERE d IS NULL OR d < 0 OR d > 6)
    AND cardinality(p_times) BETWEEN 1 AND 5 AND NOT EXISTS (SELECT 1 FROM unnest(p_times) t WHERE t IS NULL OR t !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
    AND EXISTS (SELECT 1 FROM pg_timezone_names WHERE name = p_tz) $$;

-- A phone keeps (or changes) its reminders. What was already said today is forgotten, so a time moved later is said
-- again when it comes (a time already gone is never said: see quest_remind_run).
CREATE OR REPLACE FUNCTION group_feed.quest_remind_set(p_key_hash text, p_remind boolean, p_days int[], p_times text[], p_tz text) RETURNS jsonb
LANGUAGE plpgsql AS $$
BEGIN
  IF group_feed.who(p_key_hash) IS NULL THEN RETURN jsonb_build_object('error', 'nokey'); END IF;
  IF p_remind IS NULL OR NOT group_feed.quest_remind_ok(p_days, p_times, p_tz) THEN RETURN jsonb_build_object('error', 'bad'); END IF;
  INSERT INTO group_feed.quest_reminders (key_hash, remind, days, times, tz)
    VALUES (p_key_hash, p_remind, (SELECT coalesce(array_agg(DISTINCT d ORDER BY d), '{}') FROM unnest(p_days) d), p_times, p_tz)
    ON CONFLICT (key_hash) DO UPDATE SET remind = EXCLUDED.remind, days = EXCLUDED.days, times = EXCLUDED.times, tz = EXCLUDED.tz,
      said = '{}', set_at = now();
  RETURN jsonb_build_object('ok', true, 'remind', p_remind, 'times', cardinality(p_times));
END $$;

-- The phone says how many times STOP Training is ticked on a day (today or the two before), so those are not reminded.
CREATE OR REPLACE FUNCTION group_feed.quest_ticked(p_key_hash text, p_day date, p_count int) RETURNS jsonb
LANGUAGE plpgsql AS $$
BEGIN
  IF group_feed.who(p_key_hash) IS NULL THEN RETURN jsonb_build_object('error', 'nokey'); END IF;
  IF p_day IS NULL OR p_count IS NULL OR p_count < 0 OR p_count > 5 OR p_day < current_date - 2 OR p_day > current_date + 1 THEN
    RETURN jsonb_build_object('error', 'bad');
  END IF;
  UPDATE group_feed.quest_reminders SET ticked = (SELECT coalesce(jsonb_object_agg(k, v), '{}') FROM jsonb_each(ticked) e(k, v) WHERE k::date >= current_date - 7)
    || jsonb_build_object(p_day::text, p_count) WHERE key_hash = p_key_hash;
  RETURN jsonb_build_object('ok', true);
END $$;

-- For one phone's reminders, at a moment: the times that have come in the last 20 minutes and are neither said nor
-- ticked yet. Their day is the day on the phone's own clock.
CREATE OR REPLACE FUNCTION group_feed.quest_remind_now(r group_feed.quest_reminders, p_at timestamptz) RETURNS TABLE (day date, n int)
LANGUAGE sql STABLE AS $$
  WITH here AS (SELECT (p_at AT TIME ZONE r.tz) AS local)
  SELECT here.local::date, t.n::int
  FROM here, unnest(r.times) WITH ORDINALITY t(hhmm, n)
  WHERE r.remind
    AND extract(dow FROM here.local)::int = ANY (r.days)
    AND here.local >= here.local::date + t.hhmm::time
    AND here.local < here.local::date + t.hhmm::time + interval '20 minutes'
    AND NOT coalesce(r.said -> (here.local::date)::text, '[]') @> to_jsonb(t.n::int)
    AND coalesce((r.ticked ->> (here.local::date)::text)::int, 0) < t.n $$;

-- Is any time due now? Asked every minute by the database itself (quest-remind-cron.sql); it changes nothing.
CREATE OR REPLACE FUNCTION group_feed.quest_remind_due(p_at timestamptz DEFAULT now()) RETURNS boolean
LANGUAGE sql STABLE AS $$
  SELECT EXISTS (SELECT 1 FROM group_feed.quest_reminders r, group_feed.quest_remind_now(r, p_at) x
    WHERE EXISTS (SELECT 1 FROM group_feed.all_push_subs s WHERE s.key_hash = r.key_hash)) $$;

-- A phone's waiting alerts with a reminder added: an older reminder not yet fetched gives way to it; at most 10.
CREATE OR REPLACE FUNCTION group_feed.quest_remind_add(p_waiting jsonb, p_item jsonb) RETURNS jsonb LANGUAGE sql IMMUTABLE AS $$
  SELECT coalesce(jsonb_agg(w), '[]') FROM (SELECT w FROM jsonb_array_elements(
    (SELECT coalesce(jsonb_agg(o), '[]') FROM jsonb_array_elements(p_waiting) o WHERE o->>'kind' <> 'training') || jsonb_build_array(p_item))
    WITH ORDINALITY t(w, n) ORDER BY n DESC LIMIT 10) z $$;

-- Puts each due reminder into its phone's `waiting` (one alert, for the latest time due) and marks the times said.
-- Returns the phones to wake. A key switched off gets nothing.
CREATE OR REPLACE FUNCTION group_feed.quest_remind_run(p_at timestamptz DEFAULT now()) RETURNS TABLE (sub_id bigint, endpoint text)
LANGUAGE plpgsql AS $$
DECLARE r group_feed.quest_reminders; d date; ns int[]; s record; item jsonb;
BEGIN
  FOR r IN SELECT * FROM group_feed.quest_reminders q WHERE q.remind FOR UPDATE SKIP LOCKED LOOP
    SELECT min(x.day), array_agg(x.n ORDER BY x.n) INTO d, ns FROM group_feed.quest_remind_now(r, p_at) x;
    IF ns IS NULL THEN CONTINUE; END IF;
    UPDATE group_feed.quest_reminders q SET said = (SELECT coalesce(jsonb_object_agg(k, v), '{}') FROM jsonb_each(q.said) e(k, v) WHERE k::date >= d - 7)
      || jsonb_build_object(d::text, coalesce(q.said -> d::text, '[]') || to_jsonb(ns)) WHERE q.key_hash = r.key_hash;
    IF group_feed.who(r.key_hash) IS NULL THEN CONTINUE; END IF;
    item := jsonb_build_object('kind', 'training', 'n', ns[cardinality(ns)], 'of', cardinality(r.times), 'day', d, 'at', p_at);
    FOR s IN SELECT ps.id, ps.endpoint FROM group_feed.all_push_subs ps WHERE ps.key_hash = r.key_hash LOOP
      UPDATE group_feed.push_subs ps SET waiting = group_feed.quest_remind_add(ps.waiting, item) WHERE ps.id = s.id;
      UPDATE group_feed.guide_push_subs ps SET waiting = group_feed.quest_remind_add(ps.waiting, item) WHERE ps.id = s.id;
      sub_id := s.id; endpoint := s.endpoint; RETURN NEXT;
    END LOOP;
  END LOOP;
END $$;

DO $$
DECLARE f text;
BEGIN
  FOREACH f IN ARRAY ARRAY['guide_phone(text)', 'guide_push_kinds(text[])', 'guide_alerts(text,timestamptz)', 'push_run(boolean)', 'quest_remind_gone()', 'push_sub(text,text,text[],text)', 'push_take(text,text)', 'push_result(bigint,boolean)', 'push_state(text,text)', 'quest_remind_add(jsonb,jsonb)', 'quest_remind_ok(int[],text[],text)', 'quest_remind_set(text,boolean,int[],text[],text)', 'quest_ticked(text,date,int)',
    'quest_remind_now(group_feed.quest_reminders,timestamptz)', 'quest_remind_due(timestamptz)', 'quest_remind_run(timestamptz)'] LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION group_feed.%s FROM PUBLIC', f);
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
      EXECUTE format('REVOKE ALL ON FUNCTION group_feed.%s FROM anon, authenticated', f);
    END IF;
  END LOOP;
END $$;
