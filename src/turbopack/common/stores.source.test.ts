/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { readFileSync } from "node:fs";

import { describe, expect, test } from "bun:test";

const root = new URL("../../../", import.meta.url);

function src(rel: string) {
    return readFileSync(new URL(rel, root), "utf8");
}

describe("ChatPage/Response store finders", () => {
    const stores = src("src/turbopack/common/stores.ts");

    test("does not bind ResponseStore to createOptimisticResponse", () => {
        expect(stores).not.toContain('findByPropsLazy("useResponseStore", "createOptimisticResponse")');
        expect(stores).toContain('findAcceptedHook(["useResponseStore", "byConversationId"], "Response", isResponseHook)');
    });

    test("does not use a bare ChatPage findByPropsLazy", () => {
        expect(stores).not.toContain('findByPropsLazy("useChatPageStore")');
        expect(stores).toContain("optimisticConversationId");
        expect(stores).toContain("storesFromAll()");
        expect(stores).toContain("[...stores.values()]");
        expect(stores).toContain("isZustandStore");
    });

    test("readStoreState guards a missing getState", () => {
        expect(stores).toContain("export function readStoreState");
        expect(stores).toContain("if (typeof get !== \"function\") return;");
    });
});

describe("typing hot paths skip missing stores and editor paints", () => {
    test("CompleteToast and ModeSync read stores without throwing", () => {
        const toast = src("src/plugins/completeToast/index.ts");
        const mode = src("src/plugins/betterQueue/mode.ts");
        expect(toast).toContain("readStoreState");
        expect(toast).toContain("logger.debugOnce(\"chat-page\"");
        expect(toast).toContain("logger.debugOnce(\"response\"");
        expect(mode).toContain("readStoreState");
        expect(mode).toContain("if (!state || typeof state !== \"object\") return;");
    });

    test("document observers skip editor-only childList", () => {
        const files = [
            "src/plugins/betterQuotes/jump.ts",
            "src/plugins/connectorsFlyout/index.tsx",
            "src/plugins/betterCanvas/index.ts",
            "src/plugins/errorPageRetry/index.ts",
            "src/plugins/betterSidebar/index.tsx",
            "src/plugins/betterModeSelect/index.tsx",
            "src/plugins/customSidebarIdentity/index.tsx",
        ];
        for (const file of files) {
            const body = src(file);
            expect(body.includes("mutationsAreEditorOnly") || body.includes("shouldIgnoreComposerMutations")).toBe(true);
        }
    });
});
