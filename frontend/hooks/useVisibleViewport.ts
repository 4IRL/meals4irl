import { useEffect, useState } from 'react';

/**
 * The part of the screen the on-screen keyboard leaves free, or null while there is nothing to
 * correct (no keyboard, a zoomed page, or a browser without `visualViewport`). A fixed element is
 * laid out behind the keyboard, so a dialog's bottom buttons need this to stay in reach (U11).
 */
export const useVisibleViewport = (): { top: number; height: number } | null => {
    const [visible, setVisible] = useState<{ top: number; height: number } | null>(null);
    useEffect(() => {
        const viewport = window.visualViewport;
        if (!viewport) return;
        const measure = () => {
            const covered = viewport.scale < 1.01 && viewport.height < window.innerHeight - 1;
            setVisible(covered ? { top: viewport.offsetTop, height: viewport.height } : null);
        };
        measure();
        viewport.addEventListener('resize', measure);
        viewport.addEventListener('scroll', measure);
        return () => {
            viewport.removeEventListener('resize', measure);
            viewport.removeEventListener('scroll', measure);
        };
    }, []);
    return visible;
};
