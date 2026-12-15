/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./styles.css";

import { definePluginSettings, PlainSettings, SettingsStore } from "@api/Settings";
import { ButtonWithTooltip, ChatBarButton, Flex, SettingsDescription, SettingsSwitch, SettingsTitle } from "@components";
import { ErrorBoundary } from "@components/ErrorBoundary";
import { AutoModeIcon, BuildModeIcon, ChevronDownIcon, ChevronUpIcon, ConnectedAppsIcon, FastModeIcon, GripVerticalIcon, LightbulbIcon, Minimize2Icon } from "@components/icons";
import type { ModesStoreState } from "@grok-types/stores/ModesStore";
import type { RoutingStoreState } from "@grok-types/stores/RoutingStore";
import { React } from "@turbopack/common/react";
import { ChatPageStore, MessageStore, ModesStore, RoutingStore, SettingsStore as GrokSettings } from "@turbopack/common/stores";
import { Devs } from "@utils/constants";
import { classes, classNameFactory } from "@utils/css";
import { Logger } from "@utils/Logger";
import { isImeEvent, shouldIgnoreComposerMutations } from "@utils/misc";
import definePlugin, { OptionType, StartAt } from "@utils/types";
import type { DragEvent, MouseEvent } from "react";

import { bindAttachOpen } from "./attachOpen";
import { keepHarvestedGlyph } from "./glyphs";

const logger = new Logger("BetterModeSelect");
const cl = classNameFactory("void-cms-");

const MODES = [
    { id: "auto", pin: "pinAuto", label: "Auto", Icon: AutoModeIcon },
    { id: "fast", pin: "pinFast", label: "Fast", Icon: FastModeIcon },
    { id: "expert", pin: "pinExpert", label: "Expert", Icon: LightbulbIcon },
    { id: "heavy", pin: "pinHeavy", label: "Heavy", Icon: ConnectedAppsIcon },
    { id: "build", pin: "pinBuild", label: "Build", Icon: BuildModeIcon },
] as const;

type ModeId = (typeof MODES)[number]["id"];
type PinKey = (typeof MODES)[number]["pin"];

const KNOWN_IDS = new Set<string>(MODES.map(m => m.id));
const PIN_BY_ID: Record<string, PinKey> = Object.fromEntries(MODES.map(m => [m.id, m.pin]));
const MODE_BY_ID = Object.fromEntries(MODES.map(m => [m.id, m])) as Record<ModeId, (typeof MODES)[number]>;
const DEFAULT_PIN_ORDER = "heavy,build";
const SETTING_KEYS = ["pinAuto", "pinFast", "pinExpert", "pinHeavy", "pinBuild", "showLabels", "hideNativeTrigger", "pinOrder"] as const;

const ITEM_SEL = "[role='menuitem'], [role='option'], [data-radix-collection-item]";
const MENU_ROOT_SEL = [
    "[data-radix-popper-content-wrapper]",
    "[data-radix-menu-content]",
    "[data-radix-dropdown-menu-content]",
    "[data-radix-select-content]",
    "[data-radix-popover-content]",
    "[role='menu']",
    "[role='listbox']",
].join(", ");
const TRIGGER_SEL = "#model-select-trigger, form[data-composer] [data-query-bar-mode-select] > button, .query-bar [data-query-bar-mode-select] button";
const PICK_MS = 900;
const POINTER: PointerEventInit = { bubbles: true, cancelable: true, pointerId: 1, pointerType: "mouse", button: 0 };
const GHOST_STYLE = { opacity: "0", visibility: "hidden" } as const;
let attachOpenAbort: AbortController | null = null;

const settings = definePluginSettings({
    pinList: {
        type: OptionType.COMPONENT,
        description: "Toggle pins and drag to set chip order. Ctrl+M cycles only the pinned models.",
        component: PinOrderEditor,
    },
    hideNativeTrigger: {
        type: OptionType.BOOLEAN,
        description: "Hide the native mode menu button and keep its popup invisible.",
        default: true,
    },
    showLabels: {
        type: OptionType.BOOLEAN,
        description: "Show mode names on pinned chips.",
        default: false,
    },
    pinAuto: {
        type: OptionType.BOOLEAN,
        description: "Pin Auto as a chip.",
        default: false,
        hidden: true,
    },
    pinFast: {
        type: OptionType.BOOLEAN,
        description: "Pin Fast as a chip.",
        default: false,
        hidden: true,
    },
    pinExpert: {
        type: OptionType.BOOLEAN,
        description: "Pin Expert as a chip.",
        default: false,
        hidden: true,
    },
    pinHeavy: {
        type: OptionType.BOOLEAN,
        description: "Pin Heavy as a chip.",
        default: true,
        hidden: true,
    },
    pinBuild: {
        type: OptionType.BOOLEAN,
        description: "Pin Build as a chip.",
        default: true,
        hidden: true,
    },
    pinOrder: {
        type: OptionType.STRING,
        description: "Order of pinned chips.",
        default: DEFAULT_PIN_ORDER,
        hidden: true,
    },
});

