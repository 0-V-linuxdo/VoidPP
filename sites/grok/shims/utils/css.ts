// @ts-nocheck
/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
import { U, whenApi } from "../../u.js";

type ClassNameFactoryArg = string | string[] | Record<string, unknown> | false | null | undefined | 0 | "";

export const classNameFactory =
    (prefix = "") =>
    (...args: ClassNameFactoryArg[]): string => {
        if (args.length === 1 && typeof args[0] === "string") return prefix + args[0];
        const classNames = new Set<string>();
        for (const arg of args) {
            if (typeof arg === "string") classNames.add(arg);
            else if (Array.isArray(arg)) { for (const name of arg) classNames.add(name); }
            else if (arg && typeof arg === "object") { for (const [name, value] of Object.entries(arg)) { if (value) classNames.add(name); } }
        }
        return Array.from(classNames, name => prefix + name).join(" ");
    };

export function classes(...names: Array<string | false | null | undefined>): string {
    return names.filter(Boolean).join(" ");
}

export function registerStyle(name: string, css: string): void {
    whenApi(u => u.registerStyle(name, css));
}
export function unregisterStyle(name: string): void {
    whenApi(u => u.unregisterStyle(name));
}
export function enableStyle(name: string): boolean {
    if (U) return U.enableStyle(name);
    whenApi(u => u.enableStyle(name));
    return false;
}
export function disableStyle(name: string): boolean {
    if (U) return U.disableStyle(name);
    whenApi(u => u.disableStyle(name));
    return false;
}
