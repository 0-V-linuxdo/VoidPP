/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import type { VoidPPEventMap } from "@api/Events";
import type { ButtonShape, ButtonSize, ButtonVariant } from "@grok-types";
import type * as Stores from "@turbopack/common/stores";
import type { LazyNode, Resolvable } from "@utils/react";
import type { ComponentType, MouseEvent, ReactNode } from "react";

type ChatBarLocation = "chat" | "imagine";

export interface ChatBarButtonDef {
    icon?: LazyNode;
    tooltip?: LazyNode;
    popover?: LazyNode;
    order?: number;
    onClick?: (e: MouseEvent) => void;
    variant?: ButtonVariant;
    size?: ButtonSize;
    shape?: ButtonShape;
    disabled?: Resolvable<boolean>;
    active?: Resolvable<boolean>;
    "aria-label"?: string;
    className?: string;
    locations?: ChatBarLocation[];
}

export default function definePlugin<P extends PluginDef>(p: P & Record<PropertyKey, any>) {
    return p as typeof p & Plugin;
}

export type ReplaceFn = (match: string, ...groups: string[]) => string;

type PluginTag = "composer" | "messages" | "chats" | "media" | "navigation" | "notifications" | "appearance" | "declutter" | "privacy" | "developer";

type PluginSettingValue = string | number | bigint | boolean | undefined;

interface PatchReplacement {
    match: string | RegExp;
    replace: string | ReplaceFn;
    predicate?(): boolean;
    noWarn?: boolean;
}

export interface Patch {
    plugin: string;
    find: string | RegExp | (string | RegExp)[];
    replacement: PatchReplacement | PatchReplacement[];
    all?: boolean;
    noWarn?: boolean;
    group?: boolean;
    predicate?(): boolean;
    validateOnly?: boolean;
}

export interface Plugin extends PluginDef {
    patches?: Patch[];
    started: boolean;
    isDependency?: boolean;
}

interface ZustandSubscription<TState = any, TSlice = any> {
    selector?: (state: TState) => TSlice;
    handler: (current: TSlice, prev: TSlice) => void;
}

interface PluginDef {
    name: string;
    description: string;
    authors: string[];
    icon?: ComponentType<{ size?: number | string; className?: string }>;
    chrome?: boolean;
    start?(): void;
    stop?(): void;
    patches?: Omit<Patch, "plugin">[];
    dependencies?: string[];
    required?: boolean;
    hidden?: boolean;
    dev?: boolean;
    enabledByDefault?: boolean;
    requiresRestart?: boolean;
    startAt?: StartAt;
    settings?: DefinedSettings;
    managedStyle?: string;
    tags?: PluginTag[];
    updatedAt?: number;
    zustand?: Partial<Record<keyof typeof Stores, ZustandSubscription>>;
    chatBarButton?: ChatBarButtonDef;
    contextMenuItems?: { [L in import("@api/ContextMenus").ContextMenuLocation]?: import("@api/ContextMenus").ContextMenuItemDef<L> };
    events?: { [K in keyof VoidPPEventMap]?: (data: VoidPPEventMap[K]) => void };
    cleanupSelectors?: string[];
    onSettingsChange?(): void;
}

export enum StartAt {
    Init = "Init",
    DOMContentLoaded = "DOMContentLoaded",
    SiteReady = "SiteReady",
    TurbopackReady = "SiteReady",
}

export enum OptionType {
    STRING = 0,
    NUMBER = 1,
    BIGINT = 2,
    BOOLEAN = 3,
    SELECT = 4,
    SLIDER = 5,
    COMPONENT = 6,
    CUSTOM = 7,
}

export type SettingsDefinition = Record<string, PluginSettingDef>;

export type SettingsChecks<D extends SettingsDefinition> = {
    [K in keyof D]?: D[K] extends PluginSettingComponentDef ? IsDisabled<DefinedSettings<D>> : IsDisabled<DefinedSettings<D>> & IsValid<PluginSettingType<D[K]>, DefinedSettings<D>>;
};

type PluginSettingDef =
    | (PluginSettingCustomDef & Partial<PluginSettingCommon>)
    | (PluginSettingComponentDef & Omit<PluginSettingCommon, "description" | "placeholder"> & Partial<Pick<PluginSettingCommon, "description" | "placeholder">>)
    | ((PluginSettingStringDef | PluginSettingNumberDef | PluginSettingBooleanDef | PluginSettingSelectDef | PluginSettingSliderDef | PluginSettingBigIntDef) & PluginSettingCommon);

interface PluginSettingCommon {
    description: string;
    placeholder?: string;
    onChange?(newValue: PluginSettingValue): void;
    restartNeeded?: boolean;
    componentProps?: Record<string, unknown>;
    hidden?: boolean;
}

interface IsDisabled<D = unknown> {
    disabled?(this: D): boolean;
}

interface IsValid<T, D = unknown> {
    isValid?(this: D, value: T): boolean | string;
}

interface PluginSettingStringDef {
    type: OptionType.STRING;
    default?: string;
    multiline?: boolean;
}

interface PluginSettingNumberDef {
    type: OptionType.NUMBER;
    default?: number;
}

interface PluginSettingBigIntDef {
    type: OptionType.BIGINT;
    default?: bigint;
}

interface PluginSettingBooleanDef {
    type: OptionType.BOOLEAN;
    default?: boolean;
}

interface PluginSettingSelectDef {
    type: OptionType.SELECT;
    options: readonly PluginSettingSelectOption[];
}

interface PluginSettingSelectOption {
    label: string;
    value: string | number | boolean;
    default?: boolean;
}

interface PluginSettingCustomDef {
    type: OptionType.CUSTOM;
    default?: unknown;
}

interface PluginSettingSliderDef {
    type: OptionType.SLIDER;
    min: number;
    max: number;
    default: number;
}

export interface IPluginOptionComponentProps {
    setValue(newValue: PluginSettingValue): void;
    option: PluginSettingComponentDef;
}

interface PluginSettingComponentDef {
    type: OptionType.COMPONENT;
    component: (props: IPluginOptionComponentProps) => ReactNode;
    default?: unknown;
}

type PluginSettingType<O extends PluginSettingDef> = O extends PluginSettingStringDef
    ? string
    : O extends PluginSettingNumberDef | PluginSettingSliderDef
      ? number
      : O extends PluginSettingBigIntDef
        ? bigint
        : O extends PluginSettingBooleanDef
          ? boolean
          : O extends PluginSettingSelectDef
            ? O["options"][number]["value"]
            : O extends { default: infer D }
              ? D
              : unknown;

type PluginSettingDefaultType<O extends PluginSettingDef> = O extends PluginSettingSelectDef
    ? O["options"] extends { default?: boolean }[]
        ? O["options"][number]["value"]
        : undefined
    : O extends { default: infer T }
      ? T
      : undefined;

type SettingsStore<D extends SettingsDefinition> = {
    [K in keyof D]: PluginSettingType<D[K]> | PluginSettingDefaultType<D[K]>;
};

export interface DefinedSettings<Def extends SettingsDefinition = SettingsDefinition, Checks extends SettingsChecks<Def> = {}, PrivateSettings extends object = {}> {
    store: SettingsStore<Def> & PrivateSettings;
    plain: SettingsStore<Def> & PrivateSettings;
    def: Def;
    checks: Checks;
    pluginName: string;
    use<F extends (keyof Def | keyof PrivateSettings & string)>(settings?: F[]): SettingsStore<Def> & PrivateSettings;
    withPrivateSettings<T extends object>(): DefinedSettings<Def, Checks, T>;
}
