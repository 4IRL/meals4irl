import {
  massUnitsWithoutX,
  volumeUnits,
  containerUnitOptions,
  ingredientVolumeUnitOptions,
  ingredientLineUnitOptions
} from '@/assets/constants';

export type VolumeUnit = typeof volumeUnits[number];
// Ingredient.massUnit vocabulary: mirrors backend massUnitsEnum, so it excludes
// the display-only 'x' that massUnits carries.
export type IngredientMassUnit = typeof massUnitsWithoutX[number];
// Ingredient.volumeUnit vocabulary (the density denominator): a volume unit or
// the count unit 'ea' — mirrors the backend's widened volumeUnit column.
export type IngredientVolumeUnit = typeof ingredientVolumeUnitOptions[number];
// Mirrors backend densityUnitsEnum (mass over volume or count, e.g. 'g/ea').
export type DensityUnit = `${IngredientMassUnit}/${IngredientVolumeUnit}`;
// Closed containerUnit vocabulary, derived from containerUnitOptions (mass +
// volume + the count unit 'ea', minus the display-only 'x') — mirrors the backend's
// ContainerUnit enum union, which rejects anything outside it with a 422.
// Deliberately not composed from massUnits: massUnits still carries the display-only 'x'.
type ContainerUnit = typeof containerUnitOptions[number];

// Ingredient
// |-Product
// ||-PantryItem
// |-GroceryListItem (a Product or, with no Product, an Ingredient)
// |-MealIngredient

// Ingredient is the most general component.
// Products are purchasable packages (size/unit/brand), usually linked to an Ingredient
// PantryItems are stock of a Product: a number of its packages, read through the Product
// MealIngredients are specific, small qtys of Ingredients used in Meals
// GroceryListItems (the standing grocery list) are autopopulated (and manually amendable) by cross-referencing the MealPlan MealIngredients with PantryItems.
// // e.g. if a Meal in MealPlan needs MealIngredient "2 tbsp butter", and PantryItems contains >= "28.25 g butter", then "4x 113 g butter" is not added to the grocery list
// // e.g. if a Meal in MealPlan needs MealIngredient "2 cups flour, all-purpose", and PantryItems contains < "240 g flour, all-purpose", "1x 5 lbm flour, all-purpose" is added to the grocery list
// // e.g. if "1x 100g chocolate, melting" is not in a Meal in MealPlan, user should be able to manually add it to the grocery list. Should appear as a suggest from substring search

// "{name}',' {qualifier[i]},...""
// {density}{densityUnit}"
// Ex. "butter, unsalted"
// 113 g / 8 tbsp --> {density = 113/8}{densityUnit = g/tbsp}
interface IngredientBase {
  name: string;
  qualifiers?: string[]; // e.g. red (bell pepper), unsalted (butter)
  density?: number;
  massUnit?: IngredientMassUnit;
  volumeUnit?: IngredientVolumeUnit;
}

export interface Ingredient extends IngredientBase {
  id: number;
}

export type IngredientCreate = IngredientBase;

// Wire mirror of backend `IngredientUpdate`: PUT /ingredient/{id} applies only
// the fields sent, and null clears an optional field.
export interface IngredientUpdate {
  name?: string;
  qualifiers?: string[] | null;
  density?: number | null;
  massUnit?: IngredientMassUnit | null;
  volumeUnit?: IngredientVolumeUnit | null;
}

// Wire mirror of backend `IngredientConversionResult` (backend/models/ingredient.py),
// returned by GET /ingredient/{id}/convert. Echoes the request (qty/fromUnit/
// toUnit) alongside the server-computed convertedQty. Compound fields are
// camelCase per the API convention; FK ids (ingredient_id) stay snake_case.
export interface IngredientConversionResult {
  ingredient_id: number;
  qty: number;
  fromUnit: string;
  toUnit: string;
  convertedQty: number;
}

// Recipe-ingredient junction row (wire shape from backend `RecipeIngredientLinkPublic`).
// The full Ingredient is nested under `ingredient` so name/qualifiers/density/units travel
// with the junction in a single GET. Per-link `qty`/`unit`/`modifiers` override the ingredient
// defaults; `id` is the surrogate PK assigned by the backend on insert.
// Ex. 3 g ginger, minced
// Ex. 2 cups flour, all-purpose, sifted
// Something that can stand in for one line's ingredient, with its own amount. In no order.
export interface RecipeSubstitute {
  ingredient: Ingredient;
  qty?: number | null;
  unit?: string | null;
}

export interface RecipeIngredient {
  id: number;
  order: number;
  qty?: number;
  unit?: string;
  modifiers?: string;
  ingredient_id: number;
  ingredient: Ingredient;
  substitutes?: RecipeSubstitute[];
}

