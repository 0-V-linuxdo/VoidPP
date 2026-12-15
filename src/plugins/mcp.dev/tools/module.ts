/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { plugins } from "@api/PluginManager";
import { getModuleCache, getRuntimeFactoryRegistry, getRuntimeModuleCache, patches, patchStats } from "@turbopack/patchTurbopack";
import {
    extractAndLoadChunks,
    filters,
    find,
    findAll,
    findBulk,
    findComponentByCode,
    findCssClasses,
    findExportedComponent,
    findModuleFactory,
    findModuleId as findModuleIdByCode,
    findStore,
    importModule,
    requireModule,
} from "@turbopack/turbopack";

import { MODULE } from "./constants";
import type { DiffChunk, FilterDef, FilterFn, ModuleArgs } from "./types";
import {
    asError,
    attachPatchInfo,
    clampConfig,
    createGenerationalCache,
    describeKeys,
    dispatch,
    errorMessage,
    extractSuggestAnchors,
    findModuleId,
    getAllFactorySources,
    getFactorySource,
    getFactorySourceCache,
    getPatchedSource,
    getPatchInfo,
    isObject,
    moduleNotFound,
    pageBounds,
    re,
    requireCode,
    requireId,
    requireModuleExports,
    serialize,
} from "./utils";

function findSharedFactoryIds(id: number, src: string): number[] {
    const cache = getFactorySourceCache();
    const siblings: number[] = [];
    for (const [fid, fsrc] of cache) {
        if (fid !== id && fsrc === src) siblings.push(fid);
    }
    return siblings;
}

function attachSharedInfo(result: Record<string, unknown>, siblings: number[]): void {
    result.sharedWith = siblings.slice(0, MODULE.MAX_SHARED_WITH);
    if (siblings.length > MODULE.MAX_SHARED_WITH) result.sharedTotal = siblings.length;
}

function attachModuleMetadata(result: Record<string, unknown>, id: number): void {
    const src = getFactorySource(id);
    if (src) {
        result.len = src.length;
        const siblings = findSharedFactoryIds(id, src);
        if (siblings.length) attachSharedInfo(result, siblings);
    }
    attachPatchInfo(result, id);
}

function moduleResult(mod: unknown, depth = 1): Record<string, unknown> {
    const moduleId = findModuleId(mod);
    const result: Record<string, unknown> = { id: moduleId, exports: serialize(mod, depth) };
    if (moduleId != null) attachModuleMetadata(result, moduleId);
    return result;
}

const whereUsedCacheHolder = createGenerationalCache(
    () => {
        const registry = getRuntimeFactoryRegistry();
        if (!registry) return new Map<number, Array<{ id: number; n: number }>>();

        const index = new Map<number, Array<{ id: number; n: number }>>();
        const importRe = re.turbopackImport();
        const sourceCache = getFactorySourceCache();

        for (const [moduleId] of registry) {
            const src = sourceCache.get(moduleId);
            if (!src) continue;
            const counts = new Map<number, number>();
            importRe.lastIndex = 0;
            let m: RegExpExecArray | null;
            while ((m = importRe.exec(src)) !== null) {
                const depId = Number(m[1]);
                if (depId !== moduleId) counts.set(depId, (counts.get(depId) ?? 0) + 1);
            }
            for (const [depId, count] of counts) {
                let list = index.get(depId);
                if (!list) {
                    list = [];
                    index.set(depId, list);
                }
                list.push({ id: moduleId, n: count });
            }
        }

        for (const list of index.values()) list.sort((a, b) => b.n - a.n);
        return index;
    },
    () => getFactorySourceCache().size,
);
export const clearWhereUsedCache = whereUsedCacheHolder.clear;

function isFunctionBrace(src: string, braceIdx: number): boolean {
    let j = braceIdx - 1;
    while (j >= 0 && (src[j] === " " || src[j] === "\t")) j--;
    if (j < 0) return false;
    const ch = src[j];
    if (ch === ")" || ch === ">") return true;
    return ch !== "," && ch !== "(" && ch !== ":" && ch !== "[";
}

