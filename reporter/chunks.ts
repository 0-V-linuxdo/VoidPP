/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { skipBalanced, skipToTopLevelComma } from "./ast";

export function parseModulesFromChunk(src: string): Array<{ id: number; offset: number; length: number }> {
    const out: Array<{ id: number; offset: number; length: number }> = [];
    const pushIdx = src.indexOf(".push([");
    if (pushIdx === -1) return out;
    const arrayStart = src.indexOf("[", pushIdx);
    if (arrayStart === -1) return out;
    const arrayEnd = skipBalanced(src, arrayStart, "[", "]");
    if (arrayEnd === src.length) return out;

    let i = skipToTopLevelComma(src, arrayStart + 1, arrayEnd);
    while (i < arrayEnd) {
        if (src[i] === ",") i++;
        while (i < arrayEnd && /\s/.test(src[i])) i++;
        if (i >= arrayEnd) break;

        const ids: number[] = [];
        while (i < arrayEnd && /[0-9]/.test(src[i])) {
            const idStart = i;
            while (i < arrayEnd && /[0-9]/.test(src[i])) i++;
            if ((src[i] === "e" || src[i] === "E") && /[0-9]/.test(src[i + 1])) {
                i++;
                while (i < arrayEnd && /[0-9]/.test(src[i])) i++;
            }
            ids.push(Number(src.slice(idStart, i)));
            let lookahead = i;
            while (lookahead < arrayEnd && /\s/.test(src[lookahead])) lookahead++;
            if (src[lookahead] !== ",") break;
            let peek = lookahead + 1;
            while (peek < arrayEnd && /\s/.test(src[peek])) peek++;
            if (/[0-9]/.test(src[peek])) { i = peek; continue; }
            i = peek;
            break;
        }
        if (!ids.length) break;

        while (i < arrayEnd && /\s/.test(src[i])) i++;
        const factoryStart = i;
        const factoryEnd = skipToTopLevelComma(src, factoryStart, arrayEnd);
        if (factoryEnd > factoryStart) {
            for (const id of ids) out.push({ id, offset: factoryStart, length: factoryEnd - factoryStart });
        }
        i = factoryEnd;
    }
    return out;
}
