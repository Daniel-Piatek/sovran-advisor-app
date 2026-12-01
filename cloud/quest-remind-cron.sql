-- The every-minute check for Training Reminders (quest-remind.sql). Run after it, on the Sovran cloud only (it needs
-- the pg_cron and pg_net extensions, which a throwaway test database doesn't have). Safe to run again.
--
-- Each minute the database asks itself whether any student's time has just come (quest_remind_due, which changes
-- nothing). Only then does it call the web function group-feed, which sends the alerts: a quiet day costs no calls.
-- The call carries no secret: remind_tick only sends what is due, to the phones it is due for, once.
CREATE EXTENSION IF NOT EXISTS pg_cron;
CREATE EXTENSION IF NOT EXISTS pg_net;

SELECT cron.unschedule(jobid) FROM cron.job WHERE jobname = 'quest-reminders';
SELECT cron.schedule('quest-reminders', '* * * * *', $job$
  SELECT net.http_post(
    url := 'https://lpqzqnmwsxnojvpcqwiy.supabase.co/functions/v1/group-feed',
    headers := '{"Content-Type": "application/json", "Authorization": "Bearer sovran_every_minute_reminders_tick"}'::jsonb,
    body := '{"action": "remind_tick"}'::jsonb)
  WHERE group_feed.quest_remind_due()
$job$);
