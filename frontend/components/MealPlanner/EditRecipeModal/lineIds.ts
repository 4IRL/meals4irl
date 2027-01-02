// Element ids of a line's or step's controls, for moving focus to them.
export const ADD_LINE_ID = 'recipe-line-add';
export const ADD_STEP_ID = 'recipe-step-add';
export const rowId = (key: number): string => `recipe-line-${key}`;
export const stepRowId = (key: number): string => `recipe-step-${key}`;
export const moveId = (row: string, by: -1 | 1): string => `${row}-${by === 1 ? 'down' : 'up'}`;
