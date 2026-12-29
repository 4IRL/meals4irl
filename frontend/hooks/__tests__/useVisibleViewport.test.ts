import { act, renderHook } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';

import { useVisibleViewport } from '@/hooks/useVisibleViewport';

afterEach(() => vi.unstubAllGlobals());

it('follows the keyboard, and ignores a zoomed page', () => {
    const viewport = Object.assign(new EventTarget(), { height: window.innerHeight, offsetTop: 0, scale: 1 });
    vi.stubGlobal('visualViewport', viewport);
    const { result } = renderHook(() => useVisibleViewport());
    const change = (values: Partial<typeof viewport>) => act(() => {
        Object.assign(viewport, values);
        viewport.dispatchEvent(new Event('resize'));
    });
    expect(result.current).toBeNull();
    change({ height: 300, offsetTop: 40 });
    expect(result.current).toEqual({ top: 40, height: 300 });
    change({ scale: 2 });
    expect(result.current).toBeNull();
    change({ scale: 1, height: window.innerHeight });
    expect(result.current).toBeNull();
});

it('does nothing in a browser without visualViewport', () => {
    vi.stubGlobal('visualViewport', undefined);
    expect(renderHook(() => useVisibleViewport()).result.current).toBeNull();
});
