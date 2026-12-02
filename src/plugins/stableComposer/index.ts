/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { TextCursorInputIcon } from "@components/icons";
import { Devs } from "@utils/constants";
import definePlugin from "@utils/types";

interface Extension {
    name?: string;
}

let cachedDeps: [unknown, unknown] | null = null;
let cachedSig = "";

function sigOf(value: unknown): string {
    if (Array.isArray(value)) {
        return `a:${value.length}:${value.map((item: { name?: string } | undefined) => item?.name ?? typeof item).join(",")}`;
    }
    if (value && typeof value === "object" && "name" in value) return `n:${(value as { name?: string }).name ?? "?"}`;
    if (typeof value === "function") return `f:${value.name || value.length}`;
    return `s:${String(value)}`;
}

export default definePlugin({
    name: "StableComposer",
    icon: TextCursorInputIcon,
    description: "Stop the Grok composer from destroying and recreating its editor when the extension list is rebuilt unchanged, which was resetting the caret and breaking IME composition.",
    authors: [Devs.p],
    tags: ["composer"],
    enabledByDefault: true,

    _deps(extensions: Extension[], mention: unknown): [unknown, unknown] {
        const sig = `${sigOf(extensions)}|${sigOf(mention)}`;
        if (cachedDeps && sig === cachedSig) return cachedDeps;
        cachedSig = sig;
        cachedDeps = [extensions, mention];
        return cachedDeps;
    },

    patches: [
        {
            find: "immediatelyRender:!0",
            noWarn: true,
            replacement: {
                match: /(immediatelyRender:!0,extensions:\i[\s\S]{0,500}?)(\i)=\[(\i),(\i)\](?=,\i\[\d+\]=\3,\i\[\d+\]=\4,\i\[\d+\]=\2\):\2=\i\[\d+\];let \i=\(0,\i\.\i\)\(\i,\2\))/,
                replace: "$1$2=$self._deps($3,$4)",
            },
        },
        {
            find: "transformPastedHTML:",
            all: true,
            noWarn: true,
            replacement: [
                {
                    match: /(transformPastedHTML:\i(?:\.\i)?\}?,)\[(\i),(\i)\]\)/,
                    replace: "$1$self._deps($2,$3))",
                    noWarn: true,
                },
                {
                    match: /(transformPastedHTML:\i(?:\.\i)?\}[\s\S]{0,500}?)(\i)=\[(\i),(\i)\](?=,\i\[\d+\]=\3,\i\[\d+\]=\4,\i\[\d+\]=\2\):\2=\i\[\d+\];let \i=\(0,\i\.\i\)\(\i,\2\))/,
                    replace: "$1$2=$self._deps($3,$4)",
                    noWarn: true,
                },
            ],
        },
    ],
});
