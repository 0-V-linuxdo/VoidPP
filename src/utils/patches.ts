/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import type { ReplaceFn } from "@utils/types";

const iToken = "(?:[A-Za-z_$][\\w$]*)";

export function canonicalizeMatch<T extends RegExp | string>(match: T): T {
    if (typeof match === "string") {
        const canon = match.replaceAll(/#{i18n::([^}]+)}/g, (_, key: string) => `"${key}"`);
        return (canon === match ? match : canon) as T;
    }

    const { source } = match;
    let canonSource = source.replaceAll(/#{i18n::([^}]+)}/g, (_, key: string) => `"${key.replaceAll(".", "\\.")}"`);
    canonSource = canonSource.replaceAll(/\\jsx\{([^}]*)\}/g, (_, comp: string) => `\\(0,\\i\\.jsxs?\\)\\(${comp},`);
    canonSource = canonSource.replaceAll(/\\jsx(?![\w{])/g, "\\(0,\\i\\.jsxs?\\)\\(");
    canonSource = canonSource.replaceAll(/\\c\{(\d+)\}/g, (_, n: string) => `\\(0,\\i\\.c\\)\\(${n}\\)`);
    canonSource = canonSource.replaceAll(/\\c(?![\w{])/g, "\\(0,\\i\\.c\\)\\(\\d+\\)");
    canonSource = canonSource.replaceAll(/(\\*)\\i/g, (_m, leadingEscapes: string) => (leadingEscapes.length % 2 === 0 ? `${leadingEscapes}${iToken}` : `${leadingEscapes}\\i`));
    canonSource = canonSource.replaceAll(/\\e\{(\w+)\}/g, (_, name) => `["']${name}["'],(?:\\d+,|\\(\\)=>${iToken})`);

    if (canonSource === source) return match;

    const canonRegex = new RegExp(canonSource, match.flags);
    canonRegex.toString = match.toString.bind(match);
    return canonRegex as T;
}

export function canonicalizeReplace<T extends string | ReplaceFn>(replace: T, pluginPath: string): T {
    if (typeof replace !== "function") return replace.replaceAll("$self", pluginPath) as T;

    return ((match: string, ...groups: string[]) => replace(match, ...groups).replaceAll("$self", pluginPath)) as ReplaceFn as T;
}

export function countCaptureGroups(matchStr: string): number {
    let count = 0;
    let inCharClass = false;
    for (let i = 0; i < matchStr.length; i++) {
        if (matchStr[i] === "\\" && i + 1 < matchStr.length) {
            i++;
            continue;
        }
        if (inCharClass) {
            if (matchStr[i] === "]") inCharClass = false;
            continue;
        }
        if (matchStr[i] === "[") {
            inCharClass = true;
            continue;
        }
        if (matchStr[i] === "(") {
            if (matchStr[i + 1] !== "?") count++;
            else if (matchStr[i + 2] === "<" && matchStr[i + 3] !== "!" && matchStr[i + 3] !== "=") count++;
        }
    }
    return count;
}

const RE_BACKREF = /\$(\d+)/g;

export const invalidBackrefs = (replaceStr: string, groups: number): number[] =>
    [...replaceStr.matchAll(RE_BACKREF)].map(m => Number(m[1])).filter(n => n > groups);

export const MAX_CAPTURE_WARN = 5;

export function lintPatchMatch(matchStr: string, replaceStr?: string): { severity: "error" | "warn"; message: string; fix?: string }[] {
    const warnings: { severity: "error" | "warn"; message: string; fix?: string }[] = [];
    if (/(?<!\\)\.\+/.test(matchStr)) warnings.push({ severity: "error", message: "Unbounded .+ gap", fix: "Use .{0,N}" });
    if (/(?<!\\)\.\*/.test(matchStr)) warnings.push({ severity: "error", message: "Unbounded .* gap", fix: "Use .{0,N}" });
    const groups = countCaptureGroups(matchStr);
    if (groups > MAX_CAPTURE_WARN) warnings.push({ severity: "warn", message: `${groups} capture groups`, fix: "Use (?:...) for unused groups" });
    if (replaceStr) {
        for (const n of invalidBackrefs(replaceStr, groups)) warnings.push({ severity: "error", message: `$${n} referenced but only ${groups} groups` });
    }
    return warnings;
}
