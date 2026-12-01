-- REVIEW ONLY. Run on the Supabase TEST project first; production only after owner approval.
-- Cancels unpaid, unreported self-checkout orders whose 60-minute hold has passed, every 5 minutes.
-- create/lookup also run the same check, so a missed schedule only delays the status change.
create extension if not exists pg_cron;
select cron.schedule('wj-checkout-expire','*/5 * * * *',$$select private.checkout_expire_due()$$);