// Instruction segments — discriminated union matching the backend's
// `InstructionSegment` Pydantic union. `TextSegment` carries plain text; `RefSegment`
// references a junction row by surrogate `ri_id` with optional qty/unit overrides.
export type TextSegment = { t: "text"; v: string };
export type RefSegment = { t: "ref"; ri_id: number; qty?: number; unit?: string };
export type InstructionSegment = TextSegment | RefSegment;

export interface RecipeInstruction {
  order: number;
  content: InstructionSegment[];
}

interface RecipeKindBase {
  name: string; // meat, milk, fish, veg, vegan, other
  color: string; // Hex codes
}

export interface RecipeKind extends RecipeKindBase {
  id: number;
}

export type RecipeKindCreate = RecipeKindBase;

interface RecipeBase {
  title: string;
  // TODO: Customizable meal types/colors
  lastAssigned: string;
  notes?: string;
  tags?: string[];
  recipeIngredients?: RecipeIngredient[];
  instructions?: RecipeInstruction[];

  recipe_kind_id: number; // meat, milk, fish, veg, vegan, other
  // Short planner label (backend F29): stripped, blank becomes null, not unique.
  abbreviation?: string | null;
}

export interface Recipe extends RecipeBase {
  id: number;
}


// Wire mirror of backend `RefSegmentCreate`: a POST body points at a line by its position in
// `recipeIngredients`, since the line has no `ri_id` yet. Null qty/unit: the line's whole amount.
export type RefSegmentCreate = { t: "ref"; ingredient_index: number; qty: number | null; unit: string | null };
export type InstructionSegmentCreate = TextSegment | RefSegmentCreate;

export interface RecipeIngredientCreate {
  ingredient_id: number;
  order: number;
  qty: number | null;
  unit: string | null;
  modifiers: string | null;
}

// Wire mirror of backend `RecipeCreateWithNested`: POST /recipe with its lines and steps.
export interface RecipeCreateWithNested {
  title: string;
  abbreviation: string | null;
  recipe_kind_id: number;
  lastAssigned: string;
  notes: string | null;
  recipeIngredients: RecipeIngredientCreate[];
  instructions: { order: number; content: InstructionSegmentCreate[] }[];
}

// Wire mirror of backend `RecipeUpdate` (backend/models/recipe.py). PUT is an
// exclude_unset partial update: omitted fields keep their stored value, while
// an explicit `abbreviation: null` clears it. `title` and `recipe_kind_id` may
// be omitted but never null (422).
export interface RecipeUpdate {
  title?: string;
  recipe_kind_id?: number;
  abbreviation?: string | null;
  notes?: string | null;
  lastAssigned?: string | null;
  // The ingredient lines as the user wants them and as they were shown; sent together or not at
  // all. The backend saves the difference, so lines changed elsewhere in the meantime survive.
  recipeIngredients?: RecipeLineUpdate[];
  recipeIngredientsBase?: RecipeLineBase[];
  // The save succeeds only if the recipe is still stored exactly like this.
  asRead?: RecipeAsRead;
  // 32 hex digits, new for every save; one that arrives twice is applied once.
  saveId?: string;
  // The ids of earlier saves that got no answer: any that arrives later is refused.
  withdraws?: string[];
}

// Wire mirror of backend `RecipeAsRead`.
export interface RecipeAsRead {
  title: string;
  abbreviation: string | null;
  recipe_kind_id: number;
  recipeIngredients: RecipeLineBase[];
}

// Wire mirror of backend `RecipeIngredientSubstituteNestedCreate`.
export interface RecipeLineSubstitute {
  substitute_id: number;
  qty: number | null;
  unit: string | null;
}

// Wire mirror of backend `RecipeLineBase`: a line as GET /recipe/{id} gave it.
export interface RecipeLineBase {
  id: number;
  ingredient_id: number;
  qty: number | null;
  unit: string | null;
  modifiers: string | null;
  // Left out when there are none.
  substitutes?: RecipeLineSubstitute[];
}

// Wire mirror of backend `RecipeLineUpdate`. No `id`: a line to add. An ingredient the catalog
// lacks travels as `newIngredient` and is created in the same transaction as the line.
export type RecipeLineUpdate = Omit<RecipeLineBase, 'id' | 'ingredient_id'> & { id?: number }
  & ({ ingredient_id: number } | { newIngredient: { name: string; qualifiers: string[] } });

interface MealPlanBase {
  date: Date;
  mealOfDay: string;