function skipQuote(src: string, i: number): number {
    const q = src[i];
    for (let j = i + 1; j < src.length; j++) {
        if (src[j] === "\\") { j++; continue; }
        if (src[j] === q) return j;
    }
    return src.length - 1;
}

function extractFunctionAt(src: string, patternIdx: number): { start: number; end: number } | null {
    let openBrace = -1;
    let hitSemicolon = false;
    const forwardLimit = Math.min(src.length, patternIdx + MODULE.FUNCTION_AT_FORWARD);
    for (let i = patternIdx; i < forwardLimit; i++) {
        const ch = src[i];
        if (ch === '"' || ch === "'" || ch === "`") { i = skipQuote(src, i); continue; }
        if (ch === "{") {
            if (isFunctionBrace(src, i)) {
                openBrace = i;
                break;
            }
            let depth = 1;
            let k = i + 1;
            while (k < src.length && depth > 0) {
                const kc = src[k];
                if (kc === '"' || kc === "'" || kc === "`") { k = skipQuote(src, k) + 1; continue; }
                if (kc === "{") depth++;
                else if (kc === "}") depth--;
                k++;
            }
            i = k - 1;
            continue;
        }
        if (ch === "}" || ch === ";") {
            hitSemicolon = ch === ";";
            break;
        }
    }

    if (openBrace < 0 && hitSemicolon) {
        const lookback = src.slice(Math.max(0, patternIdx - MODULE.FUNCTION_AT_LOOKBACK), patternIdx);
        const arrowIdx = lookback.lastIndexOf("=>");
        if (arrowIdx >= 0) {
            const arrowAbsIdx = Math.max(0, patternIdx - MODULE.FUNCTION_AT_LOOKBACK) + arrowIdx;
            const between = src.slice(arrowAbsIdx + 2, patternIdx);
            if (!between.includes("{")) {
                let headerStart = arrowAbsIdx;
                while (headerStart > 0 && patternIdx - headerStart < MODULE.FUNCTION_AT_HEADER_MAX) {
                    const ch = src[headerStart - 1];
                    if (ch === ";" || ch === "}" || ch === "\n") break;
                    headerStart--;
                }
                let end = patternIdx;
                while (end < src.length && src[end] !== ";") {
                    const ec = src[end];
                    if (ec === '"' || ec === "'" || ec === "`") { end = skipQuote(src, end) + 1; continue; }
                    end++;
                }
                if (end < src.length) end++;
                return { start: headerStart, end };
            }
        }
    }

    if (openBrace < 0) {
        let braceCount = 0;
        for (let i = patternIdx; i >= 0; i--) {
            const ch = src[i];
            if (ch === '"' || ch === "'" || ch === "`") {
                let j = i - 1;
                while (j >= 0 && src[j] !== ch) {
                    if (src[j] === "\\" && j > 0) j--;
                    j--;
                }
                i = j + 1;
                continue;
            }
            if (ch === "}") braceCount++;
            else if (ch === "{") {
                if (braceCount > 0) braceCount--;
                else {
                    openBrace = i;
                    break;
                }
            }
        }
    }
    if (openBrace < 0) return null;

    let headerStart = openBrace;
    while (headerStart > 0 && openBrace - headerStart < MODULE.FUNCTION_AT_HEADER_MAX) {
        const ch = src[headerStart - 1];
        if (ch === ";" || ch === "}" || ch === "\n") break;
        headerStart--;
    }

    let fnEnd = openBrace + 1;
    let braceCount = 1;
    while (fnEnd < src.length && braceCount > 0) {
        const ch = src[fnEnd];
        if (ch === '"' || ch === "'" || ch === "`") { fnEnd = skipQuote(src, fnEnd) + 1; continue; }
        if (ch === "{") braceCount++;
        else if (ch === "}") braceCount--;
        fnEnd++;
    }

    return { start: headerStart, end: fnEnd };
}

