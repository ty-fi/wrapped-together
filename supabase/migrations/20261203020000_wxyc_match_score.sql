-- Fuzzy WXYC matching: keep how confident each match was (1 = exact after
-- normalising, lower = fuzzy) so loose matches can be audited.
alter table public.artist_wxyc add column match_score real check (match_score between 0 and 1);