  recipe_id: number;
  // Optional by design: when omitted in MealPlanCreate, the broadcast branch in
  // handleMealSelect fans the recipe out to all users (one POST per user, each
  // with a concrete user_id). Persisted MealPlan rows always have a concrete FK.
  user_id?: number;
  // Optional on create (backend default false); always present on reads.
  leftover?: boolean;
}

export interface MealPlan extends MealPlanBase {
  id: number;
  user_id: number;
  leftover: boolean;
}

export type MealPlanCreate = MealPlanBase;

export interface MealPlanCellSelection {
  date: Date;
  mealOfDay: string;
}

// The household's note for one calendar date, 'YYYY-MM-DD'. At most one per date.
export interface DailyNote {
  id: number;
  day: string;
  notes: string;
}

// What a date's note should be (backend `DailyNoteSet`): `notes`, blank for none. `shown` is the note the
// user started from, null for none; `withdraws` names the saves before this one that got no answer.
export interface DailyNoteSet {
  notes: string;
  shown: string | null;
  saveId: string;
  withdraws: string[];
}

// Product — wire mirror of backend `ProductPublic` (backend/models/product.py).
// A specific purchasable item, usually identified by barcode, carrying its
// package size (containerSize + containerUnit). Linked to an Ingredient so
// grocery-list generation can translate pantry stock into ingredient terms.
// Note: backend ProductCreate defaults containerSize=1 / containerUnit="ea",
// but the client contract keeps them required so the create form always sends
// an explicit package size.
// ingredient_id is optional on the wire (non-food products have no ingredient
// link); the ProductCreateForm offers "No ingredient" for them.
interface ProductBase {
  barcode?: string | null; // unique when present; null for non-barcoded products
  format?: string | null; // BarcodeDetector format that produced the code, e.g. "ean_13"
  name: string;
  brand?: string | null;
  description?: string | null;
  containerSize: number; // package size, e.g. 24 (with containerUnit "fl oz")
  containerUnit: ContainerUnit; // matches the backend's ContainerUnit enum union
  ingredient_id?: number | null; // null for non-food products (no ingredient link)
  store_id?: number | null; // FK store.id
  storeOrder?: number | null; // position within its store; null sorts to the top
}

export interface Product extends ProductBase {
  id: number;
}

export type ProductCreate = ProductBase;

// Wire mirror of backend `ProductUpdate` (backend/models/product.py). PUT is
// an exclude_unset partial update: omitted fields keep their stored value,
// while an explicit null clears the nullable fields (barcode/format/brand/
// description/ingredient_id/store_id/storeOrder). name/containerSize/
// containerUnit may be omitted but never null — the columns are NOT NULL.
export interface ProductUpdate {
  barcode?: string | null;
  format?: string | null;
  name?: string;
  brand?: string | null;
  description?: string | null;
  containerSize?: number;
  containerUnit?: ContainerUnit;
  ingredient_id?: number | null;
  store_id?: number | null;
  storeOrder?: number | null;
}

// Wire mirror of backend `ProductBarcodeMove` (backend/models/product.py):
// body of POST /product/{id}/barcode. A blank barcode is rejected (422).
export interface ProductBarcodeMove {
  barcode: string;
  format?: string | null;
}

// Room — wire mirror of backend `RoomPublic` (backend/models/room.py).
// Kitchen storage location; hierarchy is a flat list with self-referential
// parent_id — clients resolve the tree (buildRoomOptions-style).
interface RoomBase {
  name: string;
  parent_id?: number | null; // null/absent = top-level room
}

export interface Room extends RoomBase {
  id: number;
}

export type RoomCreate = RoomBase;

// Wire mirror of backend `RoomUpdate` (backend/models/room.py). PUT is an
// exclude_unset partial update: omitted fields keep their stored value, while
// an explicit `parent_id: null` reparents the room to top level. `name` may
// be omitted but never null.
export interface RoomUpdate {
  name?: string;
  parent_id?: number | null;
}

// Store — wire mirror of backend `StorePublic` (backend/models/store.py).
// The backend strips `name` and rejects a blank one; `name` is unique.
interface StoreBase {
  name: string;
  color: string; // "#rrggbb"
}

export interface Store extends StoreBase {
  id: number;
}

export type StoreCreate = StoreBase;

// Wire mirror of backend `StoreUpdate`: an exclude_unset partial update.
// Either field may be omitted but never null.
export interface StoreUpdate {
  name?: string;
  color?: string;
}

