#!/usr/bin/env python3
"""Monthly Discogs step of the artist map, run by hand from the owner's Mac.

data.discogs.com blocks GitHub's runners (a Cloudflare challenge), so this step can't run
in Actions. Run it after the 1st of each month, when Discogs publishes new dumps:

    python3 scripts/artist-map/monthly-from-mac.py

It takes the production secret key from the Supabase CLI login (`supabase login` must be
current) and hands it to the pipeline without printing it or writing it anywhere. It streams
the dumps (~12 GB, ~20 minutes). Set DISCOGS_DIR to use already-downloaded files instead.
Results: `select * from artist_map_runs order by at desc limit 1`.
"""
import json
import os
import subprocess
import sys

REPO = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PROJECT = 'ydjsuchsmylgwegotwhq'

raw = subprocess.run(['supabase', 'projects', 'api-keys', '--project-ref', PROJECT, '--reveal', '-o', 'json'],
                     cwd=REPO, capture_output=True, text=True).stdout
try:
    keys = json.loads(raw[raw.index('['):])
    key = next(k['api_key'] for k in keys if k.get('type') == 'secret')
except (ValueError, StopIteration, KeyError):
    sys.exit("Couldn't get the secret key from the Supabase CLI. Run `supabase login` and try again.")
if not key.startswith('sb_secret_') or any(c in key for c in '·*•'):
    sys.exit('The Supabase CLI returned a masked key. Update the CLI (it needs `api-keys --reveal`).')

env = dict(os.environ, SUPABASE_SERVICE_ROLE_KEY=key)
env.pop('SUPABASE_URL', None)  # production, from web/.env.production
sys.exit(subprocess.run(['node', '--no-warnings', '--max-old-space-size=4096', 'scripts/artist-map/run.ts', 'monthly'],
                        cwd=REPO, env=env).returncode)