const isFn = (v: unknown) => typeof v === "function";
const FILTER_BUILDERS: Record<string, (v: unknown) => boolean> = {
    fn: isFn,
    function: isFn,
    string: v => typeof v === "string",
    number: v => typeof v === "number",
    boolean: v => typeof v === "boolean",
    object: v => isObject(v),
    array: v => Array.isArray(v),
    component: v => typeof v === "function" || (v != null && typeof v === "object" && (v as Record<string, unknown>).$$typeof != null),
};

const VALID_FILTER_TYPES = `${Object.keys(FILTER_BUILDERS).join(", ")}, hasProps:a,b, code:pattern`;

function buildFilter(filterType: string): FilterFn | string {
    const builtin = FILTER_BUILDERS[filterType];
    if (builtin) return builtin;
    if (filterType.startsWith("hasProps:")) return filters.byProps(...filterType.slice(9).split(","));
    if (filterType.startsWith("code:")) return filters.byCode(filterType.slice(5));
    return `Unknown filter type "${filterType}". Valid types: ${VALID_FILTER_TYPES}`;
}

function findDiffs(orig: string, patched: string, budget: number): DiffChunk[] {
    const pad = MODULE.DIFF_CONTEXT_PAD;
    const diffs: DiffChunk[] = [];
    let used = 0;
    let oi = 0;
    let pi = 0;

    while (oi < orig.length && pi < patched.length && used < budget) {
        if (orig[oi] === patched[pi]) {
            oi++;
            pi++;
            continue;
        }

        const origCtxStart = Math.max(0, oi - pad);
        const patchCtxStart = Math.max(0, pi - pad);

        let oe = oi;
        let pe = pi;
        const scan = Math.min(orig.length - oi, patched.length - pi, MODULE.DIFF_SCAN_LIMIT);
        let resynced = false;
        for (let len = 1; len < scan; len++) {
            const origSlice = orig.slice(oi + len, oi + len + MODULE.DIFF_RESYNC_SLICE);
            if (origSlice.length < MODULE.DIFF_RESYNC_SLICE) break;
            const pj = patched.indexOf(origSlice, pi);
            if (pj !== -1) {
                oe = oi + len;
                pe = pj;
                resynced = true;
                break;
            }
            const patchSlice = patched.slice(pi + len, pi + len + MODULE.DIFF_RESYNC_SLICE);
            if (patchSlice.length < MODULE.DIFF_RESYNC_SLICE) break;
            const oj = orig.indexOf(patchSlice, oi);
            if (oj !== -1) {
                oe = oj;
                pe = pi + len;
                resynced = true;
                break;
            }
        }

        if (!resynced) {
            diffs.push({ at: oi, orig: orig.slice(origCtxStart, oi + MODULE.DIFF_UNSYNCED_CONTEXT), patched: patched.slice(patchCtxStart, pi + MODULE.DIFF_UNSYNCED_CONTEXT) });
            break;
        }

        const origChunk = orig.slice(origCtxStart, Math.min(oe + pad, orig.length));
        const patchChunk = patched.slice(patchCtxStart, Math.min(pe + pad, patched.length));
        used += origChunk.length + patchChunk.length;
        diffs.push({ at: oi, orig: origChunk, patched: patchChunk });
        oi = oe;
        pi = pe;
    }

    return diffs;
}

function resolveFilter(args: FilterDef): { filter: FilterFn; type: string } | { error: string } {
    if (args.storeName) return { filter: filters.byStoreName(args.storeName), type: "storeName" };
    if (args.displayName) return { filter: filters.byDisplayName(args.displayName), type: "displayName" };
    if (args.code?.length && args.componentByCode) return { filter: filters.componentByCode(...args.code), type: "componentByCode" };
    if (args.props?.length) return { filter: filters.byProps(...args.props), type: "props" };
    if (args.code?.length) return { filter: filters.byCode(...args.code), type: "code" };
    return { error: "Provide props, code, displayName, or storeName." };
}

function requireFactorySource(id: number | undefined): { src: string; id: number } | { error: string } {
    if (id == null) return { error: "Provide module id." };
    const src = getFactorySource(id);
    if (!src) return { error: moduleNotFound(id) };
    return { src, id };
}

