/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./compactLibrary.css";
import "./compactNewChat.css";
import "./headerHover.css";
import "./styles.css";

import { definePluginSettings, migrateSettingsToPlugin } from "@api/Settings";
import { SelectionActionBar, SelectionCheckbox } from "@components";
import { ErrorBoundary } from "@components/ErrorBoundary";
import { Flex } from "@components/Flex";
import { PanelLeftIcon, PlusIcon } from "@components/icons";
import { Text } from "@components/Text";
import { SidebarComponents } from "@turbopack/common/components";
import { getPlanName } from "@turbopack/common/plan";
import { createElement, Fragment, React, useEffect, useRef, useState } from "@turbopack/common/react";
import { ChatPageStore, ConversationStore, RoutingStore, SessionStore } from "@turbopack/common/stores";
import { subscriptionIsCommerce, useSubscriptionSnapshot } from "@turbopack/common/subscriptions";
import { onModuleLoad } from "@turbopack/patchTurbopack";
import { findByProps } from "@turbopack/turbopack";
import { Devs } from "@utils/constants";
import { classNameFactory, disableStyle, enableStyle } from "@utils/css";
import { Logger } from "@utils/Logger";
import { createSelectionStore, isComposerInteractionBusy, shouldIgnoreComposerMutations } from "@utils/misc";
import definePlugin, { OptionType } from "@utils/types";
import type { ComponentType, MouseEvent as ReactMouseEvent, ReactNode } from "react";

const logger = new Logger("BetterSidebar");
const cl = classNameFactory("void-sidebar-");

const settings = definePluginSettings({
    clickToToggle: {
        type: OptionType.BOOLEAN,
        description: "Click anywhere on the sidebar to toggle it.",
        default: false,
    },
    defaultCollapsed: {
        type: OptionType.BOOLEAN,
        description: "Start with the sidebar collapsed on page load.",
        default: false,
    },
    botsDefaultCollapsed: {
        type: OptionType.BOOLEAN,
        description: "Start with the Bots section collapsed on page load.",
        default: true,
    },
    chatsDefaultExpanded: {
        type: OptionType.BOOLEAN,
        description: "Start with the Chats section expanded on page load.",
        default: false,
    },
    projectsDefaultCollapsed: {
        type: OptionType.BOOLEAN,
        description: "Start with the Projects section collapsed on page load.",
        default: false,
    },
    batchSelect: {
        type: OptionType.BOOLEAN,
        description: "Show checkboxes on conversations for bulk selection and deletion.",
        default: true,
    },
    titleRowHover: {
        type: OptionType.BOOLEAN,
        description: "Show Bots, Chats, and Projects header actions only when hovering that section, like the expand chevron.",
        default: true,
    },
    chatsPlus: {
        type: OptionType.BOOLEAN,
        description: "Show a plus on the Chats header that starts a new chat.",
        default: true,
    },
    compactNewChat: {
        type: OptionType.BOOLEAN,
        description: "Shrink the New chat pill to an icon in the top-right of the sidebar header.",
        default: true,
    },
    compactLibrary: {
        type: OptionType.BOOLEAN,
        description: "Put Library in the Search slot and move Search next to New chat.",
        default: true,
    },
});

migrateSettingsToPlugin("BetterSidebar", "SidebarHeaderHover", "titleRowHover", "chatsPlus");
migrateSettingsToPlugin("BetterSidebar", "BotsPlusHover", "titleRowHover", "chatsPlus");

const BTN_CLASS = "void-chats-plus flex size-5 shrink-0 items-center justify-center rounded-md text-tertiary hover:bg-button-ghost-hover hover:text-fg-primary focus:outline-none focus-visible:bg-button-ghost-hover";

