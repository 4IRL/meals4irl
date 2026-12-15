// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import type { ConfigEnv, Plugin, PluginOption, ProxyOptions, ViteDevServer } from 'vite';
import config, { LAN_EXPOSURE_WARNING } from '../../vite.config';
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
function resolvedPlugins(mode: string, command: ConfigEnv['command'] = 'serve'): Plugin[] {
    const plugins: Plugin[] = [];
    const walk = (option: PluginOption): void => {
        if (Array.isArray(option)) {
            option.forEach(walk);
        } else if (option && typeof option === 'object' && 'name' in option) {
            plugins.push(option);
        }
    };
    (resolve(mode, command).plugins ?? []).forEach(walk);
    return plugins;
}

function pluginNames(mode: string, command: ConfigEnv['command'] = 'serve'): string[] {
    return resolvedPlugins(mode, command).map((plugin) => String(plugin.name));
}

const LAN_WARNING_PLUGIN = 'm4i:lan-exposure-warning';

function lanWarningPlugin(): Plugin | undefined {
    return resolvedPlugins('lan').find((candidate) => candidate.name === LAN_WARNING_PLUGIN);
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

    it('warns at dev-server start in lan mode that the API is LAN-reachable', async () => {
        const plugin = lanWarningPlugin();
        const hook = plugin?.configureServer;
        if (!hook) throw new Error('lan mode must register a configureServer warning hook');
        const warn = vi.fn();
        const server = { config: { logger: { warn } } } as unknown as ViteDevServer;
        await (typeof hook === 'function' ? hook : hook.handler).call({} as never, server);
        expect(warn).toHaveBeenCalledExactlyOnceWith(LAN_EXPOSURE_WARNING);
        expect(LAN_EXPOSURE_WARNING).toMatch(/unauthenticated API.*every device/);
    });

    it('never registers the lan warning outside `vite --mode lan` dev, nor for preview', () => {
        expect(pluginNames('development')).not.toContain(LAN_WARNING_PLUGIN);
        expect(pluginNames('test')).not.toContain(LAN_WARNING_PLUGIN);
        expect(pluginNames('production', 'build')).not.toContain(LAN_WARNING_PLUGIN);
        expect(pluginNames('lan', 'build')).not.toContain(LAN_WARNING_PLUGIN);
        // `vite preview --mode lan` resolves as serve+lan, but Vite calls only
        // configurePreviewServer there, so the warning must not hook it.
        const plugin = lanWarningPlugin();
        expect(plugin?.configurePreviewServer).toBeUndefined();
    });

    it('wires dev:lan to vite --mode lan', () => {
        expect(pkg.scripts['dev:lan']).toBe('vite --mode lan');
    });

    it('keeps Playwright specs (e2e/) out of Vitest and keeps the default excludes', () => {
        const exclude = resolve('test').test?.exclude;
        expect(exclude).toContain('e2e/**');
        expect(exclude).toContain('**/node_modules/**');
    });

    it('wires e2e to playwright test', () => {
        expect(pkg.scripts.e2e).toBe('playwright test');
    });
});