// A pantry row is stock of a Product: `qty` packages of it. The row's size,
// unit, brand and ingredient are the Product's (embedded as `product` on reads).
// Ex. 1.75x Ragu Sauce (24 fl oz) = 1.75 jars
export interface PantryItemBase {
  qty: number; // number of the Product's packages; fractional allowed (e.g. 0.5 = half a jar)
  expiryDate?: string | null;
  lastStocked: string;
  // Soft-delete flag: false = archived (rows are never DELETEd by the scan
  // flow). Optional on create — the backend defaults it to true.
  listed?: boolean;
  product_id: number; // the stocked Product; required
  room_id?: number | null; // storage location; null = unassigned
}

// Wire mirror of backend `PantryItemPublic` (backend/models/pantry.py).
export interface PantryItem extends PantryItemBase {
  id: number;
  listed: boolean; // always present on the wire
  product: Product; // embedded Product: name, brand, size, unit, ingredient link
}

export type PantryItemCreate = PantryItemBase;

// Wire mirror of backend `PantryItemUpdate` (backend/models/pantry.py). PUT is
// an exclude_unset partial update: omitted fields keep their stored value,
// while an explicit null clears the nullable fields (expiryDate/room_id).
// `qty`, `lastStocked`, `listed` and `product_id` may be omitted but never
// null — the backend rejects null. `qty` counts packages of the linked Product,
// so changing `product_id` alone reinterprets the stored qty against the new
// Product's package size (no conversion happens). Send `qty` alongside to keep
// the stock amount.
export interface PantryItemUpdate {
  qty?: number;
  lastStocked?: string;
  expiryDate?: string | null;
  listed?: boolean;
  product_id?: number;
  room_id?: number | null;
}

// Grocery list wire mirrors: mirror backend/models/grocery_list_item.py.
export type IngredientLineUnit = typeof ingredientLineUnitOptions[number];
export type GrocerySource = 'generated' | 'manual';
export interface GroceryListItem {
  id: number;
  product_id: number | null;
  ingredient_id: number | null;
  qty: number;
  unit: IngredientLineUnit | null;
  checked: boolean;
  source: GrocerySource;
  product: Product | null;
  ingredient: Ingredient | null;
}
// Exactly one of product_id / ingredient_id. Product lines send no unit (the qty
// counts containers); ingredient lines must send one.
export interface GroceryListItemCreate {
  product_id?: number;
  ingredient_id?: number;
  qty: number;
  unit?: IngredientLineUnit;
}
// Partial update; fields are never null.
export interface GroceryListItemUpdate {
  qty?: number;
  unit?: IngredientLineUnit;
  checked?: boolean;
  // Both together, only with `checked: true`, ingredient lines only (F14).
  restock_product_id?: number;
  restockQty?: number;
}
export interface GroceryManualConflict {
  grocery_item_id: number;
  product_id: number | null;
  ingredient_id: number | null;
  qty: number;
  neededQty: number;
  unit: string | null;
}
export interface GroceryUnresolved {
  ingredient_id: number;
  recipe_id: number | null;
  qty: number | null;
  unit: string | null;
  reason: string;
}
// A line generate lowered, as it now is, with the quantity it had.
export interface GroceryLowered {
  line: GroceryListItem;
  previousQty: number;
}
// A recipe line a substitute in the pantry can replace (F41). Both amounts are
// for cooking the recipe once; the stock covers all `times`.
export interface GrocerySwap {
  recipe_id: number;
  recipeTitle: string;
  qty: number;
  unit: string | null;
  substitute: Ingredient;
  substituteQty: number;
  substituteUnit: string;
  times: number;
}
// Advice for an ingredient the run was short of: all swaps of a result can be
// made together, and with those of buyNone it need not be bought.
export interface GrocerySubstitutes {
  ingredient: Ingredient;
  swaps: GrocerySwap[];
  buyNone: boolean;
}
export interface GroceryGenerateResult {
  lines: GroceryListItem[]; // added or raised
  lowered: GroceryLowered[];
  removed: GroceryListItem[]; // as they were; no longer on the list
  notNeeded: GroceryListItem[]; // the user's own lines no planned meal needs
  coversFrom: string; // the first and last day whose meals were counted, 'YYYY-MM-DD'
  coversTo: string;
  manualConflicts: GroceryManualConflict[];
  unresolved: GroceryUnresolved[];
  sufficient: boolean;
  reset: number[];
  substitutes?: GrocerySubstitutes[]; // missing from a backend older than the page
}

export interface UserBase {
  name: string;
}
export interface User extends UserBase {
  id: number;
}

export type UserCreate = UserBase;

export interface DayNotesCellBase {
    date: Date;
    notes?: string | undefined;
}
export interface DayNotesCell extends DayNotesCellBase {
  id: number;
}

export type DayNotesCellCreate = DayNotesCellBase;