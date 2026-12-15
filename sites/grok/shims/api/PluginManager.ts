// @ts-nocheck
/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
import type { Plugin } from "@utils/types";
import { U } from "../../u.js";

function api() {
    return U;
}

export const plugins: Record<string, Plugin> = new Proxy({} as Record<string, Plugin>, {
    get(_, key) { return api().plugins[key]; },
    ownKeys() { return Reflect.ownKeys(api().plugins); },
    getOwnPropertyDescriptor(_, key) {
        return { configurable: true, enumerable: true, value: api().plugins[key] };
    },
});

export const isPluginEnabled = (name: string): boolean => api().isPluginEnabled(name);
export function startPlugin(plugin: Plugin | string, _force?: boolean): boolean {
    const name = typeof plugin === "string" ? plugin : plugin?.name;
    return api().startPlugin(name);
}
export function stopPlugin(plugin: Plugin | string): boolean {
    const name = typeof plugin === "string" ? plugin : plugin?.name;
    return api().stopPlugin(name);
}
