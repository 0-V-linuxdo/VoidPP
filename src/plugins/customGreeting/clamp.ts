/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

export const ELLIPSIS = "…";

const CJK_RE = /[\u3040-\u30ff\u3400-\u9fff\uf900-\ufaff\uac00-\ud7af]/;

function tokens(text: string): string[] {
    return text.trim().split(/\s+/).filter(Boolean);
}

export function clampToWidth(text: string, maxPx: number, measure: (s: string) => number): string {
    if (!(maxPx > 0) || measure(text) <= maxPx) return text;
    const trimmed = text.trim();
    const words = tokens(trimmed);
    for (let n = words.length - 1; n >= 1; n--) {
        const candidate = `${words.slice(0, n).join(" ")} ${ELLIPSIS}`;
        if (measure(candidate) <= maxPx) return candidate;
    }
    if (CJK_RE.test(trimmed)) {
        const chars = Array.from(trimmed);
        for (let n = chars.length - 1; n >= 1; n--) {
            const candidate = `${chars.slice(0, n).join("").trimEnd()}${ELLIPSIS}`;
            if (measure(candidate) <= maxPx) return candidate;
        }
    }
    return ELLIPSIS;
}