const BOTS_PLUS_SEL = "[data-sidebar=sidebar] :is([data-void-bots-plus], .void-bots-plus)";
const CHATS_PLUS_SEL = "[data-sidebar=sidebar] :is([data-void-chats-plus], .void-chats-plus)";
const CHATS_COLLAPSED_KEY = "sidebar-history-collapsed";
const PROJECTS_COLLAPSED_KEY = "sidebar-projects-collapsed";
const PROJECTS_ACTION_SEL = ":is([data-sidebar=sidebar], #app-sidebar) :is(button[aria-label='New project'], button[aria-label='新项目'], button[aria-label='Projects options'], button[aria-label='项目选项'], button[aria-label='Add project'], button[aria-label='添加项目'], button[aria-label='All projects'], button[aria-label='全部项目'])";

let botsCollapsed: boolean | null = null;
let botsCollapseObserver: MutationObserver | null = null;
let botsCollapseTimer: ReturnType<typeof setInterval> | null = null;
let chatsExpandObserver: MutationObserver | null = null;
let chatsExpandTimer: ReturnType<typeof setTimeout> | null = null;
let projectsCollapseObserver: MutationObserver | null = null;
let projectsCollapseTimer: ReturnType<typeof setTimeout> | null = null;

function releaseRosterGate() {
    // Grok hides Projects until the bot roster settles, the Bots header until
    // shouldPaintBotsSidebar, and the whole Bots group until
    // useBotsSectionEnabled (feature flag ready AND a session user). A hard
    // refresh mounts Chats first and leaves the other two null. Lift the
    // gates on the live exports, then poke the store so the sidebar
    // re-renders before the flag and the roster return.
    try {
        const gates = findByProps("useBotsSectionSettled", "useBotsSectionEnabled");
        for (const name of ["useBotsSectionSettled", "useBotsSectionEnabled"] as const) {
            const fn = gates?.[name];
            if (typeof fn !== "function" || (fn as { voidRoster?: boolean }).voidRoster) continue;
            const wrapped = function () { return true; };
            (wrapped as { voidRoster?: boolean }).voidRoster = true;
            gates[name] = wrapped;
        }

        const paintMod = findByProps("shouldPaintBotsSidebar");
        const paint = paintMod?.shouldPaintBotsSidebar;
        if (typeof paint === "function" && !(paint as { voidRoster?: boolean }).voidRoster) {
            const wrapped = function () { return true; };
            (wrapped as { voidRoster?: boolean }).voidRoster = true;
            paintMod.shouldPaintBotsSidebar = wrapped;
        }

        const bots = findByProps("useBotsStore")?.useBotsStore;
        const state = bots?.getState?.();
        if (bots && state && !state.rosterLoaded && !(state.agents?.length > 0)) {
            bots.setState({ rosterLoaded: true });
            bots.setState({ rosterLoaded: false });
        }
    } catch (e) {
        logger.warn("Roster gate", e);
    }
}

function applyHeaderHover() {
    const root = document.documentElement;
    const compactNew = !!settings.store.compactNewChat;
    const compactLib = !!settings.store.compactLibrary;
    root.classList.toggle("void-sb-cnc", compactNew);
    root.classList.toggle("void-sb-clib", compactLib);
    if (settings.store.titleRowHover) enableStyle("headerHover");
    else disableStyle("headerHover");
    if (compactNew) enableStyle("compactNewChat");
    else disableStyle("compactNewChat");
    if (compactLib) enableStyle("compactLibrary");
    else disableStyle("compactLibrary");
}

let botsUserOverride = false;
let botsClickAttempts = 0;
let lastBotsClick = 0;
let botsCollapseDeadline: ReturnType<typeof setTimeout> | null = null;
let botsCollapseRaf = 0;

function scheduleBotsCollapse() {
    if (botsCollapseRaf) return;
    botsCollapseRaf = requestAnimationFrame(() => {
        botsCollapseRaf = 0;
        collapseBotsSection();
    });
}

function wantBotsCollapsed(): boolean {
    try {
        return settings.store.botsDefaultCollapsed !== false;
    } catch {
        return true;
    }
}

function botsHeader(): HTMLElement | null {
    const sidebar = document.querySelector("[data-sidebar=sidebar]");
    if (!sidebar) return null;
    return [...sidebar.querySelectorAll<HTMLElement>("button[aria-expanded]")].find(btn =>
        (btn.innerText || "").replaceAll(/\s+/g, " ").trim() === "Bots",
    ) ?? null;
}