const OLD_NAME = "CompactModeSelect";
const NEW_NAME = "BetterModeSelect";

function renameList(list: unknown): string[] | undefined {
    if (!Array.isArray(list) || !list.includes(OLD_NAME)) return undefined;
    const seen = new Set<string>();
    const next: string[] = [];
    for (const item of list) {
        if (typeof item !== "string") continue;
        const name = item === OLD_NAME ? NEW_NAME : item;
        if (seen.has(name)) continue;
        seen.add(name);
        next.push(name);
    }
    return next;
}

function migrateLegacy() {
    const bag = PlainSettings.plugins;
    const old = bag[OLD_NAME];
    const meta = bag.Settings;
    const menu = bag.PluginsFlyout?.menuPlugins;
    const known = meta?.knownPlugins;
    const pinned = renameList(meta?.pinnedPlugins);
    const starred = renameList(meta?.starredPlugins);
    const menuRec = menu && typeof menu === "object" && !Array.isArray(menu) ? menu as Record<string, unknown> : undefined;
    const knownRec = known && typeof known === "object" && !Array.isArray(known) ? known as Record<string, unknown> : undefined;
    const menuHas = !!menuRec && OLD_NAME in menuRec;
    const knownHas = !!knownRec && OLD_NAME in knownRec;
    if (!old && !menuHas && !knownHas && !pinned && !starred) return;

    if (old) {
        const target = bag[NEW_NAME] ??= {};
        const keys = Object.keys(target);
        const stub = keys.length === 0 || (keys.length === 1 && keys[0] === "enabled");
        for (const key of Object.keys(old)) {
            if (stub || !(key in target)) target[key] = old[key];
        }
        delete bag[OLD_NAME];
    }

    if (meta) {
        if (pinned) meta.pinnedPlugins = pinned;
        if (starred) meta.starredPlugins = starred;
        if (knownHas && knownRec) {
            if (!(NEW_NAME in knownRec)) knownRec[NEW_NAME] = knownRec[OLD_NAME];
            delete knownRec[OLD_NAME];
        }
    }

    if (menuHas && menuRec) {
        if (!(NEW_NAME in menuRec)) menuRec[NEW_NAME] = menuRec[OLD_NAME];
        delete menuRec[OLD_NAME];
    }

    SettingsStore.markAsChanged();
    logger.info("Migrated CompactModeSelect into BetterModeSelect");
}

const pluginName = Object.getOwnPropertyDescriptor(settings, "pluginName");
if (pluginName?.set && pluginName.get) {
    Object.defineProperty(settings, "pluginName", {
        configurable: true,
        enumerable: true,
        get: pluginName.get,
        set(name: string) {
            if (name === NEW_NAME) migrateLegacy();
            pluginName.set!.call(settings, name);
        },
    });
}

let picking = false;
let harvesting = false;
const harvested = new Map<string, string>();
const harvestListeners = new Set<() => void>();
const ghosts = new Set<HTMLElement>();
let hotkeyAbort: AbortController | null = null;
let cloakWatch: MutationObserver | null = null;

function uncloak() {
    for (const host of ghosts) {
        host.classList.remove(cl("ghost"));
        host.style.removeProperty("opacity");
        host.style.removeProperty("visibility");
        host.style.removeProperty("pointer-events");
    }
    ghosts.clear();
}

function setPicking(on: boolean) {
    picking = on;
    document.documentElement.classList.toggle("void-cms-picking", on);
    if (on) {
        cloakWatch ??= new MutationObserver(onCloakMutations);
        cloakWatch.observe(document.documentElement, { childList: true, subtree: true });
        return;
    }
    cloakWatch?.disconnect();
    cloakWatch = null;
    document.documentElement.classList.remove("void-cms-picked");
    uncloak();
}

function notifyHarvest() {
    for (const fn of harvestListeners) fn();
}

function parseOrder(raw: unknown): ModeId[] {
    const seen = new Set<string>();
    const ordered: ModeId[] = [];
    for (const token of String(raw ?? "").split(/[,\s]+/)) {
        const id = token.toLowerCase();
        if (!KNOWN_IDS.has(id) || seen.has(id)) continue;
        seen.add(id);
        ordered.push(id as ModeId);
    }
    for (const m of MODES) {
        if (seen.has(m.id)) continue;
        ordered.push(m.id);
    }
    return ordered;
}