function actionStats(): unknown {
    const cache = getModuleCache();
    const registry = getRuntimeFactoryRegistry();
    const rtCache = getRuntimeModuleCache();
    const rtSize = rtCache ? Object.keys(rtCache).length : 0;

    let stale = 0;
    let missing = 0;
    if (rtCache) {
        for (const rid in rtCache) {
            const mod = rtCache[rid];
            if (mod?.exports == null) continue;
            const numId = Number(rid);
            if (!cache.has(numId)) missing++;
            else if (cache.get(numId) !== mod.exports) stale++;
        }
    }

    return {
        cached: cache.size,
        factories: registry?.size ?? 0,
        plugins: Object.keys(plugins).length,
        rt: rtSize,
        stale,
        missing,
        patches: patches.length,
        applied: patchStats.applied,
        errors: patchStats.errors,
        noEffect: patchStats.noEffect,
        runtimeFallbacks: patchStats.runtimeFallbacks,
        patched: patchStats.patchedModules.size,
    };
}

function actionFind(args: ModuleArgs): unknown {
    const { props, code } = args;
    let mod: unknown = null;
    let filterType = "";
    if (args.storeName) {
        mod = findStore(args.storeName);
        filterType = "storeName";
    } else if (code?.length && args.componentByCode) {
        mod = findComponentByCode(...code);
        filterType = "componentByCode";
    } else {
        const resolved = resolveFilter(args);
        if ("error" in resolved) return resolved;
        mod = find(resolved.filter);
        filterType = resolved.type;
    }
    if (!mod) {
        const cache = getModuleCache();
        if (filterType === "props" && props?.length) {
            let partial = 0;
            let onDefault = 0;
            for (const [, exports] of cache) {
                if (exports == null || typeof exports !== "object") continue;
                try {
                    const exp = exports as Record<string, unknown>;
                    if (props.some((p: string) => exp[p] !== undefined)) partial++;
                    const def = exp.default;
                    if (def != null && typeof def === "object" && props.every((p: string) => (def as Record<string, unknown>)[p] !== undefined)) onDefault++;
                } catch {}
            }
            if (onDefault) return { error: `${onDefault} module(s) have [${props}] on .default, not top-level` };
            if (partial) return { error: `${partial} modules have some of [${props}] but not all` };
        }
        if (filterType === "code") return { error: `No match in ${cache.size} modules`, hint: "find with code searches exported function toString(), not factory source. Use search tool or findByFactory to search factory source instead." };
        if (filterType === "componentByCode") return { error: `No match in ${cache.size} modules`, hint: "componentByCode checks function source, $$typeof.type, and .render. Use search tool for factory source." };
        if (filterType === "storeName") return { error: `No store "${args.storeName}" found`, hint: "storeName is case-sensitive and auto-prefixes 'use'/suffixes 'Store' (e.g. 'ChatPage' \u2192 useChatPageStore). Use the store tool's list action to see all stores, or the store tool with a partial query for fuzzy matching." };
        return { error: `No match in ${cache.size} modules` };
    }
    const result = moduleResult(mod);
    if (filterType === "storeName" && typeof (mod as Record<string, unknown>).getState === "function") {
        try {
            const state = (mod as { getState(): Record<string, unknown> }).getState();
            if (state && typeof state === "object") result.stateKeys = Object.keys(state);
        } catch {}
    }
    return result;
}

function actionFindAll(args: ModuleArgs): unknown {
    const resolved = resolveFilter(args);
    if ("error" in resolved) return resolved;
    const mods = findAll(resolved.filter);
    if (!mods.length) return [];
    const { off, cap } = pageBounds(args, { default: MODULE.DEFAULT_FIND_ALL, max: MODULE.MAX_FIND_ALL });
    const sliced = mods.slice(off, off + cap);
    const results = sliced.map(m => moduleResult(m));
    if (mods.length > off + cap) results.push({ truncated: mods.length, showing: `${off}-${off + sliced.length}` });
    return results;
}

