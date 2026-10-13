// @vitest-environment node
import { describe, expect, it } from 'vitest';
import type { ConfigEnv, PluginOption, ProxyOptions } from 'vite';
import config from '../../vite.config';
import pkg from '../../package.json';

// vite.config.ts exports the function form, so each command/mode pair can be
// resolved without booting a server. `ConfigEnv`'s `isSsrBuild`/`isPreview`
// are optional, so no cast is needed. Modes: 'development' = `npm run dev`,
// 'test' = Vitest, 'lan' = `npm run dev:lan`, 'production' = `npm run build`.
function resolve(mode: string, command: ConfigEnv['command'] = 'serve') {
    if (typeof config !== 'function') throw new Error('vite.config.ts must export the function form');
    const env: ConfigEnv = { command, mode };
    return config(env);
}

function apiProxyEntry(mode: string): ProxyOptions {
    const entry = resolve(mode).server?.proxy?.['/api'];
    if (!entry || typeof entry === 'string') throw new Error('server.proxy["/api"] must be the object form');
    return entry;
}

// `plugins` is typed PluginOption[] (nested arrays and thenables allowed), so
// walk it recursively and narrow before reading `name`.
function pluginNames(mode: string, command: ConfigEnv['command'] = 'serve'): string[] {
    const names: string[] = [];
    const walk = (option: PluginOption): void => {
        if (Array.isArray(option)) {
            option.forEach(walk);
        } else if (option && typeof option === 'object' && 'name' in option) {
            names.push(String(option.name));
        }
    };
    (resolve(mode, command).plugins ?? []).forEach(walk);
    return names;
}

describe('vite.config.ts', () => {
    it('proxies /api to the backend on 127.0.0.1:8000', () => {
        expect(apiProxyEntry('test').target).toBe('http://127.0.0.1:8000');
    });

    it('strips the /api prefix and keeps the collection slash', () => {
        expect(apiProxyEntry('test').rewrite?.('/api/rooms/')).toBe('/rooms/');
    });

    it('does not set changeOrigin', () => {
        expect(apiProxyEntry('test').changeOrigin).toBeUndefined();
    });

    it('leaves percent-encoded segments untouched', () => {
        expect(apiProxyEntry('test').rewrite?.('/api/product/by_barcode/AB%2F12%20%233'))
            .toBe('/product/by_barcode/AB%2F12%20%233');
    });

    it('sets the same proxy object on preview', () => {
        const cfg = resolve('test');
        expect(cfg.preview?.proxy).toBe(cfg.server?.proxy);
    });

    it('binds every interface only in lan mode', () => {
        expect(resolve('lan').server?.host).toBe(true);
        expect(resolve('development').server?.host).toBeUndefined();
        expect(resolve('test').server?.host).toBeUndefined();
    });

    it('instantiates basic-ssl only for `vite --mode lan`', () => {
        expect(pluginNames('lan')).toContain('vite:basic-ssl');
        expect(pluginNames('development')).not.toContain('vite:basic-ssl');
        expect(pluginNames('test')).not.toContain('vite:basic-ssl');
    });

    it('never instantiates basic-ssl or binds the LAN for a build, even in lan mode', () => {
        expect(pluginNames('lan', 'build')).not.toContain('vite:basic-ssl');
        expect(pluginNames('production', 'build')).not.toContain('vite:basic-ssl');
        expect(resolve('lan', 'build').server?.host).toBeUndefined();
    });

    it('wires dev:lan to vite --mode lan', () => {
        expect(pkg.scripts['dev:lan']).toBe('vite --mode lan');
    });
});
