import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import {
  getUpdateUiStrings,
  parseInlineMarkdown,
  patchNotifyJs,
  patchSettingsIndex,
  patchStylesCss,
  patchUpdatesTab,
} from "./patch-update-ui.mjs";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "..");

describe("parseInlineMarkdown", () => {
  test("parses bold and inline code without leaking raw markers", () => {
    const tokens = parseInlineMarkdown(
      "Upgrade **Update Notification** layout (`uspp-notify-head` + hover-pause progress bar).",
    );
    expect(tokens).toEqual([
      { type: "text", value: "Upgrade " },
      { type: "bold", value: "Update Notification" },
      { type: "text", value: " layout (" },
      { type: "code", value: "uspp-notify-head" },
      { type: "text", value: " + hover-pause progress bar)." },
    ]);
  });

  test("preserves plain text and unmatched symbols safely", () => {
    expect(parseInlineMarkdown("Updated from v20261215.18.")).toEqual([
      { type: "text", value: "Updated from v20261215.18." },
    ]);
    expect(parseInlineMarkdown("")).toEqual([]);
    expect(parseInlineMarkdown("a * b `unclosed")).toEqual([{ type: "text", value: "a * b `unclosed" }]);
  });
});

describe("getUpdateUiStrings", () => {
  test("returns Chinese strings for zh locales", () => {
    const t = getUpdateUiStrings("zh-CN");
    expect(t.updatedTitle("Void++")).toBe("Void++ 已更新");
    expect(t.idleHint).toBe("悬停可暂停");
    expect(t.pausedHint).toBe("已暂停自动关闭");
    expect(t.viewDetails).toBe("查看详情 →");
    expect(t.moreChanges(2)).toBe("另有 2 项更新");
  });

  test("returns English strings for en and non-zh locales", () => {
    const t = getUpdateUiStrings("en-US");
    expect(t.updatedTitle("Void++")).toBe("Void++ updated");
    expect(t.idleHint).toBe("Hover to pause");
    expect(t.pausedHint).toBe("Auto-close paused");
    expect(t.viewDetails).toBe("View details →");
    expect(t.moreChanges(1)).toBe("+1 more change");
    expect(t.moreChanges(3)).toBe("+3 more changes");
  });
});

describe("update notification & changelog UI patch", () => {
  test("built production userscript contains v2 update toast, hover-pause, i18n, and clone-pill styles", () => {
    const js = readFileSync(resolve(ROOT, "userscript/VoidPP.user.js"), "utf8");
    expect(js).not.toContain("— click for details.");
    expect(js).toContain("View details →");
    expect(js).toContain("已暂停自动关闭");
    expect(js).toContain("Auto-close paused");
    expect(js).toContain("uspp-voidpp-notify-head");
    expect(js).toContain("uspp-voidpp-notify-close");
    expect(js).toContain("uspp-voidpp-notify-progress");
    expect(js).toContain("uspp-voidpp-update-head");
    expect(js).toContain("uspp-voidpp-update-ver");
    expect(js).toContain("uspp-voidpp-update-summary");
    expect(js).toContain("uspp-voidpp-update-notes");
    expect(js).toContain("uspp-voidpp-update-cta");
    expect(js).toContain("uspp-voidpp-inline-code-nowrap");
    expect(js).toContain("box-decoration-break: clone");
    expect(js).toContain("voidpp:updateToastShown");
    expect(js).toContain("afterStartRan");
  });

  test("patchers fail fast if upstream anchors disappear", () => {
    expect(() => patchNotifyJs("no anchor")).toThrow();
    expect(() => patchSettingsIndex("no anchor")).toThrow();
    expect(() => patchUpdatesTab("no anchor")).toThrow();
    expect(() => patchStylesCss("no anchor")).toThrow();
  });
});
