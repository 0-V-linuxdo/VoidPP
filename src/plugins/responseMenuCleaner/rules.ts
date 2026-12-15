/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

export type ResponseMenuItemKey =
    | "branch"
    | "share"
    | "readAloud"
    | "exportPdf"
    | "report";

export type MoveActionKind = "like" | "dislike" | "star";

export interface ResponseMenuHideSettings {
    hideBranch: boolean;
    hideShare: boolean;
    hideReadAloud: boolean;
    hideExportPdf: boolean;
    hideReport: boolean;
    customLabels: string;
}

export interface ResponseMenuMoveSettings {
    moveLikeToMenu: boolean;
    moveDislikeToMenu: boolean;
    moveStarToMenu: boolean;
}

export interface MenuItemLike {
    textContent?: string | null;
    getAttribute(name: string): string | null;
    hasAttribute?(name: string): boolean;
}

const BUILTIN_PATTERNS: Record<ResponseMenuItemKey, RegExp[]> = {
    branch: [
        /^branch\s+in\s+new\s+chat$/i,
        /^branch\s+chat$/i,
        /^在新聊天中分支$/,
        /^在新对话中分支$/,
        /^新建分支$/,
        /^分支对话$/,
    ],
    share: [
        /^share$/i,
        /^create\s+share\s+link$/i,
        /^share\s+response$/i,
        /^分享$/,
        /^创建分享链接$/,
        /^分享回复$/,
    ],
    readAloud: [
        /^read\s+aloud$/i,
        /^listen$/i,
        /^朗读$/,
        /^大声朗读$/,
        /^语音朗读$/,
    ],
    exportPdf: [
        /^export\s+to\s+pdf$/i,
        /^export\s+pdf$/i,
        /^导出为\s*pdf$/i,
        /^导出\s*pdf$/i,
    ],
    report: [
        /^report\s+message$/i,
        /^report\s+response$/i,
        /^report\s+issue$/i,
        /^report$/i,
        /^举报消息$/,
        /^举报回复$/,
        /^举报$/,
        /^报告问题$/,
    ],
};

const NON_RESPONSE_MENU_PATTERNS: RegExp[] = [
    /^sign\s+out$/i,
    /^log\s+out$/i,
    /^upgrade\s+plan$/i,
    /^settings$/i,
    /^退出登录$/,
    /^登出$/,
    /^升级套餐$/,
    /^升级计划$/,
    /^设置$/,
];

const ACTION_BUTTON_PATTERNS: Record<MoveActionKind, RegExp[]> = {
    like: [
        /^good\s+response$/i,
        /^like$/i,
        /^thumbs?\s*up$/i,
        /^好评$/,
        /^不错$/,
        /^赞$/,
        /^点赞$/,
        /^喜欢$/,
        /^有帮助$/,
    ],
    dislike: [
        /^bad\s+response$/i,
        /^dislike$/i,
        /^thumbs?\s*down$/i,
        /^差评$/,
        /^不好$/,
        /^踩$/,
        /^不喜欢$/,
        /^没帮助$/,
    ],
    star: [
        /^star$/i,
        /^unstar$/i,
        /^收藏$/,
        /^取消收藏$/,
        /^星标$/,
        /^取消星标$/,
    ],
};

export function normalizeMenuLabel(raw: string | null | undefined): string {
    return (raw ?? "").replaceAll(/\s+/g, " ").trim();
}

export function parseCustomLabels(raw: string | null | undefined): string[] {
    if (!raw) return [];
    const seen = new Set<string>();
    const result: string[] = [];
    for (const part of raw.split(/[\n,;，；]+/)) {
        const cleaned = normalizeMenuLabel(part).toLowerCase();
        if (cleaned && !seen.has(cleaned)) {
            seen.add(cleaned);
            result.push(cleaned);
        }
    }
    return result;
}

export function isProtectedVoidMenuItem(item: MenuItemLike): boolean {
    if (item.getAttribute("data-uspp-menu-item") != null) return true;
    if (item.getAttribute("data-void-rmc-moved") != null) return true;
    if (item.getAttribute("data-voidpp-menu-item") != null) return true;
    return false;
}

