/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./styles.css";

import { definePluginSettings } from "@api/Settings";
import { BrushCleaningIcon } from "@components/icons";
import { Devs } from "@utils/constants";
import { shouldIgnoreComposerMutations } from "@utils/misc";
import definePlugin, { OptionType } from "@utils/types";

import {
    type DividerEntry,
    findOrphanedDividers,
    getMoveActionFallbackLabel,
    isResponseOverflowMenuLabels,
    matchesActionButton,
    type MoveActionKind,
    normalizeMenuLabel,
    shouldHideResponseMenuItem,
} from "./rules";

const HIDDEN_CLASS = "void-rmc-hidden";
const MOVED_INLINE_CLASS = "void-rmc-moved-inline";
const MOVED_ITEM_CLASS = "void-rmc-moved-item";
const ACTIVE_CLASS = "void-rmc-active";
const MOVED_ATTR = "data-void-rmc-moved";
const KIND_ATTR = "data-void-rmc-kind";
const TRIGGER_TTL_MS = 1500;

const MOVE_KINDS: MoveActionKind[] = ["like", "dislike", "star"];

const settings = definePluginSettings({
    hideBranch: {
        type: OptionType.BOOLEAN,
        description: "Hide \"Branch in new chat\" in the response overflow menu.",
        default: false,
    },
    hideShare: {
        type: OptionType.BOOLEAN,
        description: "Hide \"Share\" in the response overflow menu.",
        default: false,
    },
    hideReadAloud: {
        type: OptionType.BOOLEAN,
        description: "Hide \"Read aloud\" in the response overflow menu.",
        default: false,
    },
    hideExportPdf: {
        type: OptionType.BOOLEAN,
        description: "Hide \"Export to PDF\" in the response overflow menu.",
        default: false,
    },
    hideReport: {
        type: OptionType.BOOLEAN,
        description: "Hide \"Report message\" in the response overflow menu.",
        default: true,
    },
    moveLikeToMenu: {
        type: OptionType.BOOLEAN,
        description: "Move \"Good response\" from the inline action bar into the response overflow menu.",
        default: false,
    },
    moveDislikeToMenu: {
        type: OptionType.BOOLEAN,
        description: "Move \"Bad response\" from the inline action bar into the response overflow menu.",
        default: false,
    },
    moveStarToMenu: {
        type: OptionType.BOOLEAN,
        description: "Move \"Star\" (MessageStars) from the inline action bar into the response overflow menu.",
        default: false,
    },
    customLabels: {
        type: OptionType.STRING,
        description: "Extra menu item labels to hide (comma or newline separated, case-insensitive).",
        default: "",
        placeholder: "e.g. Export to PDF, Read aloud",
    },
});

let observer: MutationObserver | null = null;
let inlineSyncTimer: ReturnType<typeof setTimeout> | null = null;
let lastTriggerResponse: HTMLElement | null = null;
let lastTriggerAt = 0;
let isSyncingMenu = false;

function isZhUi(): boolean {
    const lang = (document.documentElement.lang || navigator.language || "").toLowerCase();
    return lang.startsWith("zh");
}

function findResponseContainer(el: Element | null): HTMLElement | null {
    if (!el) return null;
    return el.closest<HTMLElement>('[id^="response-"]');
}

function isResponseMoreTrigger(el: Element | null): HTMLButtonElement | null {
    if (!el) return null;
    const btn = el.closest<HTMLButtonElement>('button[aria-haspopup="menu"]');
    if (!btn) return null;
    if (btn.closest('[role="menu"], [role="dialog"]')) return null;
    const response = findResponseContainer(btn);
    if (!response) return null;
    return btn;
}

function isActionButtonActive(button: HTMLButtonElement): boolean {
    if (button.getAttribute("aria-pressed") === "true") return true;
    if (button.getAttribute("data-active") === "true") return true;
    if (button.classList.contains("is-starred") || button.classList.contains("active")) return true;
    return false;
}

