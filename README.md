# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

## Backend (SQLite)

The backend stores data in a local SQLite file `backend/M4I.db`. The app uses `SQLModel.metadata.create_all` (no Alembic), so schema changes are applied only to **fresh** databases — existing `.db` files keep their old shape (phantom columns, stale link-table names, looser NULL constraints).

### Backups

Before pulling any schema-changing commit or running any data migration, back up the live database first:

1. Stop the backend — or, if it must stay running, use SQLite's online backup instead of a plain copy:

   ```sh
   sqlite3 backend/M4I.db ".backup backend/M4I.db.bak"
   ```

   A plain `cp` of a live SQLite file can catch a mid-transaction state or miss the WAL sidecar files (`M4I.db-wal`/`M4I.db-shm`); `.backup` produces a consistent snapshot even while the app is running.

2. Open the `.bak` file once to confirm it restores before trusting it:

   ```sh
   sqlite3 backend/M4I.db.bak ".tables"
   ```

   It should list the expected tables (`ingredient`, `pantryitem`, `product`, `recipe`, …). An empty or erroring result means the backup is not usable.

> **No `sqlite3` CLI installed?** The same online backup works through Python's built-in `sqlite3` module, e.g. via the backend venv: `backend/.venv/bin/python -c "import sqlite3; src = sqlite3.connect('backend/M4I.db'); dst = sqlite3.connect('backend/M4I.db.bak'); src.backup(dst); dst.close(); src.close()"` — then verify with a `SELECT name FROM sqlite_master WHERE type='table'` query against the `.bak` file instead of `.tables`.

### Schema changes: additive-only (delete-and-reseed is retired)

The database may hold real household data (Phase 1 shipped 2026-07-24), so **delete-and-reseed is retired**. From this point forward, schema changes must be:

- **additive-only** — new nullable columns and new tables, which `SQLModel.metadata.create_all` applies safely to an existing file — plus
- **value-normalizing data migrations** where validation tightens (the unit-conversion plan's Step 2/3 migration work — `backend/scripts/migrate_unit_strings.py` — is the first example). After pulling a commit that tightens unit validation, run `cd backend && .venv/bin/python scripts/migrate_unit_strings.py` (after the Backups procedure above) **before** starting the backend — unmigrated legacy values in enum-typed columns fail on read.

Always run the Backups procedure above before pulling a schema-changing commit or running a migration.

> **Note:** if you maintain a personal `~/.claude/CLAUDE.md` with Meals4IRL-specific instructions that still say to delete `backend/M4I.db`, update that file to match — it is outside this repo and cannot be changed from here.

#### Historical examples (pre-Phase 1; delete-and-reseed era)

The two examples below predate Phase 1's ship (2026-07-24) and real household data — delete-and-reseed was the standard procedure at the time. They are kept as historical context only; the procedure they describe no longer applies.

- *(Historical)* The `backend/consolidation` PR is one such schema-changing commit — it renames the link tables (`recipe_ingredient` → `recipeingredientlink`, `recipe_instruction` → `recipeinstructionlink`), tightens several FK columns to NOT NULL, and drops several phantom columns. A pre-existing `M4I.db` will not be migrated; at the time, the instruction was to delete it before running.

- *(Historical)* The `backend/recipe-database-formatting-and-seeding` branch is another such schema-changing commit. Most notably, `Ingredient.qualifiers` changed from a plain-TEXT scalar string to a **JSON-encoded `list[str]`** column (DD-18); it also restructures the recipe-ingredient junction to a surrogate `id` primary key (unique on `(recipe_id, ingredient_id, order)`). Because `create_all` never alters an existing column, old rows keep plain-string `qualifiers` values that are not valid JSON and fail to deserialize on read. At the time, the instruction was that a pre-existing `M4I.db` **must be deleted and recreated** — a plain `create_all` run was not enough.

## Vite plugins

Currently, two official plugins are available:

- [@vitejs/plugin-react](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react) uses [Babel](https://babeljs.io/) for Fast Refresh
- [@vitejs/plugin-react-swc](https://github.com/vitejs/vite-plugin-react/blob/main/packages/plugin-react-swc) uses [SWC](https://swc.rs/) for Fast Refresh

## Expanding the ESLint configuration

If you are developing a production application, we recommend updating the configuration to enable type-aware lint rules:

```js
export default tseslint.config({
  extends: [
    // Remove ...tseslint.configs.recommended and replace with this
    ...tseslint.configs.recommendedTypeChecked,
    // Alternatively, use this for stricter rules
    ...tseslint.configs.strictTypeChecked,
    // Optionally, add this for stylistic rules
    ...tseslint.configs.stylisticTypeChecked,
  ],
  languageOptions: {
    // other options...
    parserOptions: {
      project: ['./tsconfig.node.json', './tsconfig.app.json'],
      tsconfigRootDir: import.meta.dirname,
    },
  },
})
```

You can also install [eslint-plugin-react-x](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-x) and [eslint-plugin-react-dom](https://github.com/Rel1cx/eslint-react/tree/main/packages/plugins/eslint-plugin-react-dom) for React-specific lint rules:

```js
// eslint.config.js
import reactX from 'eslint-plugin-react-x'
import reactDom from 'eslint-plugin-react-dom'

export default tseslint.config({
  plugins: {
    // Add the react-x and react-dom plugins
    'react-x': reactX,
    'react-dom': reactDom,
  },
  rules: {
    // other rules...
    // Enable its recommended typescript rules
    ...reactX.configs['recommended-typescript'].rules,
    ...reactDom.configs.recommended.rules,
  },
})
```
