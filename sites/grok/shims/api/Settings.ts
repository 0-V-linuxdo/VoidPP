// @ts-nocheck
/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
import type { DefinedSettings, SettingsChecks, SettingsDefinition } from "@utils/types";
import { U, whenApi } from "../../u.js";
import { OptionType } from "../utils/types.ts";

export interface Settings {
    plugins: {
        [plugin: string]: {
            enabled?: boolean;
            [setting: string]: unknown;
        };
    };
}

type SettingsListener = (path: string) => void;

interface SettingsStoreHandle<T extends object = Settings> {
    store: T;
    plain: T;
    markReady(): void;
    flush(): void;
    setDefaultGetter(prefix: string, getter: (key: string) => unknown): void;
    markAsChanged(path?: string): void;
    addGlobalChangeListener(listener: SettingsListener): void;
    removeGlobalChangeListener(listener: SettingsListener): void;
    addChangeListener(path: string, listener: SettingsListener): void;
    removeChangeListener(path: string, listener: SettingsListener): void;
    addPrefixChangeListener(prefix: string, listener: SettingsListener): void;
    removePrefixChangeListener(prefix: string, listener: SettingsListener): void;
}

function api() {
    return U;
}

export function definePluginSettings<Def extends SettingsDefinition, Checks extends SettingsChecks<Def>, PrivateSettings extends object = {}>(
    def: Def,
    checks?: Checks,
): DefinedSettings<Def, Checks, PrivateSettings> {
    const ds = {
        def,
        checks: checks ?? {},
        pluginName: null,
        get store() {
            if (!this.pluginName) throw new Error("插件注册前不能访问 settings.store");
            return api().Settings.plugins[this.pluginName];
        },
        get plain() {
            if (!this.pluginName) throw new Error("插件注册前不能访问 settings.plain");
            return api().PlainSettings.plugins[this.pluginName] ??= {};
        },
        use(keys?: string[]) {
            const React = api().findReact?.() || api().react;
            const [, force] = React.useReducer(x => x + 1, 0);
            const name = this.pluginName;
            React.useEffect(() => {
                const prefix = `plugins.${name}.`;
                const fn = (_, path) => {
                    const key = path.slice(prefix.length).split(".")[0];
                    if (!keys || keys.includes(key)) force();
                };
                api().SettingsStore.addPrefixChangeListener(prefix, fn);
                return () => api().SettingsStore.removePrefixChangeListener?.(prefix, fn);
            }, [name]);
            return this.store;
        },
        withPrivateSettings<T extends object>() { return this as unknown as DefinedSettings<Def, Checks, T>; },
    };
    return ds as unknown as DefinedSettings<Def, Checks, PrivateSettings>;
}

export const Settings: Settings = new Proxy({} as Settings, {
    get(_, key) { return api().Settings[key]; },
    set(_, key, value) { api().Settings[key] = value; return true; },
    ownKeys() { return Reflect.ownKeys(api().Settings); },
    getOwnPropertyDescriptor(_, key) {
        return { configurable: true, enumerable: true, value: api().Settings[key] };
    },
});

export const PlainSettings: Settings = new Proxy({} as Settings, {
    get(_, key) { return api().PlainSettings[key]; },
    set(_, key, value) { api().PlainSettings[key] = value; return true; },
    ownKeys() { return Reflect.ownKeys(api().PlainSettings); },
    getOwnPropertyDescriptor(_, key) {
        return { configurable: true, enumerable: true, value: api().PlainSettings[key] };
    },
});

export const SettingsStore: SettingsStoreHandle<Settings> = new Proxy({} as SettingsStoreHandle<Settings>, {
    get(_, key) {
        const s = api().SettingsStore;
        if (key in s) return s[key].bind?.(s) ?? s[key];
        if (key === "store") return api().Settings;
        if (key === "plain") return api().PlainSettings;
        if (key === "markReady" || key === "flush") return () => {};
        return undefined;
    },
});

export const pluginPath = (name: string, key?: string): string => key ? `plugins.${name}.${key}` : `plugins.${name}`;

export function migratePluginSetting(pluginName: string, newKey: string, oldKey: string): void {
    return api().migratePluginSetting(pluginName, newKey, oldKey);
}
export function migrateSettingsToPlugin(targetPlugin: string, sourcePlugin: string, ...settingKeys: string[]): void {
    const run = () => {
        if (!U) return;
        const source = U.PlainSettings.plugins[sourcePlugin];
        if (!source) return;
        const target = U.PlainSettings.plugins[targetPlugin] ??= { enabled: false };
        for (const key of settingKeys) {
            if (key in source && !(key in target)) {
                target[key] = source[key];
                delete source[key];
            }
        }
        U.SettingsStore.markAsChanged?.(`plugins.${targetPlugin}`);
    };
    if (!U) { whenApi(run); return; }
    run();
}

export function mergePluginSettings(name: string, patch: Record<string, unknown>): void {
    Object.assign(api().Settings.plugins[name] ??= {}, patch);
    api().SettingsStore.markAsChanged?.(`plugins.${name}`);
}

export { OptionType };
