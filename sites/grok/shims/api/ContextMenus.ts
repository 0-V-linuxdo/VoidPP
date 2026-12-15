// @ts-nocheck
/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
import {
    DropdownMenuItem,
    DropdownMenuSub,
    DropdownMenuSubContent,
    DropdownMenuSubTrigger,
} from "@components";
import type { LazyNode } from "@utils/react";
import type { ComponentType } from "react";
import { U } from "../../u.js";

export interface ContextMenuLocationMap {
    conversation: { conversationId: string };
    message: { response: { responseId: string; conversationId: string; [key: string]: unknown } };
    user: {};
}

export type ContextMenuLocation = keyof ContextMenuLocationMap;

export interface ContextMenuItemDef<L extends ContextMenuLocation = ContextMenuLocation> {
    label: LazyNode;
    icon?: LazyNode;
    order?: number;
    render?: ComponentType<ContextMenuLocationMap[L]>;
    onSelect?: (ctx: ContextMenuLocationMap[L]) => void;
}

type MenuPrimitive = ComponentType<Record<string, unknown>>;

export const MenuItem: MenuPrimitive = DropdownMenuItem as MenuPrimitive;
export const MenuSub: MenuPrimitive = DropdownMenuSub as MenuPrimitive;
export const MenuSubTrigger: MenuPrimitive = DropdownMenuSubTrigger as MenuPrimitive;
export const MenuSubContent: MenuPrimitive = DropdownMenuSubContent as MenuPrimitive;

const SLOTS = { conversation: "conversationMenu", message: "messageMenu", user: "userMenu" };

export function addContextMenuItem<L extends ContextMenuLocation>(location: L, id: string, def: ContextMenuItemDef<L>): void {
    return U.addSlotItem(SLOTS[location] || location, id, def);
}

export function removeContextMenuItem(location: ContextMenuLocation, id: string): void {
    return U.removeSlotItem(SLOTS[location] || location, id);
}
