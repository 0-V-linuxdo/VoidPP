/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, test } from "bun:test";

import plugin from "./index";

describe("StableComposer _deps", () => {
    test("same names with new references keep the same tuple", () => {
        const first = plugin._deps([{ name: "starter" }, { name: "mention" }], { name: "mention" });
        const second = plugin._deps([{ name: "starter" }, { name: "mention" }], { name: "mention" });
        expect(second).toBe(first);
        expect(second[0]).toBe(first[0]);
        expect(second[1]).toBe(first[1]);
    });

    test("a different extension name returns a new tuple", () => {
        const prev = plugin._deps([{ name: "starter" }, { name: "mention" }], { name: "mention" });
        const next = plugin._deps([{ name: "starter" }, { name: "link" }], { name: "mention" });
        expect(next).not.toBe(prev);
        expect(next[0]).toEqual([{ name: "starter" }, { name: "link" }]);
    });

    test("a different mention name returns a new tuple", () => {
        const prev = plugin._deps([{ name: "starter" }], { name: "mention" });
        const next = plugin._deps([{ name: "starter" }], { name: "emoji" });
        expect(next).not.toBe(prev);
        expect(next[1]).toEqual({ name: "emoji" });
    });
});
