# React + TypeScript + Vite

This template provides a minimal setup to get React working in Vite with HMR and some ESLint rules.

## Backend (SQLite)

The backend stores data in a local SQLite file `backend/M4I.db`. The app uses `SQLModel.metadata.create_all` (no Alembic), so schema changes are applied only to **fresh** databases — existing `.db` files keep their old shape (phantom columns, stale link-table names, looser NULL constraints).

**After pulling schema-changing commits, delete `backend/M4I.db` before the next run.** The FastAPI lifespan will recreate the schema and reseed the starter data automatically.

The `backend/consolidation` PR is one such schema-changing commit — it renames the link tables (`recipe_ingredient` → `recipeingredientlink`, `recipe_instruction` → `recipeinstructionlink`), tightens several FK columns to NOT NULL, and drops several phantom columns. A pre-existing `M4I.db` will not be migrated; delete it before running.

The `backend/recipe-database-formatting-and-seeding` branch is another such schema-changing commit. Most notably, `Ingredient.qualifiers` changed from a plain-TEXT scalar string to a **JSON-encoded `list[str]`** column (DD-18); it also restructures the recipe-ingredient junction to a surrogate `id` primary key (unique on `(recipe_id, ingredient_id, order)`). Because `create_all` never alters an existing column, old rows keep plain-string `qualifiers` values that are not valid JSON and fail to deserialize on read. A pre-existing `M4I.db` **must be deleted and recreated** — a plain `create_all` run is not enough.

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
