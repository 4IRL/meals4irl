// True while a modal is open: any node carrying aria-modal="true" (dialog or alertdialog).
// A modal pauses the planner's idle reset only if it carries aria-modal="true": ConfirmDialog,
// AttachBarcodeModal, EditRecipeModal and the recipe import do; the Utils and Pantry form modals don't, which
// only lets the planner's week reset behind them.
export const isModalDialogOpen = (): boolean => document.querySelector('[aria-modal="true"]') !== null;
