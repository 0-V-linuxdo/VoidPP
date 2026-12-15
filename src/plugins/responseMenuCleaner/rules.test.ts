/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { describe, expect, test } from "bun:test";

import {
    classifyResponseMenuItem,
    type DividerEntry,
    findOrphanedDividers,
    getMoveActionFallbackLabel,
    isProtectedVoidMenuItem,
    isResponseOverflowMenuLabels,
    matchesActionButton,
    type MenuItemLike,
    parseCustomLabels,
    type ResponseMenuHideSettings,
    shouldHideResponseMenuItem,
} from "./rules";

function makeItem(text: string, attrs: Record<string, string> = {}): MenuItemLike {
    return {
        textContent: text,
        getAttribute(name: string) {
            return Object.prototype.hasOwnProperty.call(attrs, name) ? attrs[name] : null;
        },
    };
}

const ALL_OFF: ResponseMenuHideSettings = {
    hideBranch: false,
    hideShare: false,
    hideReadAloud: false,
    hideExportPdf: false,
    hideReport: false,
    customLabels: "",
};

describe("responseMenuCleaner rules", () => {
    test("classifies English and Chinese Grok response overflow items", () => {
        expect(classifyResponseMenuItem("Branch in new chat")).toBe("branch");
        expect(classifyResponseMenuItem("在新聊天中分支")).toBe("branch");
        expect(classifyResponseMenuItem("Share")).toBe("share");
        expect(classifyResponseMenuItem("分享")).toBe("share");
        expect(classifyResponseMenuItem("Read aloud")).toBe("readAloud");
        expect(classifyResponseMenuItem("朗读")).toBe("readAloud");
        expect(classifyResponseMenuItem("Export to PDF")).toBe("exportPdf");
        expect(classifyResponseMenuItem("导出为 PDF")).toBe("exportPdf");
        expect(classifyResponseMenuItem("Report message")).toBe("report");
        expect(classifyResponseMenuItem("举报消息")).toBe("report");
        expect(classifyResponseMenuItem("Settings")).toBeNull();
    });

    test("hides built-in items only when corresponding toggle is enabled", () => {
        const report = makeItem("Report message");
        const pdf = makeItem("Export to PDF");
        expect(shouldHideResponseMenuItem(report, ALL_OFF)).toBe(false);
        expect(shouldHideResponseMenuItem(report, { ...ALL_OFF, hideReport: true })).toBe(true);
        expect(shouldHideResponseMenuItem(pdf, { ...ALL_OFF, hideReport: true })).toBe(false);
        expect(shouldHideResponseMenuItem(pdf, { ...ALL_OFF, hideExportPdf: true })).toBe(true);
    });

    test("protects Void++ injected menu items from being hidden", () => {
        const injected = makeItem("Share", { "data-uspp-menu-item": "copy-markdown" });
        const moved = makeItem("Report message", { "data-void-rmc-moved": "1" });
        expect(isProtectedVoidMenuItem(injected)).toBe(true);
        expect(shouldHideResponseMenuItem(injected, { ...ALL_OFF, hideShare: true, customLabels: "Share" })).toBe(false);
        expect(shouldHideResponseMenuItem(moved, { ...ALL_OFF, hideReport: true })).toBe(false);
    });

    test("matches custom labels across commas, semicolons, and newlines", () => {
        expect(parseCustomLabels("Export to PDF, Read aloud;\n朗读\nexport to pdf")).toEqual([
            "export to pdf",
            "read aloud",
            "朗读",
        ]);
        const item = makeItem("Copy as Markdown");
        expect(shouldHideResponseMenuItem(item, { ...ALL_OFF, customLabels: "markdown" })).toBe(true);
        expect(shouldHideResponseMenuItem(item, { ...ALL_OFF, customLabels: "unrelated" })).toBe(false);
    });

    test("identifies response overflow menus and excludes conversation-title and user menus", () => {
        expect(
            isResponseOverflowMenuLabels(
                null,
                ["Branch in new chat", "Share", "Read aloud", "Export to PDF", "Report message"],
                false,
            ),
        ).toBe(true);

        expect(
            isResponseOverflowMenuLabels(
                "conversation-title-menu",
                ["Share", "Export to PDF", "Delete"],
                true,
            ),
        ).toBe(false);

        expect(
            isResponseOverflowMenuLabels(
                null,
                ["Settings", "Upgrade plan", "Sign out"],
                true,
            ),
        ).toBe(false);

        expect(
            isResponseOverflowMenuLabels(
                null,
                ["Report message"],
                true,
            ),
        ).toBe(true);
    });

    test("finds leading, trailing, and consecutive orphaned separators", () => {
        const entries: DividerEntry<string>[] = [
            { kind: "separator", visible: true, node: "sep-leading" },
            { kind: "item", visible: true, node: "item-1" },
            { kind: "separator", visible: true, node: "sep-mid-1" },
            { kind: "item", visible: false, node: "item-hidden" },
            { kind: "separator", visible: true, node: "sep-mid-2" },
            { kind: "item", visible: true, node: "item-2" },
            { kind: "separator", visible: true, node: "sep-trailing" },
        ];
        expect(findOrphanedDividers(entries)).toEqual(["sep-leading", "sep-mid-2", "sep-trailing"]);
    });

    test("matches inline like, dislike, and MessageStars buttons in EN/ZH", () => {
        expect(matchesActionButton("Good response", null, "grok-btn", "like")).toBe(true);
        expect(matchesActionButton("Bad response", null, "grok-btn", "dislike")).toBe(true);
        expect(matchesActionButton("好评", null, "grok-btn", "like")).toBe(true);
        expect(matchesActionButton("差评", null, "grok-btn", "dislike")).toBe(true);
        expect(matchesActionButton("Star", "Star", "void-stars-bubble", "star")).toBe(true);
        expect(matchesActionButton("Unstar", null, "", "star")).toBe(true);
        expect(matchesActionButton("Copy response", null, "grok-btn", "like")).toBe(false);
    });

    test("returns localized fallback labels for moved actions", () => {
        expect(getMoveActionFallbackLabel("like", false, false)).toBe("Good response");
        expect(getMoveActionFallbackLabel("star", false, true)).toBe("Unstar");
        expect(getMoveActionFallbackLabel("star", true, false)).toBe("收藏");
        expect(getMoveActionFallbackLabel("star", true, true)).toBe("取消收藏");
    });
});
