/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings } from "@api/Settings";
import { FrameIcon } from "@components/icons";
import type { ChatPageStoreState } from "@grok-types/stores/ChatPageStore";
import { ChatPageStore } from "@turbopack/common/stores";
import { filters, findByPropsLazy, waitFor } from "@turbopack/turbopack";
import { Devs } from "@utils/constants";
import { registerStyle, unregisterStyle } from "@utils/css";
import { Logger } from "@utils/Logger";
import { mutationsAreEditorOnly } from "@utils/misc";
import definePlugin, { OptionType, StartAt } from "@utils/types";

const logger = new Logger("BetterCanvas");

const STYLE_NAME = "betterCanvas";
const FRAME_STYLE_ID = "void-better-canvas";
const MSG = "void-better-canvas";
const MSG_HELLO = "void-better-canvas-hello";

const PANE = '[class*="pane-card"],[class*="masonry"],[class*="lightbox"]';
const OVERFLOW = '[class*="overflow-auto"],[class*="overflow-y-auto"],[class*="overflow-x-auto"],[class*="overflow-scroll"],[class*="overflow-y-scroll"],[class*="overflow-x-scroll"]';
const SCROLLER = `:is(${PANE}):is(${OVERFLOW}),:is(${PANE}) :is(${OVERFLOW}),:is(main,#grok-content-area,[role="main"]):has([aria-label="Generation mode"]) :is(${OVERFLOW})`;
const IFRAME_SEL = 'iframe[title="Preview"],iframe[src*="grokusercontent.com"],iframe[src*="grok-sandbox.com"],[class*="pane-card"] iframe';

const settings = definePluginSettings({
    themedScrollbar: {
        type: OptionType.BOOLEAN,
        description: "Make project pane and Imagine masonry scrollbars follow Grok's light and dark theme.",
        default: true,
    },
    hideRightPanel: {
        type: OptionType.BOOLEAN,
        description: "Keep Grok's right panel closed on auto-open and restore. A manual open stays open.",
        default: false,
    },
});

interface WorkspaceHook {
    getState: () => {
        canvasExpanded?: boolean;
        toggleCanvas?: (open: boolean, opts?: { animate?: boolean }) => void;
    };
    subscribe: (listener: () => void) => () => void;
}

const WorkspaceStore = findByPropsLazy("useWorkspaceStore") as { useWorkspaceStore?: WorkspaceHook };

let domObs: MutationObserver | null = null;
let themeObs: MutationObserver | null = null;
let unsubWorkspace: (() => void) | null = null;
let cancelWorkspaceWait: (() => void) | null = null;
let collapsing = false;
let manualUntil = 0;
let canvasWasOpen = false;
let panelWasOpen = false;
let seenConv: string | null | undefined;
let convAt = 0;
const MANUAL_HOLD_MS = 3000;
const SWITCH_MS = 250;
const hooked = new WeakSet<HTMLIFrameElement>();

export function isGrokPreviewFrame() {
    const host = location.hostname;
    return host === "grok-sandbox.com"
        || host.endsWith(".grok-sandbox.com")
        || host === "artifacts.grokusercontent.com"
        || host.endsWith(".grokusercontent.com");
}

function isDark() {
    try {
        const scheme = getComputedStyle(document.documentElement).colorScheme.trim().toLowerCase();
        if (scheme === "dark" || scheme.startsWith("dark ")) return true;
        if (scheme === "light" || scheme.startsWith("light ")) return false;
    } catch {
        void 0;
    }
    const html = document.documentElement;
    if (html.classList.contains("dark")) return true;
    if (html.classList.contains("light")) return false;
    if (html.classList.contains("scheme-light") && !html.classList.contains("dark")) return false;
    const tokens = `${html.className} ${document.body?.className ?? ""} ${html.getAttribute("data-theme") ?? ""} ${html.getAttribute("data-color-scheme") ?? ""}`.toLowerCase();
    return html.getAttribute("data-theme") === "dark" || /(^|[\s_-])(dark|night)([\s_-]|$)/.test(tokens);
}

