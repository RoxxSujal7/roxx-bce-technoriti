-- Forward-only migration: shift festival month label from January 2027 to February 2027
-- Safe to re-run (idempotent). Does not modify historical applied migrations.

UPDATE public.competitions
SET event_date = REPLACE(event_date, 'January 2027', 'February 2027')
WHERE event_date LIKE '%January 2027%';

UPDATE public.competitions
SET event_date = REPLACE(event_date, 'Jan 2027', 'Feb 2027')
WHERE event_date LIKE '%Jan 2027%';
