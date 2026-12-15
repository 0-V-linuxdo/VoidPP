/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { makeLazy } from "@utils/lazy";
import type { ComponentType } from "react";

export type AnyComponent = ComponentType & Record<string, any>;

type CreateElementFn = (type: any, props?: any, ...children: any[]) => any;

let _createElement: CreateElementFn | null = null;

export function setCreateElement(fn: CreateElementFn) {
    _createElement = fn;
}

const LAZY_MAX_RETRIES = 200;

function isReactElementType(v: unknown): boolean {
    if (typeof v === "function" || typeof v === "string") return true;
    return typeof v === "object" && v !== null && "$$typeof" in v;
}

export function LazyComponent<T extends AnyComponent = AnyComponent>(name: string, factory: () => T | null): T {
    const resolve = makeLazy(factory, LAZY_MAX_RETRIES);

    const wrapper = ((props: Record<string, any>) => {
        const cached = resolve();
        if (!isReactElementType(cached) || !_createElement) return null;
        return _createElement(cached, props);
    }) as unknown as T;

    Object.defineProperty(wrapper, "name", { value: name });

    return new Proxy(wrapper, {
        get(target, prop, receiver) {
            const cached = resolve();
            if (cached && Reflect.has(cached as object, prop)) return Reflect.get(cached as object, prop);
            return Reflect.get(target, prop, receiver);
        },
    }) as T;
}
