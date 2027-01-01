// Names one save, so that a later one can withdraw it (backend services/spent_saves.py).
// Not crypto.randomUUID, which a page served over plain HTTP on the home network does not have.
export const newSaveId = (): string =>
    [...crypto.getRandomValues(new Uint8Array(16))].map(byte => byte.toString(16).padStart(2, '0')).join('');