function findActionButton(responseEl: HTMLElement, kind: MoveActionKind): HTMLButtonElement | null {
    const buttons = responseEl.querySelectorAll<HTMLButtonElement>("button");
    for (const btn of buttons) {
        if (btn.closest('[role="menu"]')) continue;
        if (matchesActionButton(btn.getAttribute("aria-label"), btn.getAttribute("title"), btn.className, kind)) {
            return btn;
        }
    }
    return null;
}

function shouldMoveKind(kind: MoveActionKind): boolean {
    if (kind === "like") return settings.store.moveLikeToMenu;
    if (kind === "dislike") return settings.store.moveDislikeToMenu;
    return settings.store.moveStarToMenu;
}

function syncInlineButtonsForResponse(responseEl: HTMLElement): void {
    for (const kind of MOVE_KINDS) {
        const btn = findActionButton(responseEl, kind);
        if (!btn) continue;
        btn.classList.toggle(MOVED_INLINE_CLASS, shouldMoveKind(kind));
    }
}

function syncAllInlineButtons(): void {
    const responses = document.querySelectorAll<HTMLElement>('[id^="response-"]');
    for (const responseEl of responses) {
        syncInlineButtonsForResponse(responseEl);
    }
}

function resolveTriggerResponse(): HTMLElement | null {
    if (lastTriggerResponse?.isConnected && Date.now() - lastTriggerAt <= TRIGGER_TTL_MS) {
        return lastTriggerResponse;
    }
    const expanded = document.querySelector<HTMLButtonElement>(
        '[id^="response-"] button[aria-haspopup="menu"][aria-expanded="true"]',
    );
    if (expanded) {
        const response = findResponseContainer(expanded);
        if (response) return response;
    }
    return lastTriggerResponse?.isConnected ? lastTriggerResponse : null;
}

function getDirectMenuItems(menuEl: HTMLElement): HTMLElement[] {
    return Array.from(menuEl.querySelectorAll<HTMLElement>('[role="menuitem"]'));
}

function isOpenResponseMenu(menuEl: HTMLElement): boolean {
    if (menuEl.hasAttribute("data-closed")) return false;
    if (!menuEl.hasAttribute("data-open")) return false;

    const items = getDirectMenuItems(menuEl).filter(el => !el.hasAttribute(MOVED_ATTR));
    const labels = items.map(el => normalizeMenuLabel(el.textContent || el.getAttribute("aria-label")));
    const recentTrigger = Date.now() - lastTriggerAt <= TRIGGER_TTL_MS && !!lastTriggerResponse?.isConnected;

    return isResponseOverflowMenuLabels(menuEl.getAttribute("data-testid"), labels, recentTrigger);
}

function buildMovedMenuItem(
    menuEl: HTMLElement,
    kind: MoveActionKind,
    sourceButton: HTMLButtonElement,
): HTMLElement {
    const templateItem = getDirectMenuItems(menuEl).find(el => !el.hasAttribute(MOVED_ATTR));
    const item = templateItem ? (templateItem.cloneNode(false) as HTMLElement) : document.createElement("div");

    item.removeAttribute("id");
    item.removeAttribute("data-highlighted");
    item.classList.remove(HIDDEN_CLASS);
    item.classList.add(MOVED_ITEM_CLASS);
    item.setAttribute("role", "menuitem");
    item.setAttribute("tabindex", "0");
    item.setAttribute(MOVED_ATTR, "1");
    item.setAttribute(KIND_ATTR, kind);

    const active = isActionButtonActive(sourceButton);
    item.classList.toggle(ACTIVE_CLASS, active);

    const sourceSvg = sourceButton.querySelector("svg");
    if (sourceSvg) {
        const clonedSvg = sourceSvg.cloneNode(true) as SVGElement;
        const templateSvg = templateItem?.querySelector("svg");
        if (templateSvg) {
            const cls = templateSvg.getAttribute("class");
            if (cls) clonedSvg.setAttribute("class", cls);
        }
        clonedSvg.setAttribute("aria-hidden", "true");
        clonedSvg.removeAttribute("width");
        clonedSvg.removeAttribute("height");
        item.appendChild(clonedSvg);
    }

    const label = normalizeMenuLabel(sourceButton.getAttribute("aria-label") || sourceButton.getAttribute("title"))
        || getMoveActionFallbackLabel(kind, isZhUi(), active);
    item.appendChild(document.createTextNode(label));

    item.addEventListener("click", ev => {
        ev.preventDefault();
        ev.stopPropagation();
        sourceButton.click();
        // Close the Base UI menu cleanly after triggering the underlying action
        document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
    });

    return item;
}