function onBotsPointerDown(event: PointerEvent) {
    if (!event.isTrusted) return;
    const header = botsHeader();
    const { target } = event;
    if (!header || !(target instanceof Node) || !header.contains(target)) return;
    botsUserOverride = true;
    stopBotsCollapse();
}

function collapseBotsSection() {
    if (botsUserOverride || !wantBotsCollapsed()) return true;
    if (isComposerInteractionBusy()) return false;
    const header = botsHeader();
    if (!header) return false;
    if (header.getAttribute("aria-expanded") !== "true") return false;
    if (botsClickAttempts >= 8) return false;
    const now = Date.now();
    if (now - lastBotsClick < 350) return false;
    botsClickAttempts++;
    lastBotsClick = now;
    header.click();
    return false;
}

function useBotsCollapsed() {
    const state = useState(() => (typeof botsCollapsed === "boolean" ? botsCollapsed : wantBotsCollapsed()));
    if (typeof state[0] === "boolean") botsCollapsed = state[0];
    return state;
}

function stopBotsCollapse() {
    botsCollapseObserver?.disconnect();
    botsCollapseObserver = null;
    document.removeEventListener("pointerdown", onBotsPointerDown, true);
    if (botsCollapseTimer != null) {
        clearInterval(botsCollapseTimer);
        botsCollapseTimer = null;
    }
    if (botsCollapseDeadline != null) {
        clearTimeout(botsCollapseDeadline);
        botsCollapseDeadline = null;
    }
    if (botsCollapseRaf) {
        cancelAnimationFrame(botsCollapseRaf);
        botsCollapseRaf = 0;
    }
}

function startBotsCollapse() {
    stopBotsCollapse();
    if (botsUserOverride || !wantBotsCollapsed()) return;

    botsClickAttempts = 0;
    lastBotsClick = 0;
    document.addEventListener("pointerdown", onBotsPointerDown, true);
    collapseBotsSection();

    botsCollapseObserver = new MutationObserver(list => {
        if (shouldIgnoreComposerMutations(list)) return;
        scheduleBotsCollapse();
    });
    botsCollapseObserver.observe(document.documentElement, { childList: true, subtree: true });
    botsCollapseTimer = setInterval(collapseBotsSection, 400);
    botsCollapseDeadline = setTimeout(stopBotsCollapse, 12_000);
}

function resetChatsCollapsedStorage() {
    if (!settings.store.chatsDefaultExpanded) return;
    try {
        localStorage.removeItem(CHATS_COLLAPSED_KEY);
    } catch {}
}

function chatsGroup() {
    const plus = document.querySelector(CHATS_PLUS_SEL);
    if (plus) return plus.closest("[data-sidebar=group]");

    const sidebar = document.querySelector("[data-sidebar=sidebar]");
    if (!sidebar) return null;
    for (const btn of sidebar.querySelectorAll<HTMLElement>("button[aria-expanded]")) {
        const label = (btn.getAttribute("aria-label") ?? "").trim();
        if (label === "Chats" || label === "History") return btn.closest("[data-sidebar=group]");
    }

    const bots = document.querySelector(BOTS_PLUS_SEL)?.closest("[data-sidebar=group]");
    const next = bots?.nextElementSibling;
    return next?.matches("[data-sidebar=group]") ? next : null;
}

function expandChatsSection() {
    if (isComposerInteractionBusy()) return false;
    const group = chatsGroup();
    if (!group) return false;
    const collapsed = group.querySelector<HTMLElement>("button[aria-expanded=false]");
    if (!collapsed) return true;
    collapsed.click();
    return true;
}

function stopChatsExpand() {
    chatsExpandObserver?.disconnect();
    chatsExpandObserver = null;
    if (chatsExpandTimer != null) {
        clearTimeout(chatsExpandTimer);
        chatsExpandTimer = null;
    }
}

