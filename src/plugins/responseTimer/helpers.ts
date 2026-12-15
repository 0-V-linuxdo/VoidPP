/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import type { GrokResponse } from "@grok-types/stores/ResponseStore";

export const TIMER_BADGE_CLASS = "void-response-timer";
export const MAX_STORED_DURATIONS = 5000;
export const NEW_CONV_BUCKET = "__new__";

export const LIVE_RESP_STATES = new Set(["streaming", "optimistic", "reconnecting"]);
export const LIVE_PHASE_STATES = new Set(["sending", "streaming"]);
export const LIVE_NODE_STATES = new Set(["skeleton", "send-queued", "send-sent", "ack-pending", "streaming"]);
export const DEAD_NODE_ERR = new Set(["error", "stream-error", "send-error"]);

const USER_INTERRUPT_RE = /interrupted by the user|user[- ]interrupt|aborted by the user|cancelled by the user|canceled by the user|请求被用户中断|被用户打断/i;

export const THINKING_LABEL_RE = /^(?:thinking|thought(?:\s+for)?|worked(?:\s+for)?|searching|analyzing|reasoning|show thinking|hide thinking|finished thinking|思考|正在思考|思考过程|思考中|思考了|思考用时|工作了|推理)/i;

const ACTION_BUTTON_IGNORE = "[data-user-message-row], pre, code, .void-response-timer, .void-timestamp";

export interface TimerAnchor {
    el: HTMLElement;
    mode: "after" | "inside" | "prepend";
    isThinking: boolean;
}

/** Format an elapsed duration in milliseconds as a compact human-readable string (matching GG++). */
export function formatElapsed(ms: number, showTenths = true): string {
    const clamped = Number.isFinite(ms) && ms > 0 ? ms : 0;

    if (showTenths && clamped < 60_000) {
        const tenths = Math.round(clamped / 100);
        if (tenths < 600) {
            return `${(tenths / 10).toFixed(1)}s`;
        }
        const mins = Math.floor(tenths / 600);
        const secs = Math.floor((tenths % 600) / 10);
        return `${mins}m ${secs}s`;
    }

    const totalSec = Math.floor(clamped / 1000);
    if (totalSec < 60) return `${totalSec}s`;

    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    return hrs > 0 ? `${hrs}h ${mins}m ${secs}s` : `${mins}m ${secs}s`;
}

function errorBlob(value: unknown): string {
    if (value == null) return "";
    if (typeof value === "string") return value;
    if (typeof value !== "object") return String(value);
    const rec = value as Record<string, unknown>;
    return [rec.message, rec.code, rec.type, rec.name].filter(Boolean).map(String).join(" ");
}

export function isUserInterrupt(r: GrokResponse | undefined): boolean {
    if (!r) return false;
    const state = (r.state ?? "").trim().toLowerCase();
    if (state === "interrupted" || state === "stopped") return true;
    return USER_INTERRUPT_RE.test(errorBlob(r.error)) || USER_INTERRUPT_RE.test(String(r.message ?? ""));
}

export function isLiveResponse(r: GrokResponse | undefined): boolean {
    if (!r || isUserInterrupt(r)) return false;
    if (r.partial) return true;
    const state = (r.state ?? "").trim().toLowerCase();
    return !!state && LIVE_RESP_STATES.has(state);
}

export function isErrorResponse(r: GrokResponse | undefined): boolean {
    return !!r && !isUserInterrupt(r) && (r.state === "error" || r.error != null);
}

function normalizedText(el: Element): string {
    return (el.textContent ?? "").replaceAll(/\s+/g, " ").trim();
}

function isColumnParent(el: HTMLElement): boolean {
    const parent = el.parentElement;
    if (!parent || typeof getComputedStyle !== "function") return false;
    try {
        const cs = getComputedStyle(parent);
        return cs.display.includes("flex") && cs.flexDirection.startsWith("column");
    } catch {
        return false;
    }
}

/**
 * Find the best anchor inside a Grok assistant response element (`#response-<id>`):
 * 1. Grok's thinking / working disclosure button ("Thinking...", "Thought for 12s", "Worked for ...")
 * 2. Non-button thinking status label before the disclosure button mounts
 * 3. Top of the assistant response element (right after `.void-timestamp` if mounted)
 */
export function findTimerAnchor(root: HTMLElement | null | undefined): TimerAnchor | null {
    if (!root || typeof root.querySelectorAll !== "function") return null;

    for (const el of root.querySelectorAll<HTMLElement>("button, [role='button']")) {
        if (el.closest?.(ACTION_BUTTON_IGNORE)) continue;
        const text = normalizedText(el);
        if (text && text.length <= 80 && THINKING_LABEL_RE.test(text)) {
            return {
                el,
                mode: isColumnParent(el) ? "inside" : "after",
                isThinking: true,
            };
        }
    }

    for (const el of root.querySelectorAll<HTMLElement>("span, div, p")) {
        if ((el.childElementCount ?? 0) > 2) continue;
        if (el.closest?.(ACTION_BUTTON_IGNORE)) continue;
        const text = normalizedText(el);
        if (text && text.length <= 80 && THINKING_LABEL_RE.test(text)) {
            return {
                el,
                mode: isColumnParent(el) ? "inside" : "after",
                isThinking: true,
            };
        }
    }

    return { el: root, mode: "prepend", isThinking: false };
}

export function placeTimerBadge(anchor: TimerAnchor, badge: HTMLElement): boolean {
    const { el, mode } = anchor;
    if (mode === "after") {
        badge.dataset.placement = "thinking";
        if (el.nextSibling === badge) return true;
        if (typeof el.after === "function") {
            el.after(badge);
            return true;
        }
        if (el.parentNode) {
            el.parentNode.insertBefore(badge, el.nextSibling);
            return true;
        }
        return false;
    }

    if (mode === "inside") {
        badge.dataset.placement = "thinking";
        if (badge.parentNode === el && el.lastChild === badge) return true;
        el.appendChild(badge);
        return true;
    }

    // Fallback: top of `#response-<id>`, placed right after `.void-timestamp` when present.
    badge.dataset.placement = "top";
    const ts = el.querySelector?.<HTMLElement>(":scope > .void-timestamp") ?? null;
    if (ts) {
        if (ts.nextSibling === badge) return true;
        if (typeof ts.after === "function") {
            ts.after(badge);
            return true;
        }
        if (ts.nextSibling) {
            ts.nextSibling.before(badge);
            return true;
        }
        el.appendChild(badge);
        return true;
    }
    if (el.firstChild === badge) return true;
    el.prepend(badge);
    return true;
}
