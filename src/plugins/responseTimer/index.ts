/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./styles.css";

import type { VoidPPEventMap } from "@api/Events";
import { definePluginSettings } from "@api/Settings";
import { ClockIcon } from "@components/icons";
import type { ChatPageStoreState } from "@grok-types/stores/ChatPageStore";
import type { GatewayConversation, GatewayNode, MessageStoreState } from "@grok-types/stores/MessageStore";
import type { GrokResponse, ResponseStoreState } from "@grok-types/stores/ResponseStore";
import type { RoutingStoreState } from "@grok-types/stores/RoutingStore";
import { ChatPageStore, MessageStore, readStoreState, ResponseStore, RoutingStore } from "@turbopack/common/stores";
import { Devs } from "@utils/constants";
import { Logger } from "@utils/Logger";
import { debounce, mutationsAreEditorOnly, subscribeRouteChange } from "@utils/misc";
import definePlugin, { OptionType, StartAt } from "@utils/types";

import {
    DEAD_NODE_ERR,
    findTimerAnchor,
    formatElapsed,
    isErrorResponse,
    isLiveResponse,
    isUserInterrupt,
    LIVE_NODE_STATES,
    LIVE_PHASE_STATES,
    MAX_STORED_DURATIONS,
    NEW_CONV_BUCKET,
    placeTimerBadge,
    TIMER_BADGE_CLASS,
} from "./helpers";

const logger = new Logger("ResponseTimer");

const settings = definePluginSettings({
    keepAfterComplete: {
        type: OptionType.BOOLEAN,
        description: "Keep the final elapsed duration visible once the reply finishes.",
        default: true,
    },
    showTenths: {
        type: OptionType.BOOLEAN,
        description: "Display one decimal place under one minute (e.g. 4.2s instead of 4s).",
        default: true,
    },
}).withPrivateSettings<{ durations: Record<string, number> }>();

interface ActiveTimer {
    convKey: string;
    responseId: string;
    startAt: number;
    badge: HTMLElement;
    intervalId: ReturnType<typeof setInterval> | null;
    anchoredToThinking: boolean;
}

interface PendingCompletion {
    elapsedMs: number;
    responseId: string;
}

let started = false;
let active: ActiveTimer | null = null;
let domObs: MutationObserver | null = null;
let visCtrl: AbortController | null = null;
let rafId = 0;
let durationCache: Map<string, number> | null = null;

/** Live start times preserved per conversation across chat switches. */
const runningByConv = new Map<string, number>();
/** Elapsed durations for background chats that finished while viewing another chat. */
const pendingCompletedByConv = new Map<string, PendingCompletion>();

function isConvId(value: unknown): value is string {
    return typeof value === "string" && value.length >= 8 && /^[a-z0-9_-]+$/i.test(value);
}

function showTenths(): boolean {
    return settings.store.showTenths !== false;
}

function keepAfterComplete(): boolean {
    return settings.store.keepAfterComplete !== false;
}

function durations(): Map<string, number> {
    if (durationCache) return durationCache;
    durationCache = new Map();
    const raw = settings.plain.durations;
    if (raw && typeof raw === "object") {
        for (const [k, v] of Object.entries(raw)) {
            if (typeof v === "number" && Number.isFinite(v) && v >= 0) durationCache.set(k, v);
        }
    }
    return durationCache;
}

function persistNow() {
    if (!durationCache) return;
    const next: Record<string, number> = {};
    for (const [k, v] of durationCache) next[k] = v;
    settings.store.durations = next;
}

const persistDurations = debounce(persistNow, 400);

function saveDuration(keys: string[], elapsedMs: number) {
    const map = durations();
    const ms = Math.max(0, Math.round(elapsedMs));
    let changed = false;
    for (const key of keys) {
        if (!key) continue;
        if (map.get(key) === ms) continue;
        if (map.has(key)) map.delete(key);
        map.set(key, ms);
        changed = true;
    }
    while (map.size > MAX_STORED_DURATIONS) {
        const oldest = map.keys().next().value;
        if (oldest == null) break;
        map.delete(oldest);
        changed = true;
    }
    if (changed) persistDurations();
}