function startChatsExpand() {
    stopChatsExpand();
    if (!settings.store.chatsDefaultExpanded) return;
    resetChatsCollapsedStorage();

    let done = false;
    const tick = () => {
        if (done) return;
        if (expandChatsSection()) {
            done = true;
            stopChatsExpand();
        }
    };

    tick();
    if (done) return;

    chatsExpandObserver = new MutationObserver(list => {
        if (shouldIgnoreComposerMutations(list)) return;
        tick();
    });
    chatsExpandObserver.observe(document.documentElement, { childList: true, subtree: true });
    chatsExpandTimer = setTimeout(() => {
        done = true;
        stopChatsExpand();
    }, 10_000);
}

function resetProjectsCollapsedStorage() {
    if (!settings.store.projectsDefaultCollapsed) return;
    try {
        localStorage.setItem(PROJECTS_COLLAPSED_KEY, "true");
    } catch {}
}

function projectsGroup() {
    const action = document.querySelector(PROJECTS_ACTION_SEL);
    if (action) return action.closest("[data-sidebar=group]") ?? action.closest("div:has(> button[aria-expanded])");

    const sidebar = document.querySelector("[data-sidebar=sidebar], #app-sidebar");
    if (!sidebar) return null;
    for (const btn of sidebar.querySelectorAll<HTMLElement>("button[aria-expanded]")) {
        const label = (btn.getAttribute("aria-label") ?? "").trim();
        const text = (btn.textContent ?? "").trim();
        if (label === "Projects" || label === "项目" || text === "Projects" || text === "项目") {
            return btn.closest("[data-sidebar=group]") ?? btn.parentElement;
        }
    }
    return null;
}

function collapseProjectsSection() {
    if (isComposerInteractionBusy()) return false;
    const group = projectsGroup();
    if (!group) return false;
    const expanded = group.querySelector<HTMLElement>("button[aria-expanded=true]");
    if (!expanded) return true;
    expanded.click();
    return true;
}

function stopProjectsCollapse() {
    projectsCollapseObserver?.disconnect();
    projectsCollapseObserver = null;
    if (projectsCollapseTimer != null) {
        clearTimeout(projectsCollapseTimer);
        projectsCollapseTimer = null;
    }
}

function startProjectsCollapse() {
    stopProjectsCollapse();
    if (!settings.store.projectsDefaultCollapsed) return;
    resetProjectsCollapsedStorage();

    let done = false;
    const tick = () => {
        if (done) return;
        if (collapseProjectsSection()) {
            done = true;
            stopProjectsCollapse();
        }
    };

    tick();
    if (done) return;

    projectsCollapseObserver = new MutationObserver(list => {
        if (shouldIgnoreComposerMutations(list)) return;
        tick();
    });
    projectsCollapseObserver.observe(document.documentElement, { childList: true, subtree: true });
    projectsCollapseTimer = setTimeout(() => {
        done = true;
        stopProjectsCollapse();
    }, 10_000);
}

function newChat(event: ReactMouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    const native = document.querySelector<HTMLElement>('[data-testid="new-chat"]');
    if (native) {
        native.click();
        return;
    }
    const { route, push } = RoutingStore.useRoutingStore.getState();
    const teamId = route.teamId ?? null;
    const { workspaceId } = route;
    if (workspaceId) {
        push({ page: "workspace", workspaceId, tab: "conversations", teamId });
        const chat = ChatPageStore.useChatPageStore.getState();
        chat.setProjectId(workspaceId);
        chat.setConversationId(undefined);
        return;
    }
    ChatPageStore.useChatPageStore.getState().setConversationId(undefined);
    push({ page: "main", teamId });
}

const ChatsPlus = ErrorBoundary.wrap(function ChatsPlusButton() {
    if (!settings.use(["chatsPlus"]).chatsPlus) return null;
    return (
        <button
            type="button"
            className={BTN_CLASS}
            aria-label="New chat"
            data-void-chats-plus=""
            onClick={newChat}
        >
            <PlusIcon size={14} />
        </button>
    );
}, null);

