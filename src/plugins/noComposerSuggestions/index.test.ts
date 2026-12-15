/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, test } from "bun:test";

import { BUTTON_CSS as NO_DICTATION_CSS } from "../noDictation/index";
import { CSS as NO_GROK_BOT_CSS } from "../noGrokBot/index";
import { CSS as NO_MERGE_SUBSCRIPTION_CSS } from "../noMergeSubscription/index";
import { CSS as NO_COMPOSER_SUGGESTIONS_CSS } from "./index";

describe("declutter :has() ancestor-hide guards", () => {
    test("NoComposerSuggestions only hides a wrapper div when composer-suggestions is its only child and never hides a composer container", () => {
        expect(NO_COMPOSER_SUGGESTIONS_CSS).not.toContain('div:has(> [data-slot="composer-suggestions"])');
        expect(NO_COMPOSER_SUGGESTIONS_CSS).toContain(
            'div:has(> [data-slot="composer-suggestions"]:only-child):not(:has(form, [data-composer], [contenteditable="true"]))',
        );
    });

    test("NoDictation, NoGrokBot, and NoMergeSubscription guard div/span :has(> ...) wrappers with :only-child", () => {
        for (const css of [NO_DICTATION_CSS, NO_GROK_BOT_CSS, NO_MERGE_SUBSCRIPTION_CSS]) {
            const matches = css.match(/(?:div|span)(?:\[[^\]]*\])?:has\(>[^)]+\)/g) ?? [];
            expect(matches.length).toBeGreaterThan(0);
            for (const selector of matches) {
                expect(selector).toContain(":only-child");
            }
        }
    });
});