function syncMovedItemsInMenu(menuEl: HTMLElement): void {
    for (const existing of menuEl.querySelectorAll<HTMLElement>(`[${MOVED_ATTR}]`)) {
        existing.remove();
    }

    const enabledKinds = MOVE_KINDS.filter(shouldMoveKind);
    if (enabledKinds.length === 0) return;

    const responseEl = resolveTriggerResponse();
    if (!responseEl) return;

    const firstItem = getDirectMenuItems(menuEl)[0];
    const container = firstItem?.parentElement ?? menuEl;

    for (const kind of enabledKinds) {
        const sourceBtn = findActionButton(responseEl, kind);
        if (!sourceBtn) continue;
        const movedItem = buildMovedMenuItem(menuEl, kind, sourceBtn);
        container.appendChild(movedItem);
    }
}

function syncOrphanedDividers(menuEl: HTMLElement): void {
    const separators = Array.from(menuEl.querySelectorAll<HTMLElement>('[role="separator"]'));
    for (const sep of separators) {
        sep.classList.remove(HIDDEN_CLASS);
    }
    if (separators.length === 0) return;

    const nodes = Array.from(menuEl.querySelectorAll<HTMLElement>('[role="menuitem"], [role="separator"]'));
    const entries: DividerEntry<HTMLElement>[] = nodes.map(node => {
        const role = node.getAttribute("role");
        const visible = !node.classList.contains(HIDDEN_CLASS) && !node.hidden;
        return {
            kind: role === "separator" ? "separator" : "item",
            visible,
            node,
        };
    });

    for (const orphan of findOrphanedDividers(entries)) {
        orphan.classList.add(HIDDEN_CLASS);
    }
}

function syncMenu(menuEl: HTMLElement): void {
    if (isSyncingMenu) return;
    if (!isOpenResponseMenu(menuEl)) return;

    isSyncingMenu = true;
    try {
        const hideSettings = {
            hideBranch: settings.store.hideBranch,
            hideShare: settings.store.hideShare,
            hideReadAloud: settings.store.hideReadAloud,
            hideExportPdf: settings.store.hideExportPdf,
            hideReport: settings.store.hideReport,
            customLabels: settings.store.customLabels,
        };

        for (const item of getDirectMenuItems(menuEl)) {
            if (item.hasAttribute(MOVED_ATTR)) continue;
            item.classList.toggle(HIDDEN_CLASS, shouldHideResponseMenuItem(item, hideSettings));
        }

        syncMovedItemsInMenu(menuEl);
        syncOrphanedDividers(menuEl);
    } finally {
        isSyncingMenu = false;
    }
}

function syncOpenMenus(): void {
    const menus = document.querySelectorAll<HTMLElement>('[role="menu"][data-open]');
    for (const menu of menus) {
        syncMenu(menu);
    }
}

function scheduleInlineSync(): void {
    if (inlineSyncTimer !== null) return;
    inlineSyncTimer = setTimeout(() => {
        inlineSyncTimer = null;
        syncAllInlineButtons();
    }, 120);
}

function handleTriggerEvent(ev: Event): void {
    const target = ev.target instanceof Element ? ev.target : null;
    const trigger = isResponseMoreTrigger(target);
    if (!trigger) return;
    const response = findResponseContainer(trigger);
    if (!response) return;
    lastTriggerResponse = response;
    lastTriggerAt = Date.now();
}