function reorder(ids: ModeId[], from: number, to: number) {
    if (from === to || from < 0 || to < 0 || to >= ids.length) return ids;
    const next = ids.slice();
    const [item] = next.splice(from, 1);
    next.splice(to, 0, item);
    return next;
}

function setOrder(ids: ModeId[]) {
    settings.store.pinOrder = ids.join(",");
}

function setPinned(pin: PinKey, on: boolean) {
    settings.store[pin] = on;
}

function pinnedIdsFrom(pinOrder: unknown, pins: Partial<Record<PinKey, boolean>>, catalog: { id: string }[]): ModeId[] {
    const known = catalog.filter(c => KNOWN_IDS.has(c.id));
    return parseOrder(pinOrder).filter(id => {
        if (!pins[PIN_BY_ID[id]]) return false;
        if (id === "build" || !known.length) return true;
        return known.some(c => c.id === id);
    });
}

function inIncognito(): boolean {
    try {
        return GrokSettings.useSettingsStore.getState().isIncognito === true;
    } catch {
        return false;
    }
}

function privateBuild(): boolean {
    if (inIncognito()) return true;
    try {
        const { route } = RoutingStore.useRoutingStore.getState();
        if (route?.temporary) return true;
        let cid = String(route?.conversationId || "");
        const chatHook = ChatPageStore.useChatPageStore;
        if (!cid && typeof chatHook === "function") {
            const chat = chatHook.getState();
            cid = String(chat.conversationId || chat.optimisticConversationId || "");
        }
        if (!cid) return false;
        const conv = MessageStore.useMessageStore.getState().conversations[cid] as { temporary?: boolean } | undefined;
        return conv?.temporary === true;
    } catch {
        return false;
    }
}

function withoutIncognitoBuild(ids: ModeId[], hide = privateBuild()): ModeId[] {
    if (!hide) return ids;
    return ids.filter(id => id !== "build");
}

function withIncognitoAuto(ids: ModeId[], hide = privateBuild()): ModeId[] {
    if (!hide || ids.includes("auto")) return ids;
    let selected = "";
    try {
        selected = String(ModesStore.useModesStore.getState().selectedModeId || "");
    } catch {
        return ids;
    }
    if (selected !== "auto" && selected !== "build") return ids;
    return ["auto", ...ids];
}

function pinnedIds(): ModeId[] {
    const cfg = settings.store;
    return withIncognitoAuto(withoutIncognitoBuild(pinnedIdsFrom(cfg.pinOrder, cfg, ModesStore.useModesStore.getState().modes ?? [])));
}

let incognitoObs: MutationObserver | null = null;
let offIncognitoWatch: (() => void) | null = null;
let offRouteWatch: (() => void) | null = null;

function hideBuildMenuItems() {
    const hide = privateBuild();
    document.documentElement.toggleAttribute("data-void-cms-incognito", hide);
    for (const el of document.querySelectorAll<HTMLElement>(ITEM_SEL)) {
        if (!matchItem(el, "build")) continue;
        el.classList.toggle(cl("incognito-hide"), hide);
    }
}

function watchIncognitoMenu() {
    hideBuildMenuItems();
    if (!privateBuild()) {
        incognitoObs?.disconnect();
        incognitoObs = null;
        return;
    }
    if (incognitoObs) return;
    incognitoObs = new MutationObserver(list => {
        if (shouldIgnoreComposerMutations(list)) return;
        hideBuildMenuItems();
    });
    incognitoObs.observe(document.documentElement, { childList: true, subtree: true });
}

function nextPinnedId(current: string): ModeId | undefined {
    const ids = pinnedIds();
    if (ids.length < 2) return;
    const next = ids[(ids.indexOf(current as ModeId) + 1) % ids.length];
    return next && next !== current ? next : undefined;
}

function itemText(el: Element) {
    return `${el.getAttribute("aria-label") ?? ""} ${el.textContent ?? ""}`.replaceAll(/\s+/g, " ").trim().toLowerCase();
}

function titlesFor(id: string) {
    const mode = MODES.find(m => m.id === id);
    const catalogTitle = ModesStore.useModesStore.getState().modes.find(m => m.id === id)?.title;
    return [catalogTitle, mode?.label, id].filter((t): t is string => !!t).map(t => t.toLowerCase());
}

