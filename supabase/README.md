# Supabase migrations

## Automatic deployment

The GitHub Actions workflow in `.github/workflows/supabase-migrations.yml` applies pending migrations to the linked Supabase project after migration files are pushed to `master`. It can also be started manually from the repository's **Actions** tab.

Add these repository secrets under **Settings → Secrets and variables → Actions**:

- `SUPABASE_ACCESS_TOKEN`: a Supabase personal access token with access to this project.
- `SUPABASE_DB_PASSWORD`: the database password for this project.
- `SUPABASE_PROJECT_ID`: the project reference from the Supabase dashboard URL (`supabase.com/dashboard/project/<project-ref>`).

## Add a database change

Create a new timestamped SQL file in `supabase/migrations/`, for example:

```bash
npx supabase migration new add_some_change
```

Put the SQL change in that file, review it, then commit and push it to `master`. The workflow runs `supabase db push` and applies migrations not yet recorded by the remote project, in timestamp order.

Once this workflow is in use, make schema changes through migration files. Changes made directly to the hosted database dashboard are not captured automatically and can put migration history out of sync.

## Existing migration history

This repository already contains migrations. Before the first production run, verify that the remote database's schema and `supabase_migrations.schema_migrations` history match those files. If the SQL changes were already applied manually, reconcile the migration history with `supabase migration repair` only after verifying each migration's effects are present. If the remote database does not contain these changes, the workflow will apply them normally. A mismatch can make the first run fail and should be resolved before retrying.
