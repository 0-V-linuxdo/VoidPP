/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { readFileSync } from "node:fs";
import { describe, expect, test } from "bun:test";

import { clamp, formatCountdown, formatDuration, isComposerInteractionBusy, isImeEvent, mutationsAreComposerChrome, mutationsAreEditorOnly, mutationsTouchComposerChrome, safeUrl, sanitizeFilename, shouldIgnoreComposerMutations } from "./misc";

describe("safeUrl (scheme guard)", () => {
    test("allows http, https, and mailto", () => {
        expect(safeUrl("https://x.ai")).toBe("https://x.ai");
        expect(safeUrl("http://localhost:3000")).toBe("http://localhost:3000");
        expect(safeUrl("mailto:a@b.com")).toBe("mailto:a@b.com");
    });

    test("blocks dangerous or invalid urls", () => {
        expect(safeUrl("javascript:alert(1)")).toBeNull();
        expect(safeUrl("data:text/html,<script>1</script>")).toBeNull();
        expect(safeUrl("not a url")).toBeNull();
    });
});

describe("misc formatting", () => {
    test("clamp bounds the value", () => {
        expect(clamp(5, 0, 3)).toBe(3);
        expect(clamp(-1, 0, 3)).toBe(0);
        expect(clamp(2, 0, 3)).toBe(2);
    });

    test("formatDuration", () => {
        expect(formatDuration(0)).toBe("0m");
        expect(formatDuration(90)).toBe("1m");
        expect(formatDuration(3661)).toBe("1h 1m");
    });

    test("formatCountdown", () => {
        expect(formatCountdown(0)).toBe("0:00");
        expect(formatCountdown(65)).toBe("1:05");
        expect(formatCountdown(3600)).toBe("1:00:00");
    });

    test("sanitizeFilename strips unsafe chars and falls back", () => {
        expect(sanitizeFilename("a/b:c*?.txt")).toBe("abc.txt");
        expect(sanitizeFilename("")).toBe("file");
    });
});

describe("mutationsAreEditorOnly", () => {
    test("empty list is not editor-only", () => {
        expect(mutationsAreEditorOnly([])).toBe(false);
    });
});

describe("composer mutation skip", () => {
    test("empty list is not composer chrome", () => {
        expect(mutationsAreComposerChrome([])).toBe(false);
        expect(mutationsTouchComposerChrome([])).toBe(false);
        expect(shouldIgnoreComposerMutations([])).toBe(false);
    });

    test("busy helper does not throw without a composer", () => {
        expect(typeof isComposerInteractionBusy()).toBe("boolean");
    });

    test("busy covers the whole composer form, not only the editor", () => {
        const src = readFileSync(new URL("./misc.ts", import.meta.url), "utf8");
        expect(src).toMatch(/COMPOSER_FOCUS_SEL = "form\[data-composer\], \.query-bar/);
        expect(src).toMatch(/export function shouldIgnoreComposerMutations\([^)]*\): boolean \{\s*if \(mutationsAreEditorOnly\(list\)\) return true;\s*return isComposerInteractionBusy\(\);/);
    });
});

describe("isImeEvent", () => {
    test("treats composing and process keys as IME", () => {
        expect(isImeEvent({ type: "keydown", key: "ArrowUp" } as KeyboardEvent)).toBe(false);
        expect(isImeEvent({ type: "keydown", key: "ArrowUp", isComposing: true } as KeyboardEvent)).toBe(true);
        expect(isImeEvent({ type: "keydown", key: "Process" } as KeyboardEvent)).toBe(true);
        expect(isImeEvent({ type: "keydown", key: "Unidentified" } as KeyboardEvent)).toBe(true);
        expect(isImeEvent({ type: "keydown", key: "ArrowDown", keyCode: 229 } as KeyboardEvent)).toBe(true);
        expect(isImeEvent({ type: "keydown", keyCode: 229 } as KeyboardEvent)).toBe(true);
        expect(isImeEvent({ type: "keydown", key: "a", code: "Process" } as KeyboardEvent)).toBe(true);
        expect(isImeEvent({ type: "keydown", key: "ArrowUp", isComposing: false } as KeyboardEvent)).toBe(false);
    });

    test("treats composition input types as IME", () => {
        expect(isImeEvent({ type: "input", inputType: "insertText" } as InputEvent)).toBe(false);
        expect(isImeEvent({ type: "input", inputType: "insertCompositionText" } as InputEvent)).toBe(true);
        expect(isImeEvent({ type: "input", inputType: "insertText", isComposing: true } as InputEvent)).toBe(true);
        expect(isImeEvent({ type: "compositionstart" } as Event)).toBe(true);
        expect(isImeEvent({ type: "compositionupdate" } as Event)).toBe(true);
        expect(isImeEvent({ type: "compositionend" } as Event)).toBe(true);
    });
});