function matchItem(el: Element, id: string) {
    const hay = itemText(el);
    if (!hay) return false;
    return titlesFor(id).some(t => hay === t || hay.startsWith(`${t} `));
}

function isModeMenu(items: HTMLElement[]) {
    return items.filter(el => MODES.some(m => matchItem(el, m.id))).length >= 2;
}

const UNSAFE_GHOST_SEL = 'form, [data-composer], .query-bar, [contenteditable="true"], main, nav, #grok-content-area';

function ghostHost(el: HTMLElement): HTMLElement {
    const wrap = el.closest("[data-radix-popper-content-wrapper]");
    if (wrap instanceof HTMLElement) return wrap;
    for (let n: HTMLElement | null = el; n && n !== document.body && n !== document.documentElement; n = n.parentElement) {
        if (n.matches(UNSAFE_GHOST_SEL) || n.querySelector(UNSAFE_GHOST_SEL)) break;
        const pos = getComputedStyle(n).position;
        if (pos === "fixed" || pos === "absolute") return n;
    }
    return el;
}

function cloak(menu: { root: HTMLElement; items: HTMLElement[] }) {
    const host = ghostHost(menu.root);
    if (ghosts.has(host)) return;
    host.classList.add(cl("ghost"));
    host.style.setProperty("opacity", GHOST_STYLE.opacity, "important");
    host.style.setProperty("visibility", GHOST_STYLE.visibility, "important");
    ghosts.add(host);
}

function lockGhosts() {
    document.documentElement.classList.add("void-cms-picked");
    for (const host of ghosts) host.style.setProperty("pointer-events", "none", "important");
}

function modeMenu(): { root: HTMLElement; items: HTMLElement[] } | null {
    for (const root of document.querySelectorAll(MENU_ROOT_SEL)) {
        if (!(root instanceof HTMLElement)) continue;
        const items = [...root.querySelectorAll<HTMLElement>(ITEM_SEL)];
        if (isModeMenu(items)) return { root, items };
    }
    const loose = [...document.querySelectorAll<HTMLElement>(ITEM_SEL)].filter(el => MODES.some(m => matchItem(el, m.id)));
    if (loose.length < 2) return null;
    const nested = loose[0].closest(MENU_ROOT_SEL);
    const root = nested instanceof HTMLElement ? nested : ghostHost(loose[0]);
    return { root, items: loose };
}

function onCloakMutations() {
    const menu = modeMenu();
    if (menu) cloak(menu);
}

