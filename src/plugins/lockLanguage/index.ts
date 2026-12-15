/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import { definePluginSettings } from "@api/Settings";
import { LanguagesIcon } from "@components/icons";
import { Devs } from "@utils/constants";
import { clearBootPendingBeforeReload } from "@utils/misc";
import definePlugin, { OptionType, StartAt } from "@utils/types";

export type LockedLang = "zh" | "en";

const STORAGE_KEY = "i18nextLng";
const COOKIE_NAME = "i18nextLng";
const COOKIE_MAX_AGE = 31_536_000;
const RELOAD_GUARD_KEY = "void-lock-lang-reload";
const RELOAD_COOLDOWN_MS = 10_000;

const settings = definePluginSettings({
    language: {
        type: OptionType.SELECT,
        description: "Lock Grok UI language to Chinese or English.",
        options: [
            { label: "中文 (zh)", value: "zh", default: true },
            { label: "English (en)", value: "en" },
        ],
    },
});

export function normalizeLang(raw: string | null | undefined): LockedLang | "" {
    const value = (raw ?? "").trim().toLowerCase();
    if (value === "zh" || value.startsWith("zh-")) return "zh";
    if (value === "en" || value.startsWith("en-")) return "en";
    return "";
}

export function readCookieLang(cookieHeader: string): string {
    for (const part of cookieHeader.split(";")) {
        const trimmed = part.trim();
        if (!trimmed.startsWith(`${COOKIE_NAME}=`)) continue;
        return decodeURIComponent(trimmed.slice(COOKIE_NAME.length + 1));
    }
    return "";
}

export function shouldTriggerReload(
    htmlLang: string | null | undefined,
    target: LockedLang,
    guardRaw: string | null,
    nowMs = Date.now(),
): boolean {
    const current = normalizeLang(htmlLang);
    if (!current || current === target) return false;
    if (guardRaw) {
        const [guardLang, tsStr] = guardRaw.split(":");
        const ts = Number(tsStr);
        if (guardLang === target && Number.isFinite(ts) && nowMs - ts < RELOAD_COOLDOWN_MS) {
            return false;
        }
    }
    return true;
}

let active = false;
let ac: AbortController | null = null;
let langObserver: MutationObserver | null = null;
let origSetItem: typeof Storage.prototype.setItem | null = null;
let origRemoveItem: typeof Storage.prototype.removeItem | null = null;

function targetLang(): LockedLang {
    return settings.store.language === "en" ? "en" : "zh";
}

function writeStorage(lang: LockedLang) {
    try {
        if (origSetItem) origSetItem.call(window.localStorage, STORAGE_KEY, lang);
        else window.localStorage.setItem(STORAGE_KEY, lang);
    } catch { /* storage blocked */ }
}

function writeCookie(lang: LockedLang) {
    try {
        document.cookie = `${COOKIE_NAME}=${encodeURIComponent(lang)}; path=/; max-age=${COOKIE_MAX_AGE}; SameSite=Lax`;
    } catch { /* cookie blocked */ }
}

function enforce(allowReload: boolean, clearGuard = false) {
    const target = targetLang();
    writeStorage(target);
    writeCookie(target);

    if (clearGuard) {
        try {
            window.sessionStorage.removeItem(RELOAD_GUARD_KEY);
        } catch { /* ignore */ }
    }

    if (!allowReload || typeof document === "undefined") return;
    const htmlLang = document.documentElement?.lang;
    let guardRaw: string | null = null;
    try {
        guardRaw = window.sessionStorage.getItem(RELOAD_GUARD_KEY);
    } catch { /* ignore */ }

    if (shouldTriggerReload(htmlLang, target, guardRaw)) {
        try {
            window.sessionStorage.setItem(RELOAD_GUARD_KEY, `${target}:${Date.now()}`);
        } catch { /* ignore */ }
        clearBootPendingBeforeReload();
        window.location.reload();
    }
}

function patchStorage() {
    if (origSetItem || typeof Storage === "undefined") return;
    const { setItem, removeItem } = Storage.prototype;
    origSetItem = setItem;
    origRemoveItem = removeItem;

    Storage.prototype.setItem = function patchedSetItem(key: string, value: string) {
        if (active && this === window.localStorage && key === STORAGE_KEY) {
            return setItem.call(this, key, targetLang());
        }
        return setItem.call(this, key, value);
    };

    Storage.prototype.removeItem = function patchedRemoveItem(key: string) {
        if (active && this === window.localStorage && key === STORAGE_KEY) {
            return setItem.call(this, key, targetLang());
        }
        return removeItem.call(this, key);
    };
}

function unpatchStorage() {
    if (origSetItem && typeof Storage !== "undefined") {
        Storage.prototype.setItem = origSetItem;
    }
    if (origRemoveItem && typeof Storage !== "undefined") {
        Storage.prototype.removeItem = origRemoveItem;
    }
    origSetItem = null;
    origRemoveItem = null;
}

export default definePlugin({
    name: "LockLanguage",
    icon: LanguagesIcon,
    description: "Lock Grok UI language to Chinese or English and prevent automatic locale switching.",
    authors: [Devs.p],
    tags: ["appearance", "utility"],
    enabledByDefault: false,
    startAt: StartAt.Init,
    settings,

    start() {
        if (active) return;
        active = true;
        patchStorage();
        enforce(false);

        ac = new AbortController();
        const { signal } = ac;

        const syncWithReload = () => {
            if (!active) return;
            enforce(true);
        };

        if (document.readyState === "loading") {
            document.addEventListener("DOMContentLoaded", syncWithReload, { once: true, signal });
        } else {
            syncWithReload();
        }

        window.addEventListener("storage", e => {
            if (!active || e.key !== STORAGE_KEY) return;
            enforce(false);
        }, { signal });

        document.addEventListener("visibilitychange", () => {
            if (!active || document.visibilityState !== "visible") return;
            enforce(false);
        }, { signal });

        if (document.documentElement) {
            langObserver = new MutationObserver(() => {
                if (!active) return;
                enforce(true);
            });
            langObserver.observe(document.documentElement, {
                attributes: true,
                attributeFilter: ["lang"],
            });
        }
    },

    onSettingsChange() {
        if (!active) return;
        enforce(true, true);
    },

    stop() {
        active = false;
        ac?.abort();
        ac = null;
        langObserver?.disconnect();
        langObserver = null;
        unpatchStorage();
    },
});