function tokenColor(name: string, darkFallback: string, lightFallback: string) {
    let raw = "";
    try {
        raw = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
    } catch {
        raw = "";
    }
    if (!raw) return isDark() ? darkFallback : lightFallback;
    if (/^(?:#|rgba?\(|hsla?\(|hwb\(|lab\(|lch\(|oklab\(|oklch\(|color\(|var\()/i.test(raw)) return raw;
    return `hsl(${raw})`;
}

function parentCss() {
    const thumb = tokenColor("--border-l2", "#4a4a52", "#c4c4cc");
    const hover = tokenColor("--fg-tertiary", "#9a9aa3", "#8a8a94");
    const track = tokenColor("--surface-l1", "#141416", "#f4f4f5");
    const scheme = isDark() ? "dark" : "light";
    // A comma list only attaches a trailing pseudo to the last clause.
    // Wrap so width/radius/thumb colors stay on the scrollbar, not the Settings form.
    const root = `:is(${SCROLLER})`;
    return `
${IFRAME_SEL} {
    color-scheme: ${scheme} !important;
}

${SCROLLER} {
    color-scheme: ${scheme} !important;
    scrollbar-width: thin !important;
    scrollbar-color: ${thumb} ${track} !important;
}

${root}::-webkit-scrollbar {
    width: 0.5rem !important;
    height: 0.5rem !important;
}

${root}::-webkit-scrollbar-track,
${root}::-webkit-scrollbar-corner {
    background: ${track} !important;
}

${root}::-webkit-scrollbar-thumb {
    background-color: ${thumb} !important;
    background-clip: padding-box !important;
    border: 0.125rem solid transparent !important;
    border-radius: 999px !important;
}

${root}::-webkit-scrollbar-thumb:hover {
    background-color: ${hover} !important;
}
`;
}

function frameCss(dark: boolean) {
    const thumb = dark ? "#4a4a52" : "#c4c4cc";
    const track = dark ? "#141416" : "#f4f4f5";
    const hover = dark ? "#9a9aa3" : "#8a8a94";
    const scheme = dark ? "dark" : "light";
    return `html,body,:root{color-scheme:${scheme}!important}`
        + `*{scrollbar-width:thin!important;scrollbar-color:${thumb} ${track}!important}`
        + "*::-webkit-scrollbar{width:.5rem!important;height:.5rem!important}"
        + `*::-webkit-scrollbar-track,*::-webkit-scrollbar-corner{background:${track}!important}`
        + `*::-webkit-scrollbar-thumb{background-color:${thumb}!important;background-clip:padding-box!important;border:.125rem solid transparent!important;border-radius:999px!important}`
        + `*::-webkit-scrollbar-thumb:hover{background-color:${hover}!important}`;
}

function applyToDocument(doc: Document, dark: boolean) {
    let el = doc.getElementById(FRAME_STYLE_ID) as HTMLStyleElement | null;
    if (!el) {
        el = doc.createElement("style");
        el.id = FRAME_STYLE_ID;
        (doc.head ?? doc.documentElement).appendChild(el);
    }
    el.textContent = frameCss(dark);
}

function clearDocument(doc: Document) {
    doc.getElementById(FRAME_STYLE_ID)?.remove();
}

let frameObs: MutationObserver | null = null;
let frameDark = false;
let frameReady = false;

function paintSrcdoc(iframe: HTMLIFrameElement, dark: boolean) {
    let src = "";
    try {
        src = iframe.getAttribute("srcdoc") || iframe.srcdoc || "";
    } catch {
        return;
    }
    if (!src) return;
    const scheme = dark ? "dark" : "light";
    if (src.includes(`id="${FRAME_STYLE_ID}"`) && src.includes(`color-scheme:${scheme}`)) return;
    const inject = `<meta name="color-scheme" content="${scheme}"><style id="${FRAME_STYLE_ID}">${frameCss(dark)}</style>`;
    const stripped = src
        .replaceAll(/<meta\s+name=["']color-scheme["'][^>]*>/gi, "")
        .replaceAll(/<style\s+id=["']void-better-canvas["']>[\s\S]*?<\/style>/gi, "");
    try {
        iframe.srcdoc = inject + stripped;
    } catch {
        void 0;
    }
}

function paintFrameTree(dark: boolean) {
    frameDark = dark;
    frameReady = true;
    const visit = (doc: Document) => {
        applyToDocument(doc, dark);
        doc.querySelectorAll("iframe").forEach(frame => {
            paintSrcdoc(frame, dark);
            try {
                if (frame.contentDocument) visit(frame.contentDocument);
            } catch {
                void 0;
            }
        });
    };
    visit(document);
}

function framePrefersDark() {
    try {
        if (window.matchMedia("(prefers-color-scheme: dark)").matches) return true;
    } catch {
        void 0;
    }
    return isDark();
}

export function bootstrapPreviewFrame() {
    window.addEventListener("message", onFrameMessage);
    paintFrameTree(framePrefersDark());
    if (!frameObs) {
        frameObs = new MutationObserver(records => {
            if (!frameReady) return;
            const dirty = records.some(record => {
                if (record.type === "attributes") return record.attributeName === "srcdoc";
                return [...record.addedNodes].some(node =>
                    node instanceof Element && (node.tagName === "IFRAME" || !!node.querySelector("iframe")),
                );
            });
            if (dirty) paintFrameTree(frameDark);
        });
        frameObs.observe(document.documentElement, { childList: true, subtree: true, attributes: true, attributeFilter: ["srcdoc"] });
    }
    try {
        window.parent.postMessage({ type: MSG_HELLO }, "*");
    } catch {
        void 0;
    }
}

function onFrameMessage(event: MessageEvent) {
    const { data } = event;
    if (!data || data.type !== MSG) return;
    if (data.off) {
        frameReady = false;
        clearDocument(document);
        return;
    }
    paintFrameTree(data.dark === true);
}

function postIframe(iframe: HTMLIFrameElement, payload: { type: string; dark?: boolean; off?: boolean }) {
    try {
        iframe.contentWindow?.postMessage(payload, "*");
    } catch {
        void 0;
    }
}

function paintIframe(iframe: HTMLIFrameElement) {
    if (!settings.store.themedScrollbar) return;
    const dark = isDark();
    try {
        const doc = iframe.contentDocument;
        if (doc) applyToDocument(doc, dark);
    } catch {
        void 0;
    }
    postIframe(iframe, { type: MSG, dark });
}

function clearIframe(iframe: HTMLIFrameElement) {
    try {
        const doc = iframe.contentDocument;
        if (doc) clearDocument(doc);
    } catch {
        void 0;
    }
    postIframe(iframe, { type: MSG, off: true });
}

function hookIframe(iframe: HTMLIFrameElement) {
    paintIframe(iframe);
    if (hooked.has(iframe)) return;
    hooked.add(iframe);
    iframe.addEventListener("load", () => paintIframe(iframe));
}

function scanIframes() {
    document.querySelectorAll<HTMLIFrameElement>(IFRAME_SEL).forEach(hookIframe);
}

function clearIframes() {
    document.querySelectorAll<HTMLIFrameElement>(IFRAME_SEL).forEach(clearIframe);
}

function replyFrame(src: Window, payload: { type: string; dark?: boolean; off?: boolean }) {
    try {
        src.postMessage(payload, "*");
    } catch {
        void 0;
    }
}

function onParentMessage(event: MessageEvent) {
    const { data } = event;
    if (!data || data.type !== MSG_HELLO) return;
    const src = event.source as Window | null;
    if (!src) return;
    if (!settings.store.themedScrollbar) {
        replyFrame(src, { type: MSG, off: true });
        return;
    }
    replyFrame(src, { type: MSG, dark: isDark() });
}

let lastThemeDark: boolean | null = null;

function refreshScrollbar() {
    lastThemeDark = isDark();
    registerStyle(STYLE_NAME, parentCss());
    scanIframes();
}

function onThemeMutate() {
    const dark = isDark();
    if (dark === lastThemeDark) return;
    refreshScrollbar();
}

function startScrollbar() {
    refreshScrollbar();
    if (domObs) return;
    domObs = new MutationObserver(list => {
        if (mutationsAreEditorOnly(list)) return;
        scanIframes();
    });
    domObs.observe(document.documentElement, { childList: true, subtree: true });
    themeObs = new MutationObserver(onThemeMutate);
    themeObs.observe(document.documentElement, { attributes: true, attributeFilter: ["class", "data-theme", "data-color-scheme", "style"] });
}

function stopScrollbar() {
    unregisterStyle(STYLE_NAME);
    clearIframes();
    domObs?.disconnect();
    themeObs?.disconnect();
    domObs = null;
    themeObs = null;
    lastThemeDark = null;
}

function isRightOpen(s: ChatPageStoreState) {
    return s.sidePanelContent?.type === "rightPanel";
}

function userHeld() {
    return Date.now() < manualUntil;
}

function inProjectsGroup(node: Element) {
    if (node.closest("#app-sidebar [data-reorder-item='projects'], #app-sidebar [data-project-row]")) return true;
    const group = node.closest("[data-sidebar='group']");
    if (!group) return false;
    if (group.querySelector("button[aria-label='New project'], button[aria-label='Projects options'], button[aria-label='Add project'], button[aria-label='All projects'], button[aria-label='添加项目'], button[aria-label='全部项目'], button[aria-label='新项目'], button[aria-label='项目选项']")) return true;
    for (const btn of group.querySelectorAll("button[aria-label]")) {
        const label = (btn.getAttribute("aria-label") ?? "").trim();
        if (label === "Projects" || label === "项目") return true;
    }
    return false;
}

function markManual(target: EventTarget | null): boolean {
    if (!(target instanceof Element)) return false;
    const node = target.closest("button,a,[role='menuitem'],[role='tab'],[role='option']") ?? target;
    const aria = `${node.getAttribute("aria-label") ?? ""} ${node.getAttribute("title") ?? ""}`.toLowerCase();
    const text = (node.textContent ?? "").replaceAll(/\s+/g, " ").trim().toLowerCase().slice(0, 64);
    const blob = `${aria} ${text}`;
    const inPane = !!node.closest("[class*='pane-card']");
    const project = inProjectsGroup(target);
    const named = /^(options|options for )/.test(blob)
        || /\b(settings|files|preview|canvas)\b|设置|文件/.test(blob)
        || (/\btoggle\b/.test(blob) && /\bpane(?:l)?\b/.test(blob))
        || /\bhide pane\b/.test(blob);
    if (!project && !inPane && !named) return false;
    manualUntil = Date.now() + MANUAL_HOLD_MS;
    return true;
}

function onManualPointer(e: Event) {
    if (!markManual(e.target)) manualUntil = 0;
}

function onManualKey(e: KeyboardEvent) {
    if (e.key !== "Enter" && e.key !== " ") return;
    if (!markManual(e.target)) manualUntil = 0;
}

function bindGesture() {
    document.addEventListener("pointerdown", onManualPointer, true);
    document.addEventListener("keydown", onManualKey, true);
}

function unbindGesture() {
    document.removeEventListener("pointerdown", onManualPointer, true);
    document.removeEventListener("keydown", onManualKey, true);
    manualUntil = 0;
}

function callFn(fn: unknown, thisArg: unknown): boolean {
    if (typeof fn !== "function") return false;
    fn.call(thisArg);
    return true;
}

function conversationId() {
    try {
        const id = (ChatPageStore.useChatPageStore?.getState?.() as { conversationId?: string } | undefined)?.conversationId;
        return typeof id === "string" && id ? id : null;
    } catch {
        return null;
    }
}

function switchedChat() {
    const id = conversationId();
    if (seenConv === undefined) {
        seenConv = id;
        return false;
    }
    if (id !== seenConv) {
        seenConv = id;
        convAt = Date.now();
    }
    if (userHeld()) return false;
    return Date.now() - convAt < SWITCH_MS;
}

function collapseCanvas(opts?: { force?: boolean }) {
    const switched = switchedChat();
    if (collapsing || !settings.store.hideRightPanel) return;
    try {
        const hook = WorkspaceStore.useWorkspaceStore;
        if (!hook?.getState) return;
        const state = hook.getState();
        const toggle = state.toggleCanvas;
        const open = !!state.canvasExpanded && typeof toggle === "function";
        const becameOpen = open && !canvasWasOpen;
        canvasWasOpen = open;
        if (!open) return;
        if (!opts?.force && !switched && (userHeld() || !becameOpen)) return;
        collapsing = true;
        toggle(false, { animate: false });
        canvasWasOpen = false;
    } catch (e) {
        logger.debug("hide canvas failed", e);
    } finally {
        collapsing = false;
    }
}

function enforce(opts?: { force?: boolean }) {
    if (!settings.store.hideRightPanel) return;
    const switched = switchedChat();
    collapseCanvas(opts);
    try {
        const hook = ChatPageStore.useChatPageStore;
        if (!hook || typeof hook.getState !== "function") return;
        const state = hook.getState();
        const open = isRightOpen(state);
        const becameOpen = open && !panelWasOpen;
        panelWasOpen = open;
        if (!open) return;
        if (!opts?.force && !switched && (userHeld() || !becameOpen)) return;
        panelWasOpen = false;
        const api = hook as typeof hook & {
            closeSidePanelExplicitly?: () => void;
            closeSidePanel?: () => void;
        };
        if (callFn(state.closeSidePanelExplicitly, state)) return;
        if (callFn(api.closeSidePanelExplicitly, api)) return;
        if (callFn(state.closeSidePanel, state)) return;
        if (callFn(api.closeSidePanel, api)) return;
        state.setSidePanelContent?.(null);
    } catch (e) {
        logger.debug("hide right panel failed", e);
    }
}

function bindWorkspace(mod?: { useWorkspaceStore?: WorkspaceHook }) {
    if (unsubWorkspace) return;
    const hook = mod?.useWorkspaceStore ?? WorkspaceStore.useWorkspaceStore;
    if (!hook?.subscribe) return;
    unsubWorkspace = hook.subscribe(() => collapseCanvas());
    canvasWasOpen = false;
    collapseCanvas();
}

let hideWasOn = false;

function syncScrollbar() {
    if (settings.store.themedScrollbar) startScrollbar();
    else stopScrollbar();
}

function noteHide(): boolean {
    const hide = !!settings.store.hideRightPanel;
    const turnedOn = hide && !hideWasOn;
    hideWasOn = hide;
    return turnedOn;
}

function apply() {
    syncScrollbar();
    noteHide();
    enforce();
}

export default definePlugin({
    name: "BetterCanvas",
    icon: FrameIcon,
    description: "Theme the project pane and Imagine masonry scrollbars and optionally keep the right panel closed.",
    authors: [Devs.p],
    tags: ["appearance"],
    enabledByDefault: true,
    startAt: StartAt.TurbopackReady,
    settings,

    start() {
        window.addEventListener("message", onParentMessage);
        bindGesture();
        bindWorkspace();
        if (!unsubWorkspace) cancelWorkspaceWait = waitFor(filters.byProps("useWorkspaceStore"), bindWorkspace);
        apply();
    },

    onSettingsChange() {
        syncScrollbar();
        if (noteHide()) enforce({ force: true });
    },

    stop() {
        window.removeEventListener("message", onParentMessage);
        unbindGesture();
        cancelWorkspaceWait?.();
        cancelWorkspaceWait = null;
        unsubWorkspace?.();
        unsubWorkspace = null;
        stopScrollbar();
    },

    zustand: {
        ChatPageStore: {
            selector: isRightOpen,
            handler(open: boolean) {
                if (open) enforce();
            },
        },
    },

    patches: [
        {
            find: "willRestoreRightPanelByIntent",
            replacement: {
                match: /willRestoreRightPanelByIntent=(\i)=>\{/,
                replace: "willRestoreRightPanelByIntent=$1=>{if($self.settings.store.hideRightPanel)return!1;",
            },
        },
        {
            find: 'source:"auto"',
            all: true,
            replacement: [
                {
                    match: /&&(\i)\(\{source:"auto",view:"browser"\}\)/,
                    replace: '&&!$self.settings.store.hideRightPanel&&$1({source:"auto",view:"browser"})',
                },
                {
                    match: /&&(\i)\((\i\?\{source:"auto",view:"browser"\}:\{source:"auto"\}|\{source:"auto"\})\)/,
                    replace: "&&!$self.settings.store.hideRightPanel&&$1($2)",
                    noWarn: true,
                },
            ],
        },
    ],
});