function handleTriggerKeydown(ev: KeyboardEvent): void {
    if (ev.key !== "Enter" && ev.key !== " ") return;
    handleTriggerEvent(ev);
}

function handleMutations(mutations: MutationRecord[]): void {
    if (isSyncingMenu) return;
    if (shouldIgnoreComposerMutations(mutations)) return;

    let needInlineSync = false;
    const menusToSync = new Set<HTMLElement>();

    for (const m of mutations) {
        if (m.type === "attributes") {
            const target = m.target instanceof HTMLElement ? m.target : null;
            if (target?.getAttribute("role") === "menu" && target.hasAttribute("data-open")) {
                menusToSync.add(target);
            }
            continue;
        }

        const targetEl = m.target instanceof HTMLElement ? m.target : null;
        const openParentMenu = targetEl?.closest<HTMLElement>('[role="menu"][data-open]');
        if (openParentMenu) {
            const hasNonMoved = Array.from(m.addedNodes).some(
                n => n instanceof HTMLElement && !n.hasAttribute(MOVED_ATTR),
            );
            if (hasNonMoved) menusToSync.add(openParentMenu);
        }

        for (const node of m.addedNodes) {
            if (!(node instanceof HTMLElement)) continue;
            if (node.hasAttribute(MOVED_ATTR)) continue;
            if (node.getAttribute("role") === "menu" && node.hasAttribute("data-open")) {
                menusToSync.add(node);
            } else if (node.querySelector) {
                const openMenus = node.querySelectorAll<HTMLElement>('[role="menu"][data-open]');
                for (const menu of openMenus) menusToSync.add(menu);

                if (
                    node.id.startsWith("response-")
                    || node.classList.contains("void-stars-bubble")
                    || node.querySelector('[id^="response-"], button[aria-haspopup="menu"], .void-stars-bubble')
                ) {
                    needInlineSync = true;
                }
            }
        }
    }

    for (const menu of menusToSync) {
        syncMenu(menu);
    }
    if (needInlineSync) {
        scheduleInlineSync();
    }
}

function restoreAll(): void {
    for (const el of document.querySelectorAll<HTMLElement>(`.${HIDDEN_CLASS}`)) {
        el.classList.remove(HIDDEN_CLASS);
    }
    for (const el of document.querySelectorAll<HTMLElement>(`.${MOVED_INLINE_CLASS}`)) {
        el.classList.remove(MOVED_INLINE_CLASS);
    }
    for (const el of document.querySelectorAll<HTMLElement>(`[${MOVED_ATTR}]`)) {
        el.remove();
    }
}

export default definePlugin({
    name: "ResponseMenuCleaner",
    icon: BrushCleaningIcon,
    description: "Declutters each response's overflow menu and optionally moves inline action buttons (Like, Dislike, Star) into it.",
    authors: [Devs.Prism],
    tags: ["declutter"],
    managedStyle: "responseMenuCleaner",
    enabledByDefault: false,
    settings,

    start() {
        document.addEventListener("pointerdown", handleTriggerEvent, true);
        document.addEventListener("click", handleTriggerEvent, true);
        document.addEventListener("keydown", handleTriggerKeydown, true);

        observer = new MutationObserver(handleMutations);
        observer.observe(document.body, {
            childList: true,
            subtree: true,
            attributes: true,
            attributeFilter: ["data-open"],
        });

        syncAllInlineButtons();
        syncOpenMenus();
    },

    onSettingsChange() {
        syncAllInlineButtons();
        syncOpenMenus();
    },

    stop() {
        document.removeEventListener("pointerdown", handleTriggerEvent, true);
        document.removeEventListener("click", handleTriggerEvent, true);
        document.removeEventListener("keydown", handleTriggerKeydown, true);
        observer?.disconnect();
        observer = null;
        if (inlineSyncTimer !== null) {
            clearTimeout(inlineSyncTimer);
            inlineSyncTimer = null;
        }
        lastTriggerResponse = null;
        lastTriggerAt = 0;
        restoreAll();
    },
});