function actionFindBulk(args: ModuleArgs): unknown {
    const filterDefs = args.filters;
    if (!Array.isArray(filterDefs) || filterDefs.length < 2) return { error: "Provide filters array (2+), each: {props?, code?, displayName?, storeName?}." };
    const resolvedFilters = filterDefs.map(def => resolveFilter(def));
    const invalid = resolvedFilters.findIndex(f => "error" in f);
    if (invalid !== -1) return { error: `Filter[${invalid}] needs props, code, displayName, or storeName` };
    const filterFns: FilterFn[] = [];
    for (const f of resolvedFilters) if ("filter" in f) filterFns.push(f.filter);
    const results = findBulk(...filterFns);
    return results.map((m, i) => {
        if (!m) {
            const def = filterDefs[i];
            return { i, found: false, filter: def.props?.length ? { props: def.props } : { code: def.code } };
        }
        return { i, ...moduleResult(m) };
    });
}

function actionFindComponent(args: ModuleArgs): unknown {
    const { props, code } = args;
    let comp: unknown = null;
    if (code?.length) {
        comp = findComponentByCode(...code);
        if (!comp) return { error: `No component matching code [${code}]. componentByCode checks function source, $$typeof.type, and .render.` };
    } else if (props?.length) {
        comp = findExportedComponent(...props);
        if (!comp) return { error: `No component "${props[0]}". Try code param for source matching, react find, or search factory source.` };
    } else {
        return { error: "Provide component name(s) in props, or code strings in code." };
    }
    const moduleId = findModuleId(comp);
    const fn = comp as { displayName?: string; name?: string };
    const result: Record<string, unknown> = { id: moduleId, name: fn.displayName ?? fn.name ?? props?.[0] ?? null };
    if (moduleId != null) {
        attachModuleMetadata(result, moduleId);
        const exports = getModuleCache().get(moduleId);
        if (exports && typeof exports === "object") result.keys = Object.keys(exports as object).slice(0, MODULE.EXPORT_KEYS_SLICE);
    }
    return result;
}

function actionFindModuleId(args: ModuleArgs): unknown {
    const codeCheck = requireCode(args.code);
    if ("error" in codeCheck) return codeCheck;
    const { code } = codeCheck;
    const foundId = findModuleIdByCode(...code);
    if (foundId == null) return { error: `No factory matches [${code}]` };
    const result: Record<string, unknown> = { id: foundId, loaded: getModuleCache().has(foundId) };
    attachModuleMetadata(result, foundId);
    return result;
}

function actionExports(args: ModuleArgs): unknown {
    const idCheck = requireId(args.id);
    if ("error" in idCheck) return idCheck;
    const { id } = idCheck;
    const check = requireModuleExports(id);
    if ("error" in check) return check;
    const { exports } = check;
    const target = (exports != null && typeof exports === "object" ? exports : { default: exports }) as Record<string, unknown>;
    return describeKeys(target, clampConfig(args.limit, MODULE.DEFAULT_EXPORT_KEYS, MODULE.MAX_EXPORT_KEYS));
}

