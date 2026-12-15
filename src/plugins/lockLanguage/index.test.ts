/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { clearBootPendingBeforeReload } from "@utils/misc";
import { describe, expect, test } from "bun:test";

import { normalizeLang, readCookieLang, shouldTriggerReload } from "./index";

describe("LockLanguage helpers", () => {
    test("normalizeLang maps zh/en variants and rejects other locales", () => {
        expect(normalizeLang("zh")).toBe("zh");
        expect(normalizeLang("zh-CN")).toBe("zh");
        expect(normalizeLang("zh-Hans")).toBe("zh");
        expect(normalizeLang("en")).toBe("en");
        expect(normalizeLang("en-US")).toBe("en");
        expect(normalizeLang("ja")).toBe("");
        expect(normalizeLang("")).toBe("");
        expect(normalizeLang(null)).toBe("");
    });

    test("readCookieLang extracts i18nextLng cookie value", () => {
        expect(readCookieLang("foo=1; i18nextLng=zh; bar=2")).toBe("zh");
        expect(readCookieLang("i18nextLng=en-US")).toBe("en-US");
        expect(readCookieLang("foo=1; bar=2")).toBe("");
    });

    test("shouldTriggerReload reloads once on mismatch and respects cooldown guard", () => {
        const now = 1_000_000;
        expect(shouldTriggerReload("en", "zh", null, now)).toBe(true);
        expect(shouldTriggerReload("zh", "zh", null, now)).toBe(false);
        expect(shouldTriggerReload("", "zh", null, now)).toBe(false);
        expect(shouldTriggerReload("en", "zh", `zh:${now - 2000}`, now)).toBe(false);
        expect(shouldTriggerReload("en", "zh", `zh:${now - 15_000}`, now)).toBe(true);
        expect(shouldTriggerReload("en", "zh", `en:${now - 2000}`, now)).toBe(true);
    });

    test("clearBootPendingBeforeReload resets UserscriptPPBoot pending to 0 so intentional reloads never trigger safe mode", () => {
        const map = new Map<string, string>([
            ["UserscriptPPBoot:voidpp", JSON.stringify({ pending: 2, at: 1234, lastPlugin: "LockLanguage", failed: [] })],
        ]);
        const storage = {
            getItem: (k: string) => map.get(k) ?? null,
            setItem: (k: string, v: string) => { map.set(k, v); },
        };
        clearBootPendingBeforeReload(storage);
        const saved = JSON.parse(map.get("UserscriptPPBoot:voidpp") ?? "{}");
        expect(saved.pending).toBe(0);
        expect(saved.lastPlugin).toBe("LockLanguage");
    });
});