function UserCard(props: { AvatarMenu: ComponentType<Record<string, unknown>> }) {
    const ready = typeof SessionStore.useSession === "function";
    const [, bump] = useState(0);
    useEffect(() => {
        if (ready) return;
        return onModuleLoad(() => {
            if (typeof SessionStore.useSession === "function") bump(n => n + 1);
        });
    }, [ready]);
    if (!ready) {
        const { AvatarMenu, ...rest } = props;
        return <AvatarMenu {...rest} />;
    }
    return <UserCardBody {...props} />;
}

function UserCardBody({ AvatarMenu, ...rest }: { AvatarMenu: ComponentType<Record<string, unknown>> }) {
    const { open } = SidebarComponents.useSidebar();
    const { user } = SessionStore.useSession();
    const snapshot = useSubscriptionSnapshot();
    const cardRef = useRef<HTMLDivElement>(null);

    if (!open || !user) return <AvatarMenu {...rest} />;

    const forward = (e: React.PointerEvent, type: string) => {
        if (!e.isTrusted) return;
        cardRef.current?.querySelector<HTMLElement>("button[data-state]")
            ?.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, button: 0, pointerId: 1, pointerType: "mouse" }));
    };

    return (
        <div ref={cardRef} className={cl("card")} onPointerDown={e => forward(e, "pointerdown")} onPointerUp={e => forward(e, "pointerup")}>
            <AvatarMenu {...rest} />
            <Flex flexDirection="column" justifyContent="center" gap="0" className={cl("info")}>
                <Text as="span" size="sm" weight="medium" className={cl("name")}>
                    {user.givenName ?? user.email?.split("@")[0] ?? "User"}
                </Text>
                <Text as="span" size="xs" color="secondary" className={cl("plan")}>
                    {getPlanName(snapshot.bestSubscription, user.xSubscriptionType, subscriptionIsCommerce(snapshot))}
                </Text>
            </Flex>
        </div>
    );
}

const selection = createSelectionStore<string>();

const CONVERSATION_PAGE = "chat";
const isConversationRoute = (route?: { page?: string }) => route?.page === CONVERSATION_PAGE;

async function deleteConversations(ids: string[]) {
    const currentConvId = ChatPageStore.useChatPageStore.getState().conversationId;
    if (currentConvId && ids.includes(currentConvId)) {
        ChatPageStore.useChatPageStore.getState().setConversationId(undefined);
    }

    const { fetchSoftDeleteConversation } = ConversationStore.useConversationStore.getState();
    await Promise.allSettled(ids.map(id =>
        fetchSoftDeleteConversation(id).catch(e => logger.error("Failed to delete", id, e)),
    ));
}

function SelectCheckbox({ id, route }: { id: string | undefined; route?: { page?: string } }) {
    const enabled = settings.use(["batchSelect"]).batchSelect;

    if (!enabled || !id || !isConversationRoute(route)) return null;

    return <SelectionCheckbox selection={selection} id={id} />;
}

const WrappedCheckbox = ErrorBoundary.wrap(SelectCheckbox, null);