function chatPage(): ChatPageStoreState | undefined {
    try {
        return readStoreState(ChatPageStore.useChatPageStore);
    } catch {
        return;
    }
}

function responseState(): ResponseStoreState | undefined {
    try {
        return readStoreState(ResponseStore.useResponseStore);
    } catch {
        return;
    }
}

function gatewayOf(cid: string): GatewayConversation | undefined {
    try {
        return MessageStore.useMessageStore.getState().conversations?.[cid];
    } catch {
        return;
    }
}

function currentConvIds(): string[] {
    const ids: string[] = [];
    const add = (value: unknown) => {
        if (isConvId(value) && !ids.includes(value)) ids.push(value);
    };
    const page = chatPage();
    if (page) {
        add(page.conversationId);
        add(page.optimisticConversationId);
    }
    try {
        const { route } = RoutingStore.useRoutingStore.getState();
        add(route.conversationId);
        add(route.chat);
    } catch { /* route not ready */ }
    try {
        const url = new URL(location.href);
        add(url.searchParams.get("chat"));
        add(url.searchParams.get("conversationId"));
        add(url.pathname.match(/^\/(?:c|chat)\/([^/?#]+)/i)?.[1]);
    } catch { /* ignore */ }
    return ids;
}

function currentConvKey(): string {
    return currentConvIds()[0] ?? NEW_CONV_BUCKET;
}

function lastAssistant(cid: string, byConversationId?: Record<string, GrokResponse[] | undefined>): GrokResponse | undefined {
    const list = byConversationId?.[cid];
    if (!list?.length) return;
    for (let i = list.length - 1; i >= 0; i--) {
        if (String(list[i].sender ?? "").toLowerCase() !== "human") return list[i];
    }
    return;
}

function lastAssistantNode(gw: GatewayConversation | undefined): GatewayNode | undefined {
    if (!gw) return;
    const leaf = gw.defaultLeafId ? gw.nodes?.[gw.defaultLeafId] : undefined;
    if (leaf?.role === "assistant") return leaf;
    let best: GatewayNode | undefined;
    for (const node of Object.values(gw.nodes ?? {})) {
        if (node.role !== "assistant") continue;
        if (!best || (node.createdAt ?? 0) > (best.createdAt ?? 0)) best = node;
    }
    return best;
}

function isLiveCid(cid: string): boolean {
    const gw = gatewayOf(cid);
    if ((gw?.queue?.length ?? 0) > 0) return true;
    const phase = String((gw?.activeGeneration as { phase?: string } | null | undefined)?.phase ?? "").trim().toLowerCase();
    if (LIVE_PHASE_STATES.has(phase)) return true;
    const node = lastAssistantNode(gw);
    if (node && LIVE_NODE_STATES.has(node.status)) return true;
    if (isLiveResponse(node?.content)) return true;
    const liveResp = responseState();
    if (liveResp && isLiveResponse(lastAssistant(cid, liveResp.byConversationId))) return true;
    return false;
}

function liveCids(): Set<string> {
    const live = new Set<string>();
    try {
        const convs = MessageStore.useMessageStore.getState().conversations ?? {};
        for (const cid of Object.keys(convs)) {
            if (isLiveCid(cid)) live.add(cid);
        }
    } catch { /* store not ready */ }
    try {
        const byConv = responseState()?.byConversationId ?? {};
        for (const cid of Object.keys(byConv)) {
            if (!live.has(cid) && isLiveResponse(lastAssistant(cid, byConv))) live.add(cid);
        }
    } catch { /* store not ready */ }
    const page = chatPage();
    if (page?.streamedMessageId) {
        const cid = page.conversationId || page.optimisticConversationId || NEW_CONV_BUCKET;
        live.add(cid);
    }
    return live;
}

function latestAssistantResponseId(cid: string): string {
    const gw = gatewayOf(cid);
    const gen = gw?.activeGeneration as { assistantId?: string; responseId?: string | null } | null | undefined;
    if (gen?.responseId) return gen.responseId;
    if (gen?.assistantId) {
        const node = gw?.nodes?.[gen.assistantId];
        return node?.content?.responseId || gen.assistantId;
    }
    const node = lastAssistantNode(gw);
    if (node) return node.content?.responseId || node.id || "";
    const resp = lastAssistant(cid, responseState()?.byConversationId);
    if (resp?.responseId) return resp.responseId;
    return "";
}

function cidOfResponse(responseId: string): string {
    if (!responseId) return "";
    try {
        const convs = MessageStore.useMessageStore.getState().conversations ?? {};
        for (const [cid, gw] of Object.entries(convs)) {
            const gen = gw.activeGeneration as { assistantId?: string; responseId?: string | null } | null | undefined;
            if (gen?.responseId === responseId || gen?.assistantId === responseId) return cid;
            if (gw.nodes?.[responseId]) return cid;
            for (const node of Object.values(gw.nodes ?? {})) {
                if (node.content?.responseId === responseId) return cid;
            }
        }
    } catch { /* store */ }
    try {
        const r = responseState()?.byId?.[responseId];
        if (r?.conversationId) return r.conversationId;
        for (const [cid, list] of Object.entries(responseState()?.byConversationId ?? {})) {
            if (list?.some(item => item.responseId === responseId)) return cid;
        }
    } catch { /* store */ }
    return "";
}

function isBadFinish(cid: string, rid: string): boolean {
    try {
        const resp = responseState();
        const response = rid ? resp?.byId?.[rid] : lastAssistant(cid, resp?.byConversationId);
        if (isUserInterrupt(response) || isErrorResponse(response)) return true;
    } catch { /* store */ }
    const node = lastAssistantNode(gatewayOf(cid));
    if (node && (DEAD_NODE_ERR.has(node.status) || isUserInterrupt(node.content) || isErrorResponse(node.content))) return true;
    return false;
}

function latestAssistantDomElement(preferredId?: string): HTMLElement | null {
    if (preferredId) {
        const exact = document.getElementById(`response-${preferredId}`);
        if (exact && !exact.hasAttribute("data-user-message-row")) return exact;
    }
    const rows = document.querySelectorAll<HTMLElement>("[id^='response-']:not([data-user-message-row])");
    if (rows.length === 0) return null;
    const last = rows[rows.length - 1];
    // Reject stale assistant rows if a user message row appears after it in DOM order.
    const userRows = document.querySelectorAll<HTMLElement>("[data-user-message-row]");
    if (userRows.length > 0) {
        const lastUser = userRows[userRows.length - 1];
        if (last.compareDocumentPosition(lastUser) & Node.DOCUMENT_POSITION_FOLLOWING) {
            return null;
        }
    }
    return last;
}

function responseIdFromElement(el: HTMLElement | null): string {
    if (!el?.id) return "";
    return el.id.startsWith("response-") ? el.id.slice("response-".length) : "";
}

function pruneOlderBadges(keepBadge?: HTMLElement | null) {
    document.querySelectorAll<HTMLElement>(`.${TIMER_BADGE_CLASS}`).forEach(el => {
        if (el !== keepBadge) el.remove();
    });
}

function createBadgeEl(state: "running" | "done", elapsedMs: number): HTMLElement {
    const badge = document.createElement("span");
    badge.className = TIMER_BADGE_CLASS;
    badge.dataset.state = state;
    if (state === "done") badge.dataset.elapsedMs = String(Math.max(0, Math.round(elapsedMs)));
    badge.setAttribute("aria-live", "off");
    badge.textContent = formatElapsed(elapsedMs, showTenths());
    return badge;
}

function clearTimerInterval(timer: ActiveTimer | null = active) {
    if (timer?.intervalId != null) {
        clearInterval(timer.intervalId);
        timer.intervalId = null;
    }
}

function detachActiveView() {
    if (!active) return;
    clearTimerInterval(active);
    active.badge.remove();
    active = null;
}

function attachActiveBadge(timer: ActiveTimer): boolean {
    const root = latestAssistantDomElement(timer.responseId);
    if (!root) return false;
    const domRid = responseIdFromElement(root);
    if (domRid && !timer.responseId) timer.responseId = domRid;
    const anchor = findTimerAnchor(root);
    if (!anchor) return false;
    if (placeTimerBadge(anchor, timer.badge)) {
        timer.anchoredToThinking = anchor.isThinking;
        pruneOlderBadges(timer.badge);
        return true;
    }
    return false;
}

function tick() {
    if (!active) return;
    const curIds = currentConvIds();
    const curKey = curIds[0] ?? NEW_CONV_BUCKET;
    const belongsHere = active.convKey === curKey
        || (active.convKey !== NEW_CONV_BUCKET && curIds.includes(active.convKey));
    if (!belongsHere) {
        detachActiveView();
        return;
    }
    if (!active.badge.isConnected || !active.anchoredToThinking) {
        attachActiveBadge(active);
    }
    const text = formatElapsed(Date.now() - active.startAt, showTenths());
    if (active.badge.textContent !== text) {
        active.badge.textContent = text;
    }
}

function startInterval() {
    if (!active || active.intervalId != null || document.hidden) return;
    const stepMs = showTenths() ? 100 : 1000;
    active.intervalId = setInterval(tick, stepMs);
}

function startActiveView(convKey: string, responseId: string, startAt: number) {
    if (active && active.convKey === convKey) {
        if (responseId && !active.responseId) active.responseId = responseId;
        tick();
        startInterval();
        return;
    }
    if (active) detachActiveView();
    pruneOlderBadges();
    const badge = createBadgeEl("running", Math.max(0, Date.now() - startAt));
    active = {
        convKey,
        responseId,
        startAt,
        badge,
        intervalId: null,
        anchoredToThinking: false,
    };
    attachActiveBadge(active);
    startInterval();
}

function finishConv(cid: string, responseId?: string) {
    const startAt = runningByConv.get(cid);
    if (startAt == null) return;
    runningByConv.delete(cid);

    const rid = responseId || latestAssistantResponseId(cid);
    const elapsedMs = Math.max(0, Date.now() - startAt);
    const bad = isBadFinish(cid, rid);

    const isViewing = active?.convKey === cid || currentConvIds().includes(cid) || (cid === NEW_CONV_BUCKET && currentConvKey() === NEW_CONV_BUCKET);

    if (bad) {
        if (active?.convKey === cid) detachActiveView();
        return;
    }

    const keys: string[] = [];
    if (rid) keys.push(`r:${rid}`);
    if (cid && cid !== NEW_CONV_BUCKET) keys.push(`c:${cid}`);
    if (keys.length) saveDuration(keys, elapsedMs);

    if (!isViewing) {
        if (cid && cid !== NEW_CONV_BUCKET) {
            pendingCompletedByConv.set(cid, { elapsedMs, responseId: rid });
        }
        return;
    }

    if (active && active.convKey === cid) {
        const timer = active;
        clearTimerInterval(timer);
        active = null;
        if (!keepAfterComplete()) {
            timer.badge.remove();
            return;
        }
        timer.badge.dataset.state = "done";
        timer.badge.dataset.elapsedMs = String(Math.round(elapsedMs));
        timer.badge.textContent = formatElapsed(elapsedMs, showTenths());
        if (!timer.badge.isConnected || !timer.anchoredToThinking) {
            const root = latestAssistantDomElement(rid || timer.responseId);
            const anchor = findTimerAnchor(root);
            if (anchor) placeTimerBadge(anchor, timer.badge);
        }
        pruneOlderBadges(timer.badge);
        return;
    }

    if (keepAfterComplete()) restoreCompletedBadge();
}

function restoreCompletedBadge() {
    if (!started || !keepAfterComplete()) return;
    const curIds = currentConvIds();
    const cid = curIds[0] ?? "";
    const cKey = cid || NEW_CONV_BUCKET;

    if (active && (active.convKey === cKey || curIds.includes(active.convKey))) {
        pruneOlderBadges(active.badge);
        return;
    }
    if (runningByConv.has(cKey) && isLiveCid(cKey)) {
        pruneOlderBadges();
        return;
    }

    const root = latestAssistantDomElement();
    if (!root) {
        pruneOlderBadges();
        return;
    }
    const rid = responseIdFromElement(root);

    // Apply background completion recorded while viewing another chat.
    if (cid && pendingCompletedByConv.has(cid) && !isLiveCid(cid)) {
        const pending = pendingCompletedByConv.get(cid)!;
        pendingCompletedByConv.delete(cid);
        const keys = [`c:${cid}`];
        if (rid) keys.push(`r:${rid}`);
        if (pending.responseId && pending.responseId !== rid) keys.push(`r:${pending.responseId}`);
        saveDuration(keys, pending.elapsedMs);
    }

    const existing = root.querySelector<HTMLElement>(`.${TIMER_BADGE_CLASS}[data-state="done"]`);
    if (existing) {
        pruneOlderBadges(existing);
        const saved = Number(existing.dataset.elapsedMs);
        if (Number.isFinite(saved)) {
            const text = formatElapsed(saved, showTenths());
            if (existing.textContent !== text) existing.textContent = text;
        }
        return;
    }

    const map = durations();
    const elapsedMs = (rid ? map.get(`r:${rid}`) : undefined)
        ?? (cid ? map.get(`c:${cid}`) : undefined);
    if (elapsedMs == null) {
        pruneOlderBadges();
        return;
    }

    const anchor = findTimerAnchor(root);
    if (!anchor) return;
    const badge = createBadgeEl("done", elapsedMs);
    placeTimerBadge(anchor, badge);
    pruneOlderBadges(badge);
}

function promoteNewConvIfNeeded() {
    const curIds = currentConvIds();
    const realCid = curIds[0];
    if (!realCid || !runningByConv.has(NEW_CONV_BUCKET)) return;
    const newStart = runningByConv.get(NEW_CONV_BUCKET)!;
    runningByConv.delete(NEW_CONV_BUCKET);
    if (!runningByConv.has(realCid)) runningByConv.set(realCid, newStart);
    if (active && active.convKey === NEW_CONV_BUCKET) {
        active.convKey = realCid;
    }
}

function syncLive() {
    if (!started) return;
    promoteNewConvIfNeeded();
    const nowLive = liveCids();
    const curIds = currentConvIds();
    const curKey = curIds[0] ?? NEW_CONV_BUCKET;

    for (const cid of nowLive) {
        if (!runningByConv.has(cid)) {
            runningByConv.set(cid, Date.now());
            pendingCompletedByConv.delete(cid);
        }
    }

    for (const cid of Array.from(runningByConv.keys())) {
        if (!nowLive.has(cid)) {
            finishConv(cid);
        }
    }

    // Attach or detach active timer for the currently viewed conversation.
    const activeCid = curIds.find(id => runningByConv.has(id))
        ?? (runningByConv.has(curKey) ? curKey : "");
    if (activeCid) {
        const startAt = runningByConv.get(activeCid)!;
        const rid = latestAssistantResponseId(activeCid);
        startActiveView(activeCid, rid, startAt);
    } else {
        if (active) detachActiveView();
        restoreCompletedBadge();
    }
}

function onStreamEnd({ responseId }: VoidPPEventMap["streamEnd"]) {
    if (!started) return;
    const cid = cidOfResponse(responseId) || currentConvKey();
    if (!cid) return;
    if (runningByConv.has(cid) && !isLiveCid(cid)) {
        finishConv(cid, responseId);
    } else {
        scheduleDomSync();
    }
}

function scheduleDomSync() {
    if (!started || rafId) return;
    rafId = requestAnimationFrame(() => {
        rafId = 0;
        if (!started) return;
        if (active) {
            if (!active.badge.isConnected || !active.anchoredToThinking) {
                attachActiveBadge(active);
            }
        } else {
            restoreCompletedBadge();
        }
    });
}

function onRouteOrPageChange() {
    if (!started) return;
    syncLive();
    scheduleDomSync();
}

function messageKey(s: MessageStoreState): string {
    const bits: string[] = [];
    for (const [id, gw] of Object.entries(s.conversations ?? {})) {
        const gen = gw.activeGeneration as { phase?: string; assistantId?: string; responseId?: string | null } | null;
        const node = lastAssistantNode(gw);
        bits.push(`${id}:${gw.queue?.length ?? 0}:${gen?.phase ?? ""}:${gen?.assistantId ?? gen?.responseId ?? ""}:${node?.status ?? ""}:${node?.id ?? ""}`);
    }
    return bits.join(",");
}

function responseKey(s: ResponseStoreState): string {
    const bits: string[] = [];
    for (const id of Object.keys(s.byConversationId ?? {})) {
        const last = lastAssistant(id, s.byConversationId);
        if (!last) continue;
        bits.push(`${id}:${last.responseId}:${last.state ?? ""}:${last.partial ? 1 : 0}`);
    }
    return bits.join(",");
}

function pageKey(s: ChatPageStoreState): string {
    return `${s.conversationId ?? ""}|${s.optimisticConversationId ?? ""}|${s.streamedMessageId ?? ""}|${s.lastMessageId ?? ""}`;
}

function routeKey(s: RoutingStoreState): string {
    const { route } = s;
    return `${route.page ?? ""}|${route.conversationId ?? ""}|${route.chat ?? ""}`;
}

export default definePlugin({
    name: "ResponseTimer",
    icon: ClockIcon,
    description: "Show a live elapsed timer next to Grok's thinking or response header while generating a reply.",
    authors: [Devs.p],
    tags: ["messages"],
    enabledByDefault: true,
    settings,
    startAt: StartAt.TurbopackReady,
    managedStyle: "responseTimer",
    cleanupSelectors: [`.${TIMER_BADGE_CLASS}`],

    start() {
        started = true;
        runningByConv.clear();
        pendingCompletedByConv.clear();
        durations();

        visCtrl = new AbortController();
        document.addEventListener("visibilitychange", () => {
            if (!active) return;
            if (document.hidden) {
                clearTimerInterval(active);
            } else {
                tick();
                startInterval();
            }
        }, { signal: visCtrl.signal });
        const offRoute = subscribeRouteChange(onRouteOrPageChange);
        visCtrl.signal.addEventListener("abort", offRoute, { once: true });

        domObs = new MutationObserver(muts => {
            if (mutationsAreEditorOnly(muts)) return;
            scheduleDomSync();
        });
        if (document.body) {
            domObs.observe(document.body, { childList: true, subtree: true });
        }

        try {
            syncLive();
        } catch (e) {
            logger.debug("initial syncLive failed", e);
        }
    },

    stop() {
        started = false;
        if (rafId) cancelAnimationFrame(rafId);
        rafId = 0;
        domObs?.disconnect();
        domObs = null;
        visCtrl?.abort();
        visCtrl = null;
        detachActiveView();
        runningByConv.clear();
        pendingCompletedByConv.clear();
        persistNow();
        pruneOlderBadges();
    },

    onSettingsChange() {
        if (!started) return;
        if (active) {
            clearTimerInterval(active);
            tick();
            startInterval();
        }
        const keep = keepAfterComplete();
        const tenths = showTenths();
        document.querySelectorAll<HTMLElement>(`.${TIMER_BADGE_CLASS}[data-state="done"]`).forEach(el => {
            if (!keep) {
                el.remove();
                return;
            }
            const saved = Number(el.dataset.elapsedMs);
            if (Number.isFinite(saved)) {
                el.textContent = formatElapsed(saved, tenths);
            }
        });
        if (keep) restoreCompletedBadge();
    },

    events: {
        streamEnd: onStreamEnd,
    },

    zustand: {
        MessageStore: {
            selector: messageKey,
            handler: syncLive,
        },
        ResponseStore: {
            selector: responseKey,
            handler: syncLive,
        },
        ChatPageStore: {
            selector: pageKey,
            handler: onRouteOrPageChange,
        },
        RoutingStore: {
            selector: routeKey,
            handler: onRouteOrPageChange,
        },
    },
});
