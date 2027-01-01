const WITH_SCHEME = /^[a-z][a-z0-9+.-]*:\/\//i;
// As typed by hand: `cook.example/pie`.
const WITHOUT_SCHEME = /^(?:[\p{L}\p{N}_-]+\.)+\p{L}{2,}(?::\d+)?(?:[/?#].*)?$/u;

/** The web address a text consists of, or null when it is anything else. The backend decides
 *  whether the address may be read. */
export const webAddress = (text: string): string | null => {
    const trimmed = text.trim();
    if (/\s/.test(trimmed)) return null;
    if (WITH_SCHEME.test(trimmed)) return trimmed;
    return WITHOUT_SCHEME.test(trimmed) ? `https://${trimmed}` : null;
};
