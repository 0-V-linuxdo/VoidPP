/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./styles.css";

import { definePluginSettings, PlainSettings, SettingsStore } from "@api/Settings";
import { MessageSquareQuoteIcon } from "@components/icons";
import { Devs } from "@utils/constants";
import { Logger } from "@utils/Logger";
import { subscribeRouteChange } from "@utils/misc";
import definePlugin, { OptionType, StartAt } from "@utils/types";

import { startIcons, stopIcons } from "./icon";
import { startJump, stopJump } from "./jump";
import { chatSel, hydrateSel, onChat, onNav, routeSel, startNativeQuote, startSticky, stopNativeQuote, stopSticky } from "./sticky";

const logger = new Logger("BetterQuotes");

const settings = definePluginSettings({
    jumpToPassage: {
        type: OptionType.BOOLEAN,
        description: "Click a quote chip to jump to the passage, or the badge on that passage to jump back to the quotes.",
        default: true,
    },
    persistAcrossChats: {
        type: OptionType.BOOLEAN,
        description: "Keep the composer quote card when switching chats and coming back.",
        default: true,
    },
});

function dropName(list: unknown): string[] | undefined {
    if (!Array.isArray(list)) return undefined;
    const next = list.filter((n): n is string => typeof n === "string" && n !== "QuoteJump" && n !== "QuoteSticky");
    return next.length === list.length ? undefined : next;
}

function migrateLegacy() {
    const plugins = PlainSettings.plugins;
    const jump = plugins.QuoteJump;
    const sticky = plugins.QuoteSticky;
    if (!jump && !sticky) return;

    const target = plugins.BetterQuotes ??= {};
    if (jump?.enabled === false && !("jumpToPassage" in target)) target.jumpToPassage = false;
    if (sticky?.enabled === false && !("persistAcrossChats" in target)) target.persistAcrossChats = false;
    if (jump?.enabled === false && sticky?.enabled === false && typeof target.enabled !== "boolean") target.enabled = false;

    delete plugins.QuoteJump;
    delete plugins.QuoteSticky;

    const meta = plugins.Settings;
    if (meta) {
        const pinned = dropName(meta.pinnedPlugins);
        const starred = dropName(meta.starredPlugins);
        if (pinned) meta.pinnedPlugins = pinned;
        if (starred) meta.starredPlugins = starred;
        const known = meta.knownPlugins;
        if (known && typeof known === "object") {
            delete (known as Record<string, unknown>).QuoteJump;
            delete (known as Record<string, unknown>).QuoteSticky;
        }
    }

    SettingsStore.markAsChanged();
    logger.info("Migrated QuoteJump / QuoteSticky into BetterQuotes");
}

const pluginName = Object.getOwnPropertyDescriptor(settings, "pluginName");
if (pluginName?.set && pluginName.get) {
    Object.defineProperty(settings, "pluginName", {
        configurable: true,
        enumerable: true,
        get: pluginName.get,
        set(name: string) {
            if (name === "BetterQuotes") migrateLegacy();
            pluginName.set!.call(settings, name);
        },
    });
}

let offRoute: (() => void) | null = null;

function apply() {
    if (settings.store.jumpToPassage) startJump();
    else stopJump();
    if (settings.store.persistAcrossChats) startSticky();
    else stopSticky();
}

export default definePlugin({
    name: "BetterQuotes",
    icon: MessageSquareQuoteIcon,
    description: "Jump between a quote and its source, and keep the composer quote card when switching chats.",
    authors: [Devs.p],
    tags: ["messages", "composer"],
    enabledByDefault: true,
    startAt: StartAt.TurbopackReady,
    settings,
    managedStyle: "betterQuotes",
    cleanupSelectors: [".void-qs-chip", ".void-qj-back", ".void-qj-menu", "[data-void-bq-icon]"],

    start() {
        startIcons();
        startNativeQuote();
        apply();
        offRoute?.();
        offRoute = subscribeRouteChange(onNav);
    },
    onSettingsChange: apply,
    stop() {
        offRoute?.();
        offRoute = null;
        stopJump();
        stopSticky();
        stopNativeQuote();
        stopIcons();
    },

    zustand: {
        ChatPageStore: {
            selector: chatSel,
            handler: onChat,
        },
        RoutingStore: {
            selector: routeSel,
            handler: onNav,
        },
        ResponseStore: {
            selector: hydrateSel,
            handler: onNav,
        },
    },
});
