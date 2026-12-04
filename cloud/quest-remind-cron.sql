-- The every-minute check for Training Reminders (quest-remind.sql). Run after it, on the Sovran cloud only (it needs
-- the pg_cron and pg_net extensions, which a throwaway test database doesn't have). Safe to run again.
--
-- Each minute the database asks itself whether any student's time has just come (quest_remind_due, which changes
-- nothing). Only then does it call the web function group-feed, which sends the alerts: a quiet day costs no calls.
-- remind_tick only sends what is due, to the phones it is due for, once. The call carries the private key kept in the
-- Vault as quest_remind_tick_key (audit S5, 2026-12), and the web function checks it against that same Vault entry, so
-- nobody else can make the function work. The key is made inside the database and never written here or shown:
--   SELECT vault.create_secret('sovran_' || encode(extensions.gen_random_bytes(32), 'hex'), 'quest_remind_tick_key');
-- Until the Vault has the key, the call carries the old public word, which the function takes only while there is none.
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'quest-reminders';
SELECT cron.schedule('quest-reminders', '* * * * *', $job$
  SELECT net.http_post(
    url := 'https://lpqzqnmwsxnojvpcqwiy.supabase.co/functions/v1/group-feed',
    headers := jsonb_build_object('Content-Type', 'application/json', 'Authorization', 'Bearer ' || coalesce(
      (SELECT decrypted_secret FROM vault.decrypted_secrets WHERE name = 'quest_remind_tick_key'),
      'sovran_every_minute_reminders_tick')),
    body := '{"action": "remind_tick"}'::jsonb)
  WHERE group_feed.quest_remind_due()
$job$);
