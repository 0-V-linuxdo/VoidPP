/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { existsSync, readdirSync, readFileSync, statSync } from "fs";
import { resolve } from "path";

import { parseArg, positionOf, skipBalanced, walkObjectEntries } from "./ast";

interface SourceSpan {
    file: string;
    line: number;
    col: number;
    length?: number;
}

interface MatchLiteral {
    kind: "string" | "regex";
    value: string;
    regex?: RegExp;
    raw: string;
    span: SourceSpan;
}

export interface PatchSpec {
    plugin: string;
    file: string;
    span: SourceSpan;
    find: MatchLiteral[];
    replacement: ReplacementSpec[];
    all: boolean;
    group: boolean;
    noWarn: boolean;
}

export interface ReplacementSpec {
    match: MatchLiteral;
    replace: { kind: "string" | "function"; value: string; raw: string; span: SourceSpan };
    noWarn: boolean;
}

const PLUGIN_DIR = resolve("src/plugins");
const NAME_RE = /name:\s*"([^"]+)"/;

export function scanPluginIndexFiles(): string[] {
    const out: string[] = [];
    if (!existsSync(PLUGIN_DIR)) return out;
    for (const name of readdirSync(PLUGIN_DIR)) {
        const dir = resolve(PLUGIN_DIR, name);
        if (!statSync(dir).isDirectory()) continue;
        pushIndex(dir, out);
        for (const sub of readdirSync(dir)) {
            const subDir = resolve(dir, sub);
            if (statSync(subDir).isDirectory()) pushIndex(subDir, out);
        }
    }
    return out;
}

function pushIndex(dir: string, out: string[]): void {
    for (const ext of [".tsx", ".ts"]) {
        const p = resolve(dir, `index${ext}`);
        if (existsSync(p)) { out.push(p); return; }
    }
}


function pluginNameFromSource(src: string, fallback: string): string {
    const idx = src.indexOf("definePlugin(");
    if (idx === -1) return fallback;
    return src.slice(idx).match(NAME_RE)?.[1] ?? fallback;
}

function litToFindEntry(raw: string, span: SourceSpan): MatchLiteral | null {
    const a = parseArg(raw);
    if (a.kind === "string") return { kind: "string", value: a.value ?? "", raw, span };
    if (a.kind === "regex") {
        try { return { kind: "regex", value: a.raw, regex: new RegExp(a.regex!.pattern, a.regex!.flags), raw, span }; }
        catch { return null; }
    }
    return null;
}

function litToReplace(raw: string, span: SourceSpan): ReplacementSpec["replace"] {
    const a = parseArg(raw);
    if (a.kind === "string") return { kind: "string", value: a.value ?? "", raw, span };
    return { kind: "function", value: a.raw, raw, span };
}

export function extractPatches(file: string): PatchSpec[] {
    const src = readFileSync(file, "utf-8");
    const patchesIdx = src.indexOf("patches:");
    if (patchesIdx === -1) return [];
    const bracketStart = src.indexOf("[", patchesIdx);
    if (bracketStart === -1) return [];
    const bracketEnd = skipBalanced(src, bracketStart, "[", "]");
    if (bracketEnd === src.length) return [];

    const pluginName = pluginNameFromSource(src, file);
    const body = src.slice(bracketStart + 1, bracketEnd - 1);
    const bodyOffset = bracketStart + 1;
    const out: PatchSpec[] = [];

    let i = 0;
    while (i < body.length) {
        while (i < body.length && (body[i] === "," || /\s/.test(body[i]))) i++;
        if (body[i] !== "{") { i++; continue; }
        const objStart = i;
        const objEnd = skipBalanced(body, objStart, "{", "}");
        if (objEnd === body.length) break;

        const patch = buildPatchFromObject(body.slice(objStart + 1, objEnd - 1), bodyOffset + objStart + 1, src, file, pluginName);
        if (patch) out.push(patch);
        i = objEnd;
    }
    return out;
}

function buildPatchFromObject(innerBody: string, innerAbs: number, src: string, file: string, pluginName: string): PatchSpec | null {
    const entries = walkObjectEntries(innerBody);
    const findEntries: PatchSpec["find"] = [];
    const replacements: ReplacementSpec[] = [];
    let all = false;
    let group = false;
    let noWarn = false;
    let firstFindSpan: SourceSpan | null = null;

    for (const e of entries) {
        const absOff = innerAbs + e.valueOffset;
        const pos = positionOf(src, absOff);
        const span: SourceSpan = { file, line: pos.line, col: pos.col, length: e.value.length };
        switch (e.key) {
            case "find": {
                firstFindSpan ??= span;
                const a = parseArg(e.value);
                if (a.kind === "array") {
                    for (const item of a.array ?? []) {
                        const subAbs = absOff + e.value.indexOf(item.raw);
                        const sp = positionOf(src, subAbs);
                        const entry = litToFindEntry(item.raw, { file, line: sp.line, col: sp.col, length: item.raw.length });
                        if (entry) findEntries.push(entry);
                    }
                } else {
                    const entry = litToFindEntry(e.value, span);
                    if (entry) findEntries.push(entry);
                }
                break;
            }
            case "replacement": {
                const a = parseArg(e.value);
                if (a.kind === "array") {
                    for (const item of a.array ?? []) {
                        const sub = parseReplacementObject(item.raw, absOff + e.value.indexOf(item.raw), src, file);
                        if (sub) replacements.push(sub);
                    }
                } else {
                    const single = parseReplacementObject(e.value, absOff, src, file);
                    if (single) replacements.push(single);
                }
                break;
            }
            case "all": all = /^\s*true\b/.test(e.value); break;
            case "group": group = /^\s*true\b/.test(e.value); break;
            case "noWarn": noWarn = /^\s*true\b/.test(e.value); break;
        }
    }

    if (!findEntries.length || !replacements.length) return null;
    return { plugin: pluginName, file, span: firstFindSpan ?? { file, line: 1, col: 1 }, find: findEntries, replacement: replacements, all, group, noWarn };
}

function parseReplacementObject(raw: string, offsetAbs: number, src: string, file: string): ReplacementSpec | null {
    const trimmed = raw.trim();
    if (!trimmed.startsWith("{")) return null;
    const body = trimmed.slice(1, -1);
    const bodyOffsetAbs = offsetAbs + raw.indexOf(trimmed) + 1;
    const entries = walkObjectEntries(body);
    let match: ReplacementSpec["match"] | null = null;
    let replace: ReplacementSpec["replace"] | null = null;
    let noWarn = false;
    for (const e of entries) {
        const absOff = bodyOffsetAbs + e.valueOffset;
        const pos = positionOf(src, absOff);
        const span: SourceSpan = { file, line: pos.line, col: pos.col, length: e.value.length };
        if (e.key === "match") match = litToFindEntry(e.value, span);
        else if (e.key === "replace") replace = litToReplace(e.value, span);
        else if (e.key === "noWarn") noWarn = /^\s*true\b/.test(e.value);
    }
    if (!match || !replace) return null;
    return { match, replace, noWarn };
}


export function collectAllPatches(): PatchSpec[] {
    const out: PatchSpec[] = [];
    for (const file of scanPluginIndexFiles()) out.push(...extractPatches(file));
    return out;
}