function actionSource(args: ModuleArgs): unknown {
    const idCheck = requireId(args.id);
    if ("error" in idCheck) return idCheck;
    const { id } = idCheck;
    const patchedCode = args.patched ? getPatchedSource(id) : null;
    const src = patchedCode ?? getFactorySource(id);
    if (!src) return { error: moduleNotFound(id) };
    const cap = clampConfig(args.limit, MODULE.DEFAULT_SOURCE_LIMIT, MODULE.MAX_SOURCE_LIMIT);
    const rawOffset = Math.floor(args.offset ?? 0);
    const offsetClamped = rawOffset < 0 || rawOffset > src.length;
    let start = Math.max(0, Math.min(rawOffset, src.length));
    let searchIdx = -1;
    if (args.search) {
        searchIdx = src.indexOf(args.search, start);
        if (searchIdx === -1) return { len: src.length, searchNotFound: args.search };
        start = Math.max(0, searchIdx - MODULE.SEARCH_CONTEXT_PAD);
    }
    const result: Record<string, unknown> = { len: src.length, at: start, src: src.slice(start, start + cap) };
    if (offsetClamped) result.offsetClamped = true;
    if (src.length > cap) result.hint = `Showing ${cap}/${src.length} chars. Use offset/search to paginate, or increase limit.`;
    if (args.search) {
        result.searchAt = searchIdx - start;
        let occurrences = 0;
        let pos = 0;
        while ((pos = src.indexOf(args.search, pos)) !== -1) {
            occurrences++;
            pos += args.search.length || 1;
        }
        if (occurrences > 1) result.searchOccurrences = occurrences;
    }
    if (patchedCode) result.patched = true;
    attachPatchInfo(result, id);
    const origSrc = patchedCode ? getFactorySource(id) : src;
    if (origSrc) {
        const siblingIds = findSharedFactoryIds(id, origSrc);
        if (siblingIds.length) attachSharedInfo(result, siblingIds);
    }
    return result;
}

function actionImports(args: ModuleArgs): unknown {
    const factory = requireFactorySource(args.id);
    if ("error" in factory) return factory;
    const { src, id } = factory;
    const sync = new Set<number>();
    const async = new Set<number>();
    const syncRe = re.turbopackSyncImport();
    const asyncRe = re.turbopackAsyncImport();
    let m: RegExpExecArray | null;
    while ((m = syncRe.exec(src)) !== null) sync.add(Number(m[1]));
    while ((m = asyncRe.exec(src)) !== null) async.add(Number(m[1]));
    const cache = getModuleCache();
    const syncArr = [...sync];
    const result: Record<string, unknown> = { id, sync: syncArr, loaded: syncArr.filter(dep => cache.has(dep)).length };
    if (async.size) {
        const asyncArr = [...async];
        result.async = asyncArr;
        result.asyncLoaded = asyncArr.filter(dep => cache.has(dep)).length;
    }
    return result;
}

function actionNamedExports(args: ModuleArgs): unknown {
    const factory = requireFactorySource(args.id);
    if ("error" in factory) return factory;
    const { src, id } = factory;
    const named: Array<{ name: string; mid?: number }> = [];
    const exportDefRe = re.turbopackExportDef();
    let m: RegExpExecArray | null;
    while ((m = exportDefRe.exec(src)) !== null) {
        const mid = m[2] ? Number(m[2]) : undefined;
        const nameRe = re.exportInner();
        let nm: RegExpExecArray | null;
        while ((nm = nameRe.exec(m[1])) !== null) {
            named.push(mid !== undefined ? { name: nm[1], mid } : { name: nm[1] });
        }
    }
    const cap = clampConfig(args.limit, MODULE.DEFAULT_NAMED_EXPORTS, MODULE.MAX_NAMED_EXPORTS);
    if (named.length <= cap) return { id, named };
    return { id, named: named.slice(0, cap), total: named.length };
}

function actionLoad(args: ModuleArgs): unknown {
    const idCheck = requireId(args.id);
    if ("error" in idCheck) return idCheck;
    const { id } = idCheck;
    const cache = getModuleCache();
    if (cache.has(id)) return { id, loaded: true, exports: serialize(cache.get(id)) };

    const registry = getRuntimeFactoryRegistry();
    if (!registry?.has(id)) return { error: `No factory for ${id}` };

    if (args.async) {
        return importModule(id).then((mod: unknown) => ({ id, loaded: true, exports: serialize(mod) }), asError);
    }

    try {
        const mod = requireModule(id);
        if (mod == null) return { error: `Module ${id} load returned null` };
        return { id, loaded: true, exports: serialize(mod) };
    } catch (e: unknown) {
        return asError(e);
    }
}

function actionLoadChunks(args: ModuleArgs): unknown {
    const { code } = args;
    if (!code?.length) return { error: "Provide code to identify the chunk-loading factory." };
    return extractAndLoadChunks(code).then((loaded: boolean) => ({ loaded }), asError);
}

