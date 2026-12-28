# Migrations do Supabase

Toda migration nova em `supabase/migrations/` que chegar na branch `master` é aplicada automaticamente no banco remoto pelo workflow `.github/workflows/supabase-migrations.yml` (`supabase db push`).

## Secrets necessários no GitHub
Settings → Secrets and variables → Actions:
- `SUPABASE_ACCESS_TOKEN` — token da conta (Supabase → Account → Access Tokens)
- `SUPABASE_DB_PASSWORD` — senha do banco do projeto
- `SUPABASE_PROJECT_ID` — ref do projeto (Project Settings → General)

## Criando uma migration
```bash
supabase migration new nome_da_mudanca
```
Edite o SQL gerado, faça commit e push na `master`. Nunca edite uma migration já aplicada; crie outra.
