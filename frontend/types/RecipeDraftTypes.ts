// Wire mirror of backend `RecipeDraftResponse` (backend/services/recipe_draft.py); spec: docs/recipe-format.md
// Nullable fields are `T | null`, not optional: the backend always serializes every key.
import type { IngredientLineUnit, TextSegment } from "@/types/MealPlanTypes";

export interface DraftMeasure {
  qty: number | null;
  qtyMax: number | null;
  unit: IngredientLineUnit | null;
  unitRaw: string | null;
}

// The catalog row a line fits once some of its words are set aside; it counts only when the user confirms it.
export interface DraftOffer {
  ingredientId: number;
  name: string;
  qualifiers: string[];
  modifiers: string | null;
  setAside: string[];
}

export interface DraftIngredientLine {
  raw: string;
  parsed: boolean;
  qty: number | null;
  qtyMax: number | null;
  qtyText: string | null;
  unit: IngredientLineUnit | null;
  unitRaw: string | null;
  alt: DraftMeasure | null;
  extraAmount: string | null;
  name: string;
  qualifiers: string[];
  modifiers: string | null;
  ingredientId: number | null;
  offer: DraftOffer | null;
  groupIndex: number;
  groupTitle: string | null;
}

export type DraftRefSegment = {
  t: "ref";
  ingredientIndex: number;
  qty: number | null;
  unit: IngredientLineUnit | null;
};

export type DraftSegment = TextSegment | DraftRefSegment;

export interface DraftInstruction {
  order: number;
  content: DraftSegment[];
  groupIndex: number;
  groupTitle: string | null;
}

export interface DraftYield {
  qty: number | null;
  qtyMax: number | null;
  unit: string | null;
  raw: string;
}

export interface DraftTimes {
  prepMin: number | null;
  cookMin: number | null;
  activeMin: number | null;
  totalMin: number | null;
  raw: string | null;
}

export type DraftSourceKind = "text" | "url" | "video" | "image";

export interface DraftSource {
  kind: DraftSourceKind;
  url: string | null;
  label: string | null;
  // The URL as written, when tracking parameters were taken off `url`; else null.
  originalUrl: string | null;
}

export type DraftWarningCode =
  | "UNPARSED_INGREDIENT"
  | "AMBIGUOUS_UNIT"
  | "PRE_HEADER_TEXT"
  | "UNKNOWN_SECTION"
  | "WARNINGS_TRUNCATED"
  | "REF_UNIT_MISMATCH"
  | "REF_AMOUNT_RESTATED"
  | "SUSPECT_SIZE_WORD"
  | "ALT_MEASURE"
  | "REF_NAME_PARTIAL"
  | "UNMATCHED_INGREDIENT"
  | "SEVERAL_RECIPES"
  | "PAGE_PARTLY_READ";

export interface DraftWarning {
  code: DraftWarningCode;
  message: string;
  path: string | null;
}

export interface RecipeDraft {
  title: string | null;
  notes: string | null;
  recipeKindId: number | null;
  recipeYield: DraftYield | null;
  times: DraftTimes | null;
  sources: DraftSource[];
  recipeIngredients: DraftIngredientLine[];
  instructions: DraftInstruction[];
  warnings: DraftWarning[];
}

export interface RecipeDraftRequest {
  rawText: string;
}

export interface RecipeUrlDraftRequest {
  url: string;
}
