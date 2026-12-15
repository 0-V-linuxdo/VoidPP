/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";

import { clampToWidth, ELLIPSIS } from "./clamp";

const len = (s: string) => s.length;

describe("clampToWidth", () => {
    test("leaves text that already fits", () => {
        expect(clampToWidth("hello", 10, len)).toBe("hello");
    });

    test("replaces the last overflowing word with an ellipsis", () => {
        expect(clampToWidth("do for your country", 7, len)).toBe(`do ${ELLIPSIS}`);
    });

    test("keeps a complete last word and replaces the next", () => {
        expect(clampToWidth("do for your", 10, len)).toBe(`do for ${ELLIPSIS}`);
    });

    test("replaces Kennedy's trailing for with an ellipsis", () => {
        const text = "Ask not what your country can do for you — ask what you can do for your country.";
        const prefix = "Ask not what your country can do for you — ask what you can do";
        const max = `${prefix} for`.length;
        expect(clampToWidth(text, max, len)).toBe(`${prefix} ${ELLIPSIS}`);
    });

    test("replaces a single overflowing word with an ellipsis", () => {
        expect(clampToWidth("Supercalifragilistic", 8, len)).toBe(ELLIPSIS);
    });

    test("returns the original when max is not positive", () => {
        expect(clampToWidth("hello world", 0, len)).toBe("hello world");
    });

    test("truncates overflowing CJK phrases by character instead of collapsing to ellipsis", () => {
        expect(clampToWidth("今天日程安排是什么你想聊点什么", 8, len)).toBe(`今天日程安排是${ELLIPSIS}`);
    });
});

describe("input overlay", () => {
    test("overlay hides empty ::before while the editor is focused", () => {
        const src = readFileSync(new URL("./index.tsx", import.meta.url), "utf8");
        expect(src).toContain('import "./placeholderFocus.css"');
        expect(src).toContain("p.is-editor-empty:first-child::before");
        expect(src).toContain("form[data-composer]:focus-within");
        expect(src).toContain(".ProseMirror-focused");
        expect(src).toContain("p.is-empty::before");
        expect(src).toContain("white-space:nowrap");
        expect(src).toContain("text-overflow:clip");
        expect(src).toMatch(/hideOnFocus[\s\S]*content:none!important/);
    });

    test("focus hide lives in a persistent sheet", () => {
        const src = readFileSync(new URL("./index.tsx", import.meta.url), "utf8");
        expect(src).toContain('managedStyle: "customGreeting"');
        expect(src).toContain('enableStyle("placeholderFocus")');
        expect(src).toContain("syncPlaceholderHide");
        expect(src).toContain('"pointerdown"');
        expect(src).toContain('"focusin"');
        expect(src).toContain("void-ph-hide");
        const sheets = [
            readFileSync(new URL("./styles.css", import.meta.url), "utf8"),
            readFileSync(new URL("./placeholderFocus.css", import.meta.url), "utf8"),
        ];
        for (const css of sheets) {
            expect(css).toContain(":not(#void-ph-x)");
            expect(css).toContain("form[data-composer]:not(#void-ph-x):focus-within .tiptap p.is-empty::before");
            expect(css).toContain(".query-bar:not(#void-ph-x):focus-within .tiptap p.is-empty::before");
            expect(css).toContain(".tiptap.ProseMirror-focused:not(#void-ph-x) p.is-empty::before");
            expect(css).toContain("html.void-ph-hide:not(#void-ph-x) form[data-composer] .tiptap p::before");
            expect(css).toContain("html.void-ph-hide:not(#void-ph-x) .query-bar .tiptap p::before");
            expect(css).toContain("p.is-editor-empty::before");
            expect(css).toContain("p[data-placeholder]::before");
            expect(css).toContain("visibility: hidden");
            expect(css).toContain("content: none");
            expect(css).toMatch(/div\.absolute\.inset-0\.pointer-events-none\[aria-hidden="true"\]/);
            expect(css).not.toContain("display: none");
        }
    });

    test("syncs home hero on SPA route changes even when RoutingStore is unavailable", () => {
        const src = readFileSync(new URL("./index.tsx", import.meta.url), "utf8");
        expect(src).toContain("onRouteChange");
        expect(src).toContain("home !== wasHome");
    });
});