function actionFindByFactory(args: ModuleArgs): unknown {
    const codeCheck = requireCode(args.code);
    if ("error" in codeCheck) return codeCheck;
    const { code } = codeCheck;
    const found = findModuleFactory(...code);
    if (!found) return { error: `No factory matches [${code}]` };
    const [factoryId] = found;
    const modCache = getModuleCache();
    const loaded = modCache.has(factoryId);
    const result: Record<string, unknown> = { id: factoryId, loaded };
    if (loaded) result.exports = serialize(modCache.get(factoryId), 1);
    attachModuleMetadata(result, factoryId);
    return result;
}

function actionMapMangled(args: ModuleArgs): unknown {
    const codeCheck = requireCode(args.code);
    if ("error" in codeCheck) return codeCheck;
    const { code } = codeCheck;
    const mapperDefs = args.mappers;
    if (!isObject(mapperDefs)) return { error: "Provide mappers: {name: filterType}. Types: fn/string/number/boolean/object/array/component/hasProps:a,b/code:pattern" };
    const found = findModuleFactory(...code);
    if (!found) return { error: `No factory matches [${code}]` };
    const [factoryId] = found;
    const cache = getModuleCache();
    if (!cache.has(factoryId)) {
        try { requireModule(factoryId); } catch (e: unknown) {
            return { id: factoryId, error: `Load failed: ${errorMessage(e)}` };
        }
        if (!cache.has(factoryId)) return { id: factoryId, error: "Not loaded." };
    }
    const exports = cache.get(factoryId);
    if (typeof exports !== "object" || exports == null) return { id: factoryId, error: "Not an object" };

    const builtFilters: Record<string, FilterFn> = {};
    for (const [name, filterType] of Object.entries(mapperDefs)) {
        if (typeof filterType !== "string") return { error: `Mapper "${name}" must be a string filter type, got ${typeof filterType}` };
        const filter = buildFilter(filterType);
        if (typeof filter === "string") return { error: filter };
        builtFilters[name] = filter;
    }

    const mapped: Record<string, unknown> = {};
    const keys: Record<string, string> = {};
    const filterEntries = Object.entries(builtFilters);
    let count = 0;
    const exp = exports as Record<string, unknown>;
    for (const key in exp) {
        if (count === filterEntries.length) break;
        let val: unknown;
        try { val = exp[key]; } catch { continue; }
        if (val == null) continue;
        for (const [filterName, filter] of filterEntries) {
            if (filterName in mapped) continue;
            try {
                if (filter(val)) {
                    mapped[filterName] = serialize(val, 1);
                    keys[filterName] = key;
                    count++;
                    break;
                }
            } catch {}
        }
    }

    return { id: factoryId, mapped, keys, unmapped: filterEntries.filter(([n]) => !(n in mapped)).map(([n]) => n) };
}

function actionCss(args: ModuleArgs): unknown {
    const { props } = args;
    if (!props?.length) return { error: "Provide CSS class names in props." };
    const classes = findCssClasses(...props);
    if (!classes || !Object.keys(classes).length) return { error: `No module exports [${props}] as CSS classes` };
    const cssModuleId = findModuleId(classes);
    const result: Record<string, unknown> = { id: cssModuleId, classes };
    if (cssModuleId != null) {
        const src = getFactorySource(cssModuleId);
        if (src) result.len = src.length;
    }
    return result;
}

function actionUnloaded(args: ModuleArgs): unknown {
    const cache = getModuleCache();
    const registry = getRuntimeFactoryRegistry();
    if (!registry) return { error: "No factory registry" };
    const sources = getFactorySourceCache();
    const unloaded: number[] = [];
    for (const [fid] of registry) {
        if (!cache.has(fid)) unloaded.push(fid);
    }
    unloaded.sort((a, b) => (sources.get(b)?.length ?? 0) - (sources.get(a)?.length ?? 0));
    const { off, cap } = pageBounds(args, { default: MODULE.DEFAULT_UNLOADED_LIMIT, max: MODULE.MAX_UNLOADED_LIMIT });
    const previewed = unloaded.slice(off, off + cap).map(uid => {
        const src = sources.get(uid);
        if (!src) return { id: uid };
        return { id: uid, len: src.length, preview: src.slice(0, MODULE.UNLOADED_PREVIEW_LENGTH) };
    });
    return { total: unloaded.length, loaded: cache.size, modules: previewed };
}

