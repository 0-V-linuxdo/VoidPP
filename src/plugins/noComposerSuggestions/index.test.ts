/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

import { describe, expect, test } from "bun:test";

import { BUTTON_CSS as NO_DICTATION_CSS } from "../noDictation/index";
import { CSS as NO_GROK_BOT_CSS } from "../noGrokBot/index";
import { CSS as NO_MERGE_SUBSCRIPTION_CSS } from "../noMergeSubscription/index";
import { MENU_EMAIL_LABEL } from "../noSidebarIdentity/index";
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

    test("NoSidebarIdentity, BetterSidebar compactNewChat, and CustomSidebarIdentity guard parent :has(> ...) rules with :only-child", () => {
        expect(MENU_EMAIL_LABEL).toContain(":only-child");
        expect(MENU_EMAIL_LABEL).toContain('[role="menuitem"]');

        const compactNewChat = readFileSync(resolve(import.meta.dir, "../betterSidebar/compactNewChat.css"), "utf8");
        expect(compactNewChat).toContain(':is([aria-keyshortcuts="Meta+J"], [aria-keyshortcuts="Control+J"]):only-child');

        const customSidebar = readFileSync(resolve(import.meta.dir, "../customSidebarIdentity/styles.css"), "utf8");
        expect(customSidebar).not.toContain(':has(> img[alt="pfp"])');
        expect(customSidebar).not.toContain(":has(> img)");
        expect(customSidebar).toContain(':has(> img[alt="pfp"]:only-child)');
        expect(customSidebar).toContain(":has(> img:only-child)");
    });

    test("SkillBlocker hideCard stops before climbing into shared list/composer/dialog containers", () => {
        const skillBlockerSrc = readFileSync(resolve(import.meta.dir, "../skillBlocker/index.ts"), "utf8");
        expect(skillBlockerSrc).toContain("isUnsafeSkillHideContainer(node, best !== null)");
        expect(skillBlockerSrc).toContain("[data-composer]");
        expect(skillBlockerSrc).toContain('[role="tablist"]');
    });
});
