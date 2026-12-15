/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, test } from "bun:test";

import {
    findTimerAnchor,
    formatElapsed,
    isErrorResponse,
    isLiveResponse,
    isUserInterrupt,
    placeTimerBadge,
    TIMER_BADGE_CLASS,
} from "./helpers";

describe("formatElapsed", () => {
    test("formats sub-minute durations with tenths by default", () => {
        expect(formatElapsed(0)).toBe("0.0s");
        expect(formatElapsed(-500)).toBe("0.0s");
        expect(formatElapsed(Number.NaN)).toBe("0.0s");
        expect(formatElapsed(4230)).toBe("4.2s");
        expect(formatElapsed(59_940)).toBe("59.9s");
        expect(formatElapsed(59_950)).toBe("1m 0s");
    });

    test("formats integer seconds when showTenths is false", () => {
        expect(formatElapsed(4230, false)).toBe("4s");
        expect(formatElapsed(59_999, false)).toBe("59s");
    });

    test("formats minutes and hours", () => {
        expect(formatElapsed(60_000)).toBe("1m 0s");
        expect(formatElapsed(125_400)).toBe("2m 5s");
        expect(formatElapsed(3_661_000)).toBe("1h 1m 1s");
    });
});

describe("response state helpers", () => {
    test("classifies live, interrupted, and error responses", () => {
        expect(isLiveResponse({ state: "streaming" } as any)).toBe(true);
        expect(isLiveResponse({ partial: true, state: "closed" } as any)).toBe(true);
        expect(isLiveResponse({ state: "closed" } as any)).toBe(false);
        expect(isUserInterrupt({ state: "interrupted" } as any)).toBe(true);
        expect(isUserInterrupt({ message: "请求被用户中断" } as any)).toBe(true);
        expect(isLiveResponse({ partial: true, state: "interrupted" } as any)).toBe(false);
        expect(isErrorResponse({ state: "error" } as any)).toBe(true);
        expect(isErrorResponse({ state: "interrupted", error: "aborted by the user" } as any)).toBe(false);
    });
});

function makeEl(tag: string, text = "", extra: Partial<Record<string, unknown>> = {}): any {
    const children: any[] = [];
    const el: any = {
        tagName: tag.toUpperCase(),
        textContent: text,
        dataset: {},
        children,
        parentElement: null,
        parentNode: null,
        nextSibling: null,
        firstChild: null,
        lastChild: null,
        get childElementCount() { return children.length; },
        closest: () => null,
        querySelector: () => null,
        querySelectorAll: () => [],
        appendChild(child: any) {
            child.parentNode = el;
            child.parentElement = el;
            children.push(child);
            el.firstChild = children[0] ?? null;
            el.lastChild = children[children.length - 1] ?? null;
            return child;
        },
        prepend(child: any) {
            child.parentNode = el;
            child.parentElement = el;
            children.unshift(child);
            el.firstChild = children[0] ?? null;
            el.lastChild = children[children.length - 1] ?? null;
        },
        after(child: any) {
            el.nextSibling = child;
            child.parentNode = el.parentNode;
        },
        ...extra,
    };
    return el;
}

describe("findTimerAnchor & placeTimerBadge", () => {

    test("prefers thinking button over fallback", () => {
        const btn = makeEl("button", "Thought for 12s");
        const root = makeEl("div", "", {
            querySelectorAll: (sel: string) => (sel.includes("button") ? [btn] : []),
        });
        const anchor = findTimerAnchor(root);
        expect(anchor?.el).toBe(btn);
        expect(anchor?.isThinking).toBe(true);
        expect(anchor?.mode).toBe("after");

        const badge = makeEl("span", "12.0s", { className: TIMER_BADGE_CLASS });
        expect(placeTimerBadge(anchor!, badge)).toBe(true);
        expect(badge.dataset.placement).toBe("thinking");
        expect(btn.nextSibling).toBe(badge);
    });

    test("matches Chinese thinking label", () => {
        const btn = makeEl("button", "思考了 8 秒");
        const root = makeEl("div", "", {
            querySelectorAll: (sel: string) => (sel.includes("button") ? [btn] : []),
        });
        const anchor = findTimerAnchor(root);
        expect(anchor?.el).toBe(btn);
        expect(anchor?.isThinking).toBe(true);
    });

    test("falls back to top of response and places after .void-timestamp when present", () => {
        const ts = makeEl("span", "21:55");
        const root = makeEl("div", "", {
            querySelector: (sel: string) => (sel.includes(".void-timestamp") ? ts : null),
            querySelectorAll: () => [],
        });
        const anchor = findTimerAnchor(root);
        expect(anchor?.el).toBe(root);
        expect(anchor?.isThinking).toBe(false);
        expect(anchor?.mode).toBe("prepend");

        const badge = makeEl("span", "3.4s", { className: TIMER_BADGE_CLASS });
        expect(placeTimerBadge(anchor!, badge)).toBe(true);
        expect(badge.dataset.placement).toBe("top");
        expect(ts.nextSibling).toBe(badge);
    });
});
