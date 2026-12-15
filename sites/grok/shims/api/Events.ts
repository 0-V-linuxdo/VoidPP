// @ts-nocheck
/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
import { U } from "../../u.js";

export interface VoidPPEventMap {
    pluginToggle: void;
    pluginPin: void;
    pluginStar: void;
    reloadNeeded: void;
    streamEnd: { responseId: string };
}

type VoidPPEvent = keyof VoidPPEventMap;

function api() { return U; }

export function subscribe<E extends VoidPPEvent>(event: E, handler: (data: VoidPPEventMap[E]) => void): () => void {
    return api().subscribe(event, handler);
}

export function dispatch<E extends VoidPPEvent>(event: E, ...args: VoidPPEventMap[E] extends void ? [] : [data: VoidPPEventMap[E]]): void {
    return api().dispatch(event, args[0]);
}
