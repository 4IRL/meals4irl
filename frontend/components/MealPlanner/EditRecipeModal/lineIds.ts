// Element ids of a line's controls, for moving focus to them.
export const ADD_LINE_ID = 'recipe-line-add';
export const rowId = (key: number): string => `recipe-line-${key}`;
export const moveId = (key: number, by: -1 | 1): string => `recipe-line-${key}-${by === 1 ? 'down' : 'up'}`;