function actionDiff(args: ModuleArgs): unknown {
    const idCheck = requireId(args.id);
    if ("error" in idCheck) return idCheck;
    const { id } = idCheck;
    const orig = getFactorySource(id);
    if (!orig) return { error: moduleNotFound(id) };
    const patchedCode = getPatchedSource(id);
    if (!patchedCode) return { patched: false };
    const diffBudget = clampConfig(args.limit, MODULE.DEFAULT_DIFF_SLICE, MODULE.MAX_DIFF_SLICE);
    return { patched: true, by: getPatchInfo(id), origLen: orig.length, patchedLen: patchedCode.length, changes: findDiffs(orig, patchedCode, diffBudget) };
}

function actionWhereUsed(args: ModuleArgs): unknown {
    const check = requireFactorySource(args.id);
    if ("error" in check) return check;
    const index = whereUsedCacheHolder.get();
    const importers = index.get(check.id) ?? [];
    const { off, cap } = pageBounds(args, { default: MODULE.DEFAULT_WHERE_USED, max: MODULE.MAX_WHERE_USED });
    const cache = getModuleCache();
    return { id: check.id, total: importers.length, importers: importers.slice(off, off + cap).map(i => ({ ...i, l: cache.has(i.id) })) };
}

function actionSuggest(args: ModuleArgs): unknown {
    const factory = requireFactorySource(args.id);
    if ("error" in factory) return factory;
    const { src, id } = factory;
    const cap = clampConfig(args.limit, MODULE.DEFAULT_SUGGEST, MODULE.MAX_SUGGEST);
    return { id, len: src.length, candidates: extractSuggestAnchors(src, getAllFactorySources(), cap) };
}

function actionFunctionAt(args: ModuleArgs): unknown {
    if (!args.pattern) return { error: "Provide pattern." };
    const factory = requireFactorySource(args.id);
    if ("error" in factory) return factory;
    const { src } = factory;
    const idx = src.indexOf(args.pattern);
    if (idx < 0) return { error: "Pattern not found." };
    const fn = extractFunctionAt(src, idx);
    if (!fn) return { error: "Cannot determine function boundaries." };
    const maxLen = Math.min(args.limit ?? MODULE.FUNCTION_AT_MAX, MODULE.FUNCTION_AT_MAX);
    const fnSrc = src.slice(fn.start, fn.end);
    const truncated = fnSrc.length > maxLen;
    return {
        at: idx,
        start: fn.start,
        len: fnSrc.length,
        truncated,
        ...(truncated && { hint: `Function is ${fnSrc.length} chars, showing first ${maxLen} (maximum). Use source action with search/offset for full access.` }),
        src: fnSrc.slice(0, maxLen),
    };
}

const MODULE_ACTIONS: Record<ModuleArgs["action"], (args: ModuleArgs) => unknown> = {
    stats: actionStats,
    find: actionFind,
    findAll: actionFindAll,
    findBulk: actionFindBulk,
    findComponent: actionFindComponent,
    findModuleId: actionFindModuleId,
    exports: actionExports,
    source: actionSource,
    imports: actionImports,
    namedExports: actionNamedExports,
    load: actionLoad,
    loadChunks: actionLoadChunks,
    findByFactory: actionFindByFactory,
    mapMangled: actionMapMangled,
    css: actionCss,
    unloaded: actionUnloaded,
    diff: actionDiff,
    whereUsed: actionWhereUsed,
    suggest: actionSuggest,
    functionAt: actionFunctionAt,
};

export const handleModule = (args: ModuleArgs): unknown => dispatch(MODULE_ACTIONS, args);
