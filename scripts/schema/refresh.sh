#!/bin/sh
# Refresh supabase/schema.sql: a read-only snapshot of production's public schema
# (tables, views, functions, policies and grants, no data). For reading only;
# never apply it. Run after every migration push (AGENTS.md, "Ship in this order").
set -e
cd "$(dirname "$0")/../.."
tmp=$(mktemp)
supabase db dump --remote --schema public -f "$tmp" >/dev/null
{
  echo "-- Reference snapshot of production's public schema. READ-ONLY: never apply this file."
  echo "-- Source of truth is supabase/migrations/. Refresh with scripts/schema/refresh.sh"
  echo "-- after each migration push. Generated $(date -u +%Y-%m-%dT%H:%MZ)."
  echo
  cat "$tmp"
} > supabase/schema.sql
rm -f "$tmp"
echo "supabase/schema.sql: $(wc -l < supabase/schema.sql | tr -d ' ') lines"