export function classifyResponseMenuItem(label: string): ResponseMenuItemKey | null {
    const normalized = normalizeMenuLabel(label);
    if (!normalized) return null;
    for (const [key, patterns] of Object.entries(BUILTIN_PATTERNS) as [ResponseMenuItemKey, RegExp[]][]) {
        if (patterns.some(re => re.test(normalized))) {
            return key;
        }
    }
    return null;
}

export function shouldHideResponseMenuItem(
    item: MenuItemLike,
    settings: ResponseMenuHideSettings,
): boolean {
    if (isProtectedVoidMenuItem(item)) return false;

    const label = normalizeMenuLabel(item.textContent || item.getAttribute("aria-label"));
    if (!label) return false;

    const key = classifyResponseMenuItem(label);
    if (key) {
        switch (key) {
            case "branch":
                if (settings.hideBranch) return true;
                break;
            case "share":
                if (settings.hideShare) return true;
                break;
            case "readAloud":
                if (settings.hideReadAloud) return true;
                break;
            case "exportPdf":
                if (settings.hideExportPdf) return true;
                break;
            case "report":
                if (settings.hideReport) return true;
                break;
        }
    }

    const custom = parseCustomLabels(settings.customLabels);
    if (custom.length > 0) {
        const lower = label.toLowerCase();
        if (custom.some(token => lower === token || lower.includes(token))) {
            return true;
        }
    }

    return false;
}

export function isLikelyNonResponseMenu(menuTestId: string | null, labels: string[]): boolean {
    if (menuTestId === "conversation-title-menu") return true;
    return labels.some(label => {
        const normalized = normalizeMenuLabel(label);
        return NON_RESPONSE_MENU_PATTERNS.some(re => re.test(normalized));
    });
}

export function isResponseOverflowMenuLabels(
    menuTestId: string | null,
    labels: string[],
    recentResponseTrigger: boolean,
): boolean {
    if (isLikelyNonResponseMenu(menuTestId, labels)) return false;

    let recognizedCount = 0;
    for (const label of labels) {
        if (classifyResponseMenuItem(label) != null) {
            recognizedCount++;
        }
    }

    if (recognizedCount >= 2) return true;
    if (recentResponseTrigger && recognizedCount >= 1) return true;
    return false;
}

export interface DividerEntry<T> {
    kind: "item" | "separator";
    visible: boolean;
    node: T;
}

export function findOrphanedDividers<T>(entries: DividerEntry<T>[]): T[] {
    const orphaned: T[] = [];
    let seenVisibleItem = false;
    let lastWasVisibleSeparator = false;
    let lastVisibleSeparator: T | null = null;

    for (const entry of entries) {
        if (entry.kind === "item") {
            if (!entry.visible) continue;
            seenVisibleItem = true;
            lastWasVisibleSeparator = false;
            lastVisibleSeparator = null;
            continue;
        }

        // Separator
        if (!seenVisibleItem || lastWasVisibleSeparator) {
            orphaned.push(entry.node);
        } else {
            lastWasVisibleSeparator = true;
            lastVisibleSeparator = entry.node;
        }
    }

    if (lastWasVisibleSeparator && lastVisibleSeparator !== null) {
        orphaned.push(lastVisibleSeparator);
    }

    return orphaned;
}

export function matchesActionButton(
    ariaLabel: string | null,
    title: string | null,
    className: string,
    kind: MoveActionKind,
): boolean {
    if (kind === "star" && /\bvoid-stars-bubble\b/.test(className)) {
        return true;
    }
    const candidates = [normalizeMenuLabel(ariaLabel), normalizeMenuLabel(title)].filter(Boolean);
    const patterns = ACTION_BUTTON_PATTERNS[kind];
    return candidates.some(text => patterns.some(re => re.test(text)));
}

export function getMoveActionFallbackLabel(kind: MoveActionKind, isZh: boolean, active: boolean): string {
    if (isZh) {
        if (kind === "like") return "好评";
        if (kind === "dislike") return "差评";
        return active ? "取消收藏" : "收藏";
    }
    if (kind === "like") return "Good response";
    if (kind === "dislike") return "Bad response";
    return active ? "Unstar" : "Star";
}