function waitUntil(ok: () => boolean) {
    const start = performance.now();
    return new Promise<boolean>(resolve => {
        const tick = () => {
            if (ok()) {
                resolve(true);
                return;
            }
            if (performance.now() - start > PICK_MS) {
                resolve(false);
                return;
            }
            requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
    });
}

async function waitForMenu() {
    await waitUntil(() => {
        const menu = modeMenu();
        if (menu) cloak(menu);
        return !!menu;
    });
    return modeMenu();
}

function waitForGone() {
    return waitUntil(() => !modeMenu());
}

function nativeTrigger() {
    return document.querySelector<HTMLButtonElement>(TRIGGER_SEL);
}

function modelTrigger() {
    const byId = document.getElementById("model-select-trigger");
    if (byId instanceof HTMLButtonElement) return byId;
    return nativeTrigger();
}

function isModelHotkey(e: KeyboardEvent) {
    if (e.repeat || isImeEvent(e)) return false;
    if (!e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return false;
    return e.code === "KeyM" || e.key === "m" || e.key === "M";
}

function typingOutsideComposer(target: EventTarget | null) {
    if (!(target instanceof Element) || target.closest(".query-bar, form[data-composer]")) return false;
    if (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
    return target instanceof HTMLElement && target.isContentEditable;
}

function closeModelMenu() {
    const btn = modelTrigger();
    if (!btn) return;
    if (btn.getAttribute("data-state") !== "open" && btn.getAttribute("aria-expanded") !== "true") return;
    clickEl(btn);
}

function composerReady() {
    const page = RoutingStore.useRoutingStore.getState().route?.page;
    if (page === "bot" || (typeof page === "string" && page.startsWith("imagine"))) return false;
    return !!modelTrigger();
}

function onModelHotkey(e: KeyboardEvent) {
    if (!isModelHotkey(e) || picking || typingOutsideComposer(e.target) || !composerReady()) return;
    const current = String(ModesStore.useModesStore.getState().selectedModeId || "");
    const next = nextPinnedId(current);
    if (!next) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    ModesStore.useModesStore.getState().setSelectedModeId(next, { source: "user" });
    closeModelMenu();
}

function bindModelHotkey() {
    hotkeyAbort?.abort();
    hotkeyAbort = new AbortController();
    document.addEventListener("keydown", onModelHotkey, { capture: true, signal: hotkeyAbort.signal });
}

function unbindModelHotkey() {
    hotkeyAbort?.abort();
    hotkeyAbort = null;
}

function clickEl(el: HTMLElement) {
    el.dispatchEvent(new PointerEvent("pointerdown", POINTER));
    el.dispatchEvent(new PointerEvent("pointerup", POINTER));
    el.click();
}

function paintCurrent(el: Element) {
    for (const attr of ["fill", "stroke"]) {
        const v = el.getAttribute(attr);
        if (!v || v === "none" || v === "currentColor") continue;
        el.setAttribute(attr, "currentColor");
    }
    for (const name of el.getAttributeNames()) {
        if (name.startsWith("on")) el.removeAttribute(name);
    }
    el.removeAttribute("class");
}

function normalizeSvg(src: SVGSVGElement) {
    const svg = src.cloneNode(true) as SVGSVGElement;
    svg.setAttribute("width", "18");
    svg.setAttribute("height", "18");
    svg.setAttribute("aria-hidden", "true");
    svg.querySelectorAll("script").forEach(n => n.remove());
    paintCurrent(svg);
    svg.querySelectorAll("*").forEach(paintCurrent);
    return svg.outerHTML;
}

function stashGlyphs(items: HTMLElement[]) {
    let added = false;
    for (const item of items) {
        const mode = MODES.find(m => matchItem(item, m.id));
        if (!mode || harvested.has(mode.id)) continue;
        const svg = item.querySelector("svg");
        if (!(svg instanceof SVGSVGElement)) continue;
        const markup = normalizeSvg(svg);
        if (!keepHarvestedGlyph(mode.id, markup)) continue;
        harvested.set(mode.id, markup);
        added = true;
    }
    if (added) notifyHarvest();
}

async function harvestIcons() {
    if (harvesting || picking || harvested.size > 0) return;
    if (document.documentElement.hasAttribute("data-void-mode-sync-restore")) return;
    const trigger = nativeTrigger();
    if (!trigger) return;
    harvesting = true;
    setPicking(true);
    try {
        let menu = modeMenu();
        if (!menu) {
            clickEl(trigger);
            menu = await waitForMenu();
        }
        if (!menu) return;
        cloak(menu);
        stashGlyphs(menu.items);
        if (modeMenu()) clickEl(trigger);
        lockGhosts();
        await waitForGone();
    } catch (e) {
        logger.warn("Failed to harvest mode icons:", e);
    } finally {
        setPicking(false);
        harvesting = false;
    }
}

async function selectMode(id: string) {
    if (picking) return;
    const store = ModesStore.useModesStore.getState();
    if (String(store.selectedModeId || "") === id) return;
    store.setSelectedModeId(id, { source: "user" });
    closeModelMenu();
}

function useNativeGlyph(id: string) {
    const [, bump] = React.useState(0);
    React.useEffect(() => {
        const onHarvest = () => bump(n => n + 1);
        harvestListeners.add(onHarvest);
        void harvestIcons();
        return () => {
            harvestListeners.delete(onHarvest);
        };
    }, [id]);
    return harvested.get(id);
}

function PinGlyph({ id, Icon, label, showLabels }: {
    id: string;
    Icon: (typeof MODES)[number]["Icon"];
    label: string;
    showLabels: boolean;
}) {
    const html = useNativeGlyph(id);
    const glyph = html
        ? <span className={cl("glyph")} dangerouslySetInnerHTML={{ __html: html }} />
        : <Icon size={18} />;
    if (!showLabels) return glyph;
    return (
        <>
            {glyph}
            <span className={cl("label")}>{label}</span>
        </>
    );
}

function preventDragOver(e: DragEvent<HTMLElement>) {
    e.preventDefault();
    e.dataTransfer.dropEffect = "move";
}

function PinOrderEditor() {
    const cfg = settings.use(["pinAuto", "pinFast", "pinExpert", "pinHeavy", "pinBuild", "pinOrder"]);
    const ids = parseOrder(cfg.pinOrder);
    const [dragId, setDragId] = React.useState<string | null>(null);

    const onDragStart = (id: ModeId) => (e: DragEvent<HTMLElement>) => {
        e.dataTransfer.setData("text/plain", id);
        e.dataTransfer.effectAllowed = "move";
        setDragId(id);
    };

    const onDrop = (toId: ModeId) => (e: DragEvent<HTMLElement>) => {
        e.preventDefault();
        const fromId = e.dataTransfer.getData("text/plain") as ModeId;
        setOrder(reorder(ids, ids.indexOf(fromId), ids.indexOf(toId)));
        setDragId(null);
    };

    return (
        <Flex flexDirection="column" gap="0.5rem" className={cl("order")}>
            <Flex flexDirection="column" gap="0">
                <SettingsTitle>Pinned modes</SettingsTitle>
                <SettingsDescription>Toggle pins and drag to set chip order. Ctrl+M cycles only the pinned models.</SettingsDescription>
            </Flex>
            <div className={cl("order-list")} role="list">
                {ids.map((id, i) => {
                    const m = MODE_BY_ID[id];
                    return (
                        <div
                            key={m.id}
                            role="listitem"
                            className={classes(cl("order-row"), dragId === m.id && cl("dragging"))}
                            onDragOver={preventDragOver}
                            onDrop={onDrop(m.id)}
                        >
                            <Flex alignItems="center" gap="0.5rem" className={cl("order-main")}>
                                <span
                                    className={cl("grip")}
                                    draggable
                                    onDragStart={onDragStart(m.id)}
                                    onDragEnd={() => setDragId(null)}
                                    aria-label={`Reorder ${m.label}`}
                                >
                                    <GripVerticalIcon size={16} />
                                </span>
                                <m.Icon size={16} className={cl("order-icon")} />
                                <SettingsTitle>{m.label}</SettingsTitle>
                            </Flex>
                            <Flex alignItems="center" gap="0.25rem">
                                <ButtonWithTooltip
                                    variant="tertiary"
                                    size="xs"
                                    shape="square"
                                    tooltipContent="Move up"
                                    aria-label={`Move ${m.label} up`}
                                    disabled={i === 0}
                                    onClick={() => setOrder(reorder(ids, i, i - 1))}
                                >
                                    <ChevronUpIcon size={14} />
                                </ButtonWithTooltip>
                                <ButtonWithTooltip
                                    variant="tertiary"
                                    size="xs"
                                    shape="square"
                                    tooltipContent="Move down"
                                    aria-label={`Move ${m.label} down`}
                                    disabled={i === ids.length - 1}
                                    onClick={() => setOrder(reorder(ids, i, i + 1))}
                                >
                                    <ChevronDownIcon size={14} />
                                </ButtonWithTooltip>
                                <SettingsSwitch checked={!!cfg[m.pin]} onCheckedChange={on => setPinned(m.pin, on)} />
                            </Flex>
                        </div>
                    );
                })}
            </div>
        </Flex>
    );
}

function chipOn(selected: string, id: string): boolean {
    const cur = selected.toLowerCase();
    if (cur === id) return true;
    return id === "build" && cur.includes("build");
}

function isStoreHook(hook: unknown): hook is { getState: () => unknown; subscribe: (fn: () => void) => () => void } {
    return typeof hook === "function"
        && typeof (hook as { getState?: unknown }).getState === "function"
        && typeof (hook as { subscribe?: unknown }).subscribe === "function";
}

function useStoreSlice<T>(hook: unknown, sel: (state: any) => T, fallback: T): T {
    const store = isStoreHook(hook) ? hook : null;
    const subscribe = store?.subscribe ?? (() => () => {});
    const get = () => {
        try {
            if (!store) return fallback;
            return sel(store.getState());
        } catch {
            return fallback;
        }
    };
    return React.useSyncExternalStore(subscribe, get, () => fallback);
}

function storesReady() {
    return isStoreHook(ModesStore.useModesStore);
}

function PinnedModes() {
    const cfg = settings.use([...SETTING_KEYS]);
    const page = useStoreSlice(RoutingStore.useRoutingStore, (s: RoutingStoreState) => s.route?.page, "");
    const selectedModeId = String(useStoreSlice(ModesStore.useModesStore, (s: ModesStoreState) => s.selectedModeId, "") || "");
    const listed = useStoreSlice(ModesStore.useModesStore, (s: ModesStoreState) => s.modes, [] as ModesStoreState["modes"]);
    const catalog = Array.isArray(listed) ? listed : [];
    const hideBuild = privateBuild();
    const knownCatalog = catalog.filter(c => KNOWN_IDS.has(c.id));
    const items = withIncognitoAuto(withoutIncognitoBuild(pinnedIdsFrom(cfg.pinOrder, cfg, catalog), hideBuild), hideBuild).map(id => MODE_BY_ID[id]);
    const { showLabels } = cfg;
    const allCovered = knownCatalog.length > 0 && knownCatalog.every(c => cfg[PIN_BY_ID[c.id]]);
    const showPins = page !== "bot" && items.length > 0;
    const hideNative = showPins && (cfg.hideNativeTrigger || allCovered);

    React.useEffect(() => {
        document.documentElement.classList.toggle("void-cms-hide-native", hideNative);
        return () => document.documentElement.classList.remove("void-cms-hide-native");
    }, [hideNative]);

    if (!showPins) return null;

    const onPin = (id: string) => (e: MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        void selectMode(id);
    };

    return (
        <div className={classes(cl("pins"), hideNative && cl("hide-native"))}>
            {items.map(m => {
                const on = chipOn(selectedModeId, m.id);
                return (
                    <span
                        key={m.id}
                        className={classes(cl("pin-host"), cl("pin"), on && cl("on"), showLabels && cl("labeled"))}
                        data-void-mode-id={m.id}
                    >
                        <ChatBarButton
                            size="lg"
                            shape="circle"
                            icon={<PinGlyph id={m.id} Icon={m.Icon} label={m.label} showLabels={showLabels} />}
                            tooltip={m.label}
                            onClick={onPin(m.id)}
                            aria-label={m.label}
                        />
                    </span>
                );
            })}
        </div>
    );
}

function PinnedHost() {
    const [, bump] = React.useState(0);
    React.useEffect(() => {
        if (storesReady()) return;
        const t = setInterval(() => {
            if (storesReady()) {
                clearInterval(t);
                bump(n => n + 1);
            }
        }, 400);
        const stop = setTimeout(() => clearInterval(t), 8000);
        return () => {
            clearInterval(t);
            clearTimeout(stop);
        };
    }, []);
    return <PinnedModes />;
}

export default definePlugin({
    name: "BetterModeSelect",
    icon: Minimize2Icon,
    description: "Pin 1–N chat modes as always-visible chips. Click a chip to switch without opening the menu. Ctrl+M cycles only those pinned models.",
    authors: [Devs.p],
    tags: ["composer"],
    enabledByDefault: true,
    settings,
    managedStyle: "betterModeSelect",
    startAt: StartAt.TurbopackReady,

    start() {
        try {
            const hook = ModesStore.useModesStore;
            if (typeof hook === "function") {
                const load = hook.getState()?.ensureLoaded;
                if (typeof load === "function") void load();
            }
        } catch (e) {
            logger.debug("modes not ready", e);
        }
        bindModelHotkey();
        watchIncognitoMenu();
        try {
            offIncognitoWatch = GrokSettings.useSettingsStore.subscribe(() => watchIncognitoMenu());
            offRouteWatch = RoutingStore.useRoutingStore.subscribe(() => watchIncognitoMenu());
        } catch (e) {
            logger.debug("incognito watch failed", e);
        }
        attachOpenAbort?.abort();
        attachOpenAbort = new AbortController();
        bindAttachOpen(attachOpenAbort.signal);
    },

    stop() {
        attachOpenAbort?.abort();
        attachOpenAbort = null;
        document.documentElement.classList.remove("void-cms-hide-native");
        unbindModelHotkey();
        offIncognitoWatch?.();
        offIncognitoWatch = null;
        offRouteWatch?.();
        offRouteWatch = null;
        incognitoObs?.disconnect();
        incognitoObs = null;
        document.documentElement.removeAttribute("data-void-cms-incognito");
        for (const el of document.querySelectorAll(`.${cl("incognito-hide")}`)) el.classList.remove(cl("incognito-hide"));
        setPicking(false);
        harvested.clear();
        harvestListeners.clear();
    },

    renderPinned: ErrorBoundary.wrap(PinnedHost),

    HeavyGlyph({ size }: { size?: number | string }) {
        return <ConnectedAppsIcon size={size ?? 18} />;
    },

    patches: [
        {
            find: "data-query-bar-mode-select",
            all: true,
            replacement: [
                {
                    match: /\{compact:\i\|\|\i,(?=selectedModeId:)/,
                    replace: "{compact:!0,",
                    noWarn: true,
                },
                {
                    match: /\{compact:\i\|\|\i,(?=onOpenChange:)/,
                    replace: "{compact:!0,",
                    noWarn: true,
                },
                {
                    match: /ModeSelect,\{compact:\i\|\|\i,/,
                    replace: "ModeSelect,{compact:!0,",
                    noWarn: true,
                },
                {
                    match: /("data-query-bar-mode-select":"",[\s\S]{0,800}?children:)(\i)(\}\):null)/,
                    replace: "$1[$self.renderPinned(),$2]$3",
                },
                {
                    match: /(\i\?\(0,\i\.jsx\)\("div",\{ref:\i,\.\.\.\i,"data-query-bar-mode-select":"",\.\.\.\{0:\{className:"[^"]+"\},1:\{className:"[^"]+"\}\}\[0\|!!\i\],children:)(\i)(\}\):null)/,
                    replace: "$1[$self.renderPinned(),$2]$3",
                    noWarn: true,
                },
            ],
        },
        {
            find: '"showStartingWorkspaceConversationInputGuide"',
            all: true,
            replacement: [
                {
                    // Guide-off wraps AttachDropdown in Popover.Trigger ($7)
                    // plus Root open:false. That closed Root eats plus clicks.
                    // $7 is Trigger (rA.J). Rendering it without Root throws
                    // Base UI #74 / React #130 and blanks the project chat.
                    // $7.props.render is AttachDropdown (r$.f) with Files /
                    // Skills / Connectors. Never fall back to the naked Trigger.
                    match: /(padding:"none",children:\i\}\))([\s\S]{0,220}?)(\i)=\(0,(\i)\.jsxs\)\((\i)\.V,\{open:(\i),children:\[(\i),(\i)\]\}\)/,
                    replace: "$1$2$3=$6?$4.jsxs($5.V,{open:$6,children:[$7,$8]}):$7&&$7.props&&$7.props.render||null",
                },
            ],
        },
        {
            find: '"data-icon-button":""',
            all: true,
            replacement: [
                {
                    match: /\("round"===(\i)\|\|"overlay"===(\i)\)&&(\i)/,
                    replace: '("round"===$1||"circle"===$1||"overlay"===$2)&&$3',
                },
            ],
        },
        {
            find: "dictation_button_click",
            replacement: [
                {
                    // Idle/acquiring dictate control. Recording cancel/finish returns earlier.
                    match: /(\.dictate\.aria,disabled:\i,icon:\i\.\i,label:\i,onClick:\i,shape:"round",size:"lg",tooltip:\i,type:"button"\}\),\i\[\d+\]=\i,\i\[\d+\]=\i\.dictate\.aria,\i\[\d+\]=\i,\i\[\d+\]=\i,\i\[\d+\]=\i,\i\[\d+\]=\i\):\i=\i\[\d+\];)let \i=\i;return \i\?\i:/,
                    replace: "$1return null;let _v=0;return _v?_v:",
                },
            ],
        },
        {
            find: '"data-composer-action":"voice"',
            replacement: [
                {
                    // One trailing slot is Voice XOR Send XOR Voice-call.
                    // Returning null unmounted the slot on empty Heavy, so
                    // Heavy/Build toggled Send. Fall Voice-call through and
                    // coerce Voice to inactive Send so the button stays.
                    match: /case"voice-call":\{let \i;return \i\[\d+\]!==\i\.onPress\?\(\i=\(0,\i\.jsx\)\(\i,\{onPress:\i\.onPress\}\),\i\[\d+\]=\i\.onPress,\i\[\d+\]=\i\):\i=\i\[\d+\],\i\}/,
                    replace: 'case"voice-call":',
                },
                {
                    match: /(case"send":case"voice":\{let \i;return \i\[\d+\]!==)(\i)(\?\(\i=\(0,\i\.jsx\)\(\i,\{action:)\2(\})/,
                    replace: '$1$2$3"send"===$2.kind?$2:{kind:"send",active:!1,enabled:!1}$4',
                },
                {
                    match: /(\i)="voice"===(\i)\.kind\?\2:null,(\i)="send"===\2\.kind\?\2:null;/,
                    replace: '$1="voice"===$2.kind?$2:null,$3="send"===$2.kind?$2:null;if("voice"===$2.kind){$1=null;$3={kind:"send",active:!1,enabled:!1};$2={kind:"send",active:!1,enabled:!1};}',
                },
            ],
        },
        {
            find: "connected_apps:",
            replacement: [
                {
                    match: /connected_apps:(\i)=>\(0,(\i)\.jsx\)\(\i(?:\.\i)?,\{size:\1\/4\}\)/,
                    replace: "connected_apps:$1=>(0,$2.jsx)($self.HeavyGlyph,{size:$1})",
                },
                {
                    match: /connected_apps:(\i)=>\(0,(\i)\.jsx\)\(\i\.ConnectorsIcon,\{size:\1\/4\}\)/,
                    replace: "connected_apps:$1=>(0,$2.jsx)($self.HeavyGlyph,{size:$1})",
                    noWarn: true,
                },
            ],
        },
    ],
});