export default definePlugin({
    name: "BetterSidebar",
    icon: PanelLeftIcon,
    description: "Sidebar improvements, including a compact New chat icon in the header, header-action hover, Bots/Projects default collapsed, and Chats default expanded.",
    authors: [Devs.Prism, Devs.p],
    tags: ["navigation"],
    enabledByDefault: true,
    settings,
    managedStyle: "betterSidebar",

    _ChatsPlus: () => createElement(ChatsPlus),

    _UserCard: ErrorBoundary.wrap(UserCard),
    _renderActionBar: ErrorBoundary.wrap(() => <SelectionActionBar selection={selection} noun="conversation" title="Delete conversations" onDelete={deleteConversations} />, null),

    _wrapCheckbox(item: ReactNode, id: string | undefined, route?: { page?: string }) {
        return createElement(Fragment, null, createElement(WrappedCheckbox, { id, route }), item);
    },

    _wrapSidebarClick(onClick: ((e: MouseEvent) => void) | undefined, id: string | undefined, route?: { page?: string }) {
        return (e: MouseEvent) => {
            if (id && settings.store.batchSelect && isConversationRoute(route) && (e.ctrlKey || e.metaKey)) {
                e.preventDefault();
                e.stopPropagation();
                selection.toggle(id);
                return;
            }
            onClick?.(e);
        };
    },

    _defaultOpen() {
        return !settings.store.defaultCollapsed;
    },

    _useBotsCollapsed: useBotsCollapsed,

    _chatsCollapsedInit() {
        resetChatsCollapsedStorage();
        return false;
    },

    _projectsCollapsedInit() {
        resetProjectsCollapsedStorage();
        return true;
    },

    _projectsAutoExpand() {
        return !settings.store.projectsDefaultCollapsed;
    },

    _onSidebarClick() {
        if (!settings.store.clickToToggle) return;
        return (e: MouseEvent) => {
            const target = e.target as HTMLElement;
            if (target.closest("button,a,input,[role=button],[data-sidebar=trigger],[data-sidebar=footer]")) return;
            (e.currentTarget as HTMLElement).closest("[data-state]")
                ?.querySelector<HTMLElement>("[data-sidebar=trigger]")?.click();
        };
    },

    start() {
        selection.clear();
        applyHeaderHover();
        releaseRosterGate();
        resetChatsCollapsedStorage();
        resetProjectsCollapsedStorage();
        startBotsCollapse();
        startChatsExpand();
        startProjectsCollapse();
    },

    onSettingsChange: applyHeaderHover,

    stop() {
        selection.clear();
        document.documentElement.classList.remove("void-sb-cnc", "void-sb-clib");
        disableStyle("headerHover");
        disableStyle("compactNewChat");
        disableStyle("compactLibrary");
        stopBotsCollapse();
        stopChatsExpand();
        stopProjectsCollapse();
    },

    patches: [
        {
            find: "avatarSize:\"md\",accountInfoSlot:",
            noWarn: true,
            replacement: {
                match: /\(0,(\i)\.jsx\)\((\i)\.Z,\{expanded:!0,/,
                replace: "(0,$1.jsx)($self._UserCard,{AvatarMenu:$2.Z,expanded:!0,",
            },
        },
        {
            find: "AvatarDropdownMenu,{expanded:",
            noWarn: true,
            replacement: {
                match: /\(0,(\i)\.jsx\)\((\i)\.AvatarDropdownMenu,\{/,
                replace: "(0,$1.jsx)($self._UserCard,{AvatarMenu:$2.AvatarDropdownMenu,",
            },
        },
        {
            find: "useSidebar must be used within a SidebarProvider",
            all: true,
            group: true,
            replacement: [
                {
                    match: /\{defaultOpen:(\i),open:/,
                    replace: "{defaultOpen:$1=$self._defaultOpen(),open:",
                },
                {
                    match: /data-sidebar":"sidebar",(?!onClick:)/,
                    replace: 'data-sidebar":"sidebar",onClick:$self._onSidebarClick(),',
                },
            ],
        },
        {
            find: "\"Editing actions\",\"Editing actions\"",
            all: true,
            noWarn: true,
            replacement: [
                {
                    match: /=(\(0,\i\.jsx\)\(\i,\{title:\i,editing:\i,[^}]{0,80}?validationErrorMessage:\i[^}]{0,40}?\}\))/,
                    replace: "=$self._wrapCheckbox($1,arguments[0].id,arguments[0].route)",
                },
                {
                    match: /onClick:(\i),onDoubleClick:/g,
                    replace: "onClick:$self._wrapSidebarClick($1,arguments[0].id,arguments[0].route),onDoubleClick:",
                },
                {
                    match: /\(0,(\i)\.handleIsolateClick\)\((\i)\),(\i)\?\.\(\2\)/,
                    replace: "(0,$1.handleIsolateClick)($2),$self._wrapSidebarClick($3,arguments[0].id,arguments[0].route)?.($2)",
                    noWarn: true,
                },
            ],
        },
        {
            find: "\"Editing actions\",\"Editing actions\"",
            all: true,
            noWarn: true,
            replacement: {
                match: /\((\i),\{route:(\i),onClick:(\i),(.{0,40}?className:)/,
                replace: "($1,{route:$2,onClick:$self._wrapSidebarClick($3,arguments[0].id,$2),$4",
            },
        },
        {
            find: "\"sidebar-expand\",\"Expand\"",
            noWarn: true,
            replacement: [
                {
                    match: /\(0,\i\.jsx\)\(\i\.SidebarSectionTitle,\{title:\i\("sidebar-history"/,
                    replace: "$self._renderActionBar(),$&",
                    noWarn: true,
                },
                {
                    match: /\(0,\i\.jsx\)\(\i,\{title:\i\("sidebar-chats","Chats"\)/,
                    replace: "$self._renderActionBar(),$&",
                },
            ],
        },
        {
            find: "\"sidebar.new-bot-btn.aria-label\",\"New bot\"",
            replacement: [
                {
                    match: /(\(0,\i\.jsx\)\(\i\._,\{icon:\i(?:\.\i)?,label:\i,onClick:\i,size:"sm",tooltip:\i)/,
                    replace: '$&,"data-void-bots-plus":""',
                },
                {
                    match: /\(0,(\i)\.(\i)\)\("flex size-5 shrink-0 items-center justify-center rounded-md text-tertiary","(hover:bg-button-ghost-hover hover:text-(?:fg-)?primary)","(focus:outline-none focus-visible:bg-button-ghost-hover)"\)/,
                    replace: '(0,$1.$2)("flex size-5 shrink-0 items-center justify-center rounded-md text-tertiary void-bots-plus","$3","$4")',
                    noWarn: true,
                },
                {
                    match: /("button",\{type:"button","aria-label":\i,className:\i,onClick:\i)/,
                    replace: "$&,\"data-void-bots-plus\":\"\"",
                    noWarn: true,
                },
            ],
        },
        {
            find: "\"sidebar-chats\",\"Chats\"",
            all: true,
            noWarn: true,
            replacement: [
                {
                    match: /"sidebar-chats","Chats"\):\i\("sidebar-history","History"\),collapsed:\i,onToggle:\(\)=>\i\(\i\)/,
                    replace: "$&,action:$self._ChatsPlus()",
                    noWarn: true,
                },
                {
                    match: /"sidebar-chats","Chats"\),collapsed:\i,onToggle:\(\)=>\i\(\i\)/,
                    replace: "$&,action:$self._ChatsPlus()",
                },
            ],
        },
        {
            find: "\"sidebar.section-title\",\"Bots\"",
            all: true,
            noWarn: true,
            replacement: {
                match: /\(0,\i\.useState\)\(!1\)(?=,\[\i,\i\]=\(0,\i\.useState\)\(!1\),\[\i,\i\]=\(0,(?:\i\.useLocalStorage|\i\.\i)\)\("sidebar-bots-unassigned-collapsed")/,
                replace: "$self._useBotsCollapsed()",
            },
        },
        {
            find: "sidebar-history-collapsed",
            noWarn: true,
            replacement: {
                match: /((?:useLocalStorage\)|\(0,\i\.\i\)))\("sidebar-history-collapsed",!1,!1\)/,
                replace: '$1("sidebar-history-collapsed",$self._chatsCollapsedInit(),!1)',
            },
        },
        {
            find: "sidebar-projects-collapsed",
            noWarn: true,
            group: true,
            replacement: [
                {
                    match: /((?:useLocalStorage\)|\(0,\i\.\i\)))\("sidebar-projects-collapsed",!1,!1\)/,
                    replace: '$1("sidebar-projects-collapsed",$self._projectsCollapsedInit(),!1)',
                },
                {
                    match: /!(\i)\.current&&(\i)&&\((\i)\.length>0\|\|(\i)\.length>0\)&&\(\1\.current=!0,(\i)\(!1\)\)/,
                    replace: "!$1.current&&$2&&($3.length>0||$4.length>0)&&($1.current=!0,$self._projectsAutoExpand()&&$5(!1))",
                },
            ],
        },
        {
            find: "enterDistance:8,collapsed:",
            noWarn: true,
            replacement: {
                match: /\i\?\(0,(\i)\.jsx\)\((\i),\{enterDistance:8,collapsed:(\i),onToggleCollapsed:(\i),activeProjectId:(\i),expandedProjectIds:(\i),onToggleProjectExpanded:(\i)\}\):null/,
                replace: "(0,$1.jsx)($2,{enterDistance:8,collapsed:$3,onToggleCollapsed:$4,activeProjectId:$5,expandedProjectIds:$6,onToggleProjectExpanded:$7})",
            },
        },
        {
            find: "useBotsSectionEnabled)();return",
            noWarn: true,
            replacement: {
                match: /useBotsSectionEnabled\)\(\);return\(\(0,(\i)\.useBotsBootstrap\)\((\i)\),\2\)\?/,
                replace: "useBotsSectionEnabled)();return((0,$1.useBotsBootstrap)($2),!0)?",
            },
        },
        {
            find: "shouldPaintBotsSidebar)({hasBots:",
            noWarn: true,
            replacement: {
                match: /if\(!\(0,\i\.shouldPaintBotsSidebar\)\(\{hasBots:\i,rosterConfirmed:\i,showPlanChrome:\i,rosterAnswered:\i,teamSeatEntitled:\i\}\)\)return null;/,
                replace: "",
            },
        },
        {
            // `shouldPaintBotsSidebar` is now the short export `G`. The call is
            // `if(!(0,a2.G)({hasBots,…,teamSeatEntitled}))return null`.
            find: "teamSeatEntitled:",
            all: true,
            noWarn: true,
            replacement: {
                match: /if\(!\(0,\i(?:\.\i)?\)\(\{hasBots:\i,rosterConfirmed:\i,showPlanChrome:\i,rosterAnswered:\i,teamSeatEntitled:\i\}\)\)return null;/,
                replace: "",
            },
        },
        {
            find: "ENABLE_GROK_BOT_RELAY_CLIENT",
            noWarn: true,
            replacement: {
                match: /&&(\i)&&(\i)\.ENABLE_GROK_BOT_RELAY_CLIENT\?\(0,(\i)\.jsx\)\((\i),\{\}\):null/,
                replace: "&&$2.ENABLE_GROK_BOT_RELAY_CLIENT?(0,$3.jsx)($4,{}):null",
            },
        },
        {
            // Desktop shell conversation row. Ctrl-click selects; the checkbox
            // sits in front of the label. `page:"chat"` is the batch gate, not
            // the route — project chats are still conversations.
            find: "file-tree.row-actions",
            all: true,
            replacement: {
                match: /\{type:(\i(?:\.\i)?),data:(\i)\}:void 0,onClick:(\i),onDoubleClick:([\s\S]{0,2500}?children:\[)(\(0,\i\.jsx\)\(\i\.\$\.ItemLabel)/,
                replace: '{type:$1,data:$2}:void 0,onClick:$self._wrapSidebarClick($3,$2,{page:"chat"}),onDoubleClick:$4$self._wrapCheckbox(null,$2,{page:"chat"}),$5',
            },
        },
        {
            find: 'sectionId:"recent"',
            all: true,
            replacement: [
                {
                    match: /sectionId:"recent",children:\[/,
                    replace: 'sectionId:"recent",children:[$self._renderActionBar(),',
                    noWarn: true,
                },
                {
                    match: /(sectionId:"recent",children:)(\i)(?=[,}\]])/,
                    replace: "$1[$self._renderActionBar(),$2]",
                },
            ],
        },
        {
            find: '"sidebar-library-nav","Library"',
            replacement: {
                match: /(selected:"library"===\i\.page,)/,
                replace: '"aria-label":"Library",$1',
            },
        },
    ],
});
