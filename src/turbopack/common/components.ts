/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./fallbackControls.css";

import type {
    AlertDialogContentProps, AlertDialogProps, BadgeProps, ButtonProps, ButtonWithPopoverProps, ButtonWithTooltipProps,
    CardProps, CheckboxProps,
    DialogContentProps, DialogHeaderProps, DialogProps,
    DropdownMenuItemProps, DropdownMenuSeparatorProps,
    DropdownMenuSubContentProps, DropdownMenuSubProps, DropdownMenuSubTriggerProps,
    InputProps,
    PopoverContentProps, PopoverProps, PopoverTriggerProps,
    RadixSubProps,
    SelectContentProps, SelectItemProps, SelectProps, SelectTriggerProps, SelectValueProps,
    SpinnerProps, SwitchProps,
    TextareaProps,
    TooltipContentProps, TooltipProps, TooltipTriggerProps,
} from "@grok-types";
import type { ComponentType } from "react";

import { getFnSource } from "../fnSource";
import { getModuleCache, syncLazyModules } from "../patchTurbopack";
import { common, filters, findByPropsLazy, findExportedComponent, requireModule, search, waitFor } from "../turbopack";
import { type AnyComponent, createElement, LazyComponent, React } from "./react";
import { SettingsDescription, SettingsRow, SettingsSwitch, SettingsTitle } from "./settingsPrimitives";

export type * from "@grok-types";

function createModuleLazy(...filterProps: string[]) {
    let mod: Record<string, ComponentType> | null = null;
    waitFor(filters.byProps(...filterProps), m => { mod = m; });
    return <P = {}>(name: string): ComponentType<P> =>
        LazyComponent(name, () => (mod?.[name] ?? findExportedComponent(name)) as AnyComponent | null) as unknown as ComponentType<P>;
}

const DROPDOWN_ROOTS = ["DropdownMenu", "DropdownMenuContent", "DropdownMenuTrigger"] as const;

function isDropdownModule(mod: unknown): mod is Record<string, ComponentType> {
    if (mod == null || typeof mod !== "object") return false;
    const exp = mod as Record<string, unknown>;
    return DROPDOWN_ROOTS.every(key => exp[key] != null);
}

function isStyledDropdown(mod: Record<string, ComponentType>): boolean {
    const item = mod.DropdownMenuItem as unknown;
    return typeof item === "function" && getFnSource(item).includes("useKeepLegacy");
}

/** Desktop menu parts. `String(fn)` is the factory body (`menu:` / `keepLegacy`), not the `name:"DropdownMenu…",Legacy:` call. Radix still exports `DropdownMenuSub`; reject `__scopeDropdownMenu`. */
function readStyledDropdown(mod: Record<string, unknown>): Record<string, ComponentType> | null {
    const mapped: Record<string, ComponentType> = {};
    for (const value of Object.values(mod)) {
        if (typeof value !== "function") continue;
        let src: string;
        try {
            src = getFnSource(value);
        } catch {
            continue;
        }
        if (src.includes("__scopeDropdownMenu") || src.includes("__scopeMenu")) continue;
        const fromCall = /name:"(DropdownMenu[A-Za-z]*)",Legacy:/.exec(src)?.[1];
        const { displayName } = (value as { displayName?: unknown });
        const fromName = typeof displayName === "string" && /^DropdownMenu[A-Za-z]*$/.test(displayName)
            && (src.includes("keepLegacy") || src.includes("menu:"))
            ? displayName
            : "";
        const name = fromCall || fromName;
        if (!name || mapped[name]) continue;
        mapped[name] = value as ComponentType;
    }
    if (!mapped.DropdownMenu || !mapped.DropdownMenuItem || !mapped.DropdownMenuSub || !mapped.DropdownMenuSubTrigger) return null;
    return mapped;
}

let styledDropdown: Record<string, ComponentType> | null = null;
let legacyDropdown: Record<string, ComponentType> | null = null;
let dropdownCacheSize = -1;

function dropdownModule(): Record<string, ComponentType> | null {
    if (styledDropdown) return styledDropdown;
    syncLazyModules();
    let legacy = legacyDropdown;
    for (const [, exp] of getModuleCache()) {
        try {
            if (exp == null || typeof exp !== "object") continue;
            const styled = readStyledDropdown(exp as Record<string, unknown>);
            if (styled) {
                styledDropdown = styled;
                return styled;
            }
            if (!isDropdownModule(exp)) continue;
            if (isStyledDropdown(exp)) {
                styledDropdown = exp;
                return exp;
            }
            if (!legacy) legacy = exp;
        } catch {}
    }
    legacyDropdown = legacy;
    const { size } = getModuleCache();
    if (legacy && size === dropdownCacheSize) return legacy;
    dropdownCacheSize = size;
    return null;
}

function dropdownLazy<P = {}>(name: string): ComponentType<P> {
    return LazyComponent(name, () => (dropdownModule()?.[name] ?? null) as AnyComponent | null) as unknown as ComponentType<P>;
}

let accountMenuKitCache: Record<string, AnyComponent> | null = null;

function menuPartFn(value: unknown): AnyComponent | null {
    if (typeof value === "function") return value as AnyComponent;
    if (value && typeof value === "object" && ("render" in value || "$$typeof" in value)) return value as AnyComponent;
    return null;
}

/** Desktop account menu exports `k` with `SubmenuRoot` / `SubmenuTrigger` (`Menu.SubmenuTrigger`). Radix `DropdownMenuSub` throws `MenuSub must be used within Menu` inside that root. */
function readAccountMenuKit(mod: Record<string, unknown>): Record<string, AnyComponent> | null {
    const buckets: Record<string, unknown>[] = [];
    const push = (obj: unknown) => {
        if (!obj || typeof obj !== "object" || !("SubmenuTrigger" in obj)) return;
        buckets.push(obj as Record<string, unknown>);
    };
    push(mod);
    for (const key of Object.getOwnPropertyNames(mod)) {
        try {
            push(mod[key]);
        } catch { /* getter */ }
    }
    for (const obj of buckets) {
        const trigger = menuPartFn(obj.SubmenuTrigger);
        if (!trigger) continue;
        const src = componentSource(trigger);
        if (!src.includes("Menu.SubmenuTrigger") || src.includes("__scope")) continue;
        const item = menuPartFn(obj.Item);
        const content = menuPartFn(obj.SubmenuContent);
        const root = menuPartFn(obj.SubmenuRoot);
        if (!item || !content || !root || !componentSource(item).includes("Menu.Item")) continue;
        const mapped: Record<string, AnyComponent> = {
            SubmenuRoot: root,
            SubmenuTrigger: trigger,
            SubmenuContent: content,
            Item: item,
        };
        const sep = menuPartFn(obj.Separator);
        if (sep) mapped.Separator = sep;
        return mapped;
    }
    return null;
}

function accountMenuKit(): Record<string, AnyComponent> | null {
    if (accountMenuKitCache) return accountMenuKitCache;
    syncLazyModules();
    const consider = (exp: unknown) => {
        if (accountMenuKitCache || exp == null || typeof exp !== "object") return;
        const read = readAccountMenuKit(exp as Record<string, unknown>);
        if (read) accountMenuKitCache = read;
    };
    for (const [, exp] of getModuleCache()) consider(exp);
    if (accountMenuKitCache) return accountMenuKitCache;
    for (const id of Object.keys(search("Menu.SubmenuTrigger"))) {
        consider(requireModule(Number(id)));
        if (accountMenuKitCache) return accountMenuKitCache;
    }
    return null;
}

export interface AccountMenuParts {
    Sub: AnyComponent;
    Trigger: AnyComponent;
    Content: AnyComponent;
    Item: AnyComponent;
    Separator: AnyComponent;
    desktop: boolean;
}

/** Desktop `Item` closes on `onClick`. The legacy dropdown still uses `onSelect`. */
export function accountMenuSelect(desktop: boolean, run: (event?: unknown) => void) {
    return desktop ? { onClick: run } : { onSelect: run };
}

/** First child of a desktop menu row. `displayName` must end in `Icon` or Grok will not mount it in the Glyph slot. Desktop icons are 16px, the same as `--grok-icon-size`; `1em` is 14px in that row and shifts the label. */
export function MenuGlyphIcon(props: { icon: ComponentType<{ className?: string; width?: number | string; height?: number | string }>; className?: string; desktop?: boolean }) {
    const Icon = props.icon;
    if (!createElement || !Icon) return null;
    const desktop = props.desktop !== false;
    const className = [props.className, desktop ? "" : "void-menu-glyph-gap"].filter(Boolean).join(" ");
    return createElement(Icon, {
        ...(className ? { className } : {}),
        ...(desktop ? { width: 16, height: 16 } : {}),
    });
}
MenuGlyphIcon.displayName = "MenuGlyphIcon";

function FallbackButton(props: ButtonProps) {
    if (!createElement) return null;
    const {
        variant = "secondary",
        size = "md",
        shape,
        tooltip,
        asChild: _asChild,
        loading: _loading,
        className,
        children,
        type = "button",
        title,
        ...rest
    } = props as Record<string, any>;
    const resolvedTitle = title ?? (typeof tooltip?.content === "string" ? tooltip.content : undefined);
    const cls = [
        "void-btn",
        `void-btn-${variant}`,
        `void-btn-${size}`,
        shape ? `void-btn-${shape}` : "",
        className,
    ].filter(Boolean).join(" ");
    return createElement("button", { ...rest, type, title: resolvedTitle, className: cls }, children);
}

function renderButton(props: ButtonProps) {
    if (!createElement) return null;
    const Inner = common.DesktopButton;
    if (isReactElementType(Inner)) return createElement(Inner, props);
    return FallbackButton(props);
}

export const Button = renderButton as ComponentType<ButtonProps>;

function buttonWithTooltip(props: ButtonWithTooltipProps) {
    const { tooltipContent, tooltipProps, tooltipContentProps, stayOpenOnClick, ...rest } = props;
    if (!createElement) return null;
    return createElement(Button, {
        ...rest,
        tooltip: tooltipContent == null ? undefined : {
            content: tooltipContent,
            props: tooltipProps,
            contentProps: tooltipContentProps,
            stayOpenOnClick,
        },
    });
}

export const ButtonWithTooltip = buttonWithTooltip as ComponentType<ButtonWithTooltipProps>;

function componentDisplayName(value: unknown): string {
    if (value == null || (typeof value !== "function" && typeof value !== "object")) return "";
    const named = value as { displayName?: unknown; render?: { displayName?: unknown } };
    if (typeof named.displayName === "string") return named.displayName;
    if (typeof named.render?.displayName === "string") return named.render.displayName;
    return "";
}

/** Short exports keep `displayName` (`Select`, `Card`, …). Skip radix parts that still mention `__scope`. */
function readDisplayNames(mod: Record<string, unknown>, names: readonly string[]): Record<string, AnyComponent> | null {
    const wanted = new Set(names);
    const mapped: Record<string, AnyComponent> = {};
    for (const value of Object.values(mod)) {
        const displayName = componentDisplayName(value);
        if (!wanted.has(displayName) || mapped[displayName]) continue;
        if (componentSource(value).includes("__scope")) continue;
        mapped[displayName] = value as AnyComponent;
    }
    if (!names.every(name => mapped[name])) return null;
    return mapped;
}

function moduleByDisplayNames(anchor: string, names: readonly string[], cache: { current: Record<string, AnyComponent> | null }): Record<string, AnyComponent> | null {
    if (cache.current) return cache.current;
    syncLazyModules();
    const consider = (exp: unknown) => {
        if (cache.current || exp == null || typeof exp !== "object") return;
        const read = readDisplayNames(exp as Record<string, unknown>, names);
        if (read) cache.current = read;
    };
    for (const [, exp] of getModuleCache()) consider(exp);
    if (cache.current) return cache.current;
    for (const id of Object.keys(search(anchor))) {
        consider(requireModule(Number(id)));
        if (cache.current) return cache.current;
    }
    return null;
}

const CARD_PARTS = ["Card", "CardHeader", "CardTitle", "CardContent"] as const;
const cardCache: { current: Record<string, AnyComponent> | null } = { current: null };

function cardModule(): Record<string, AnyComponent> | null {
    return moduleByDisplayNames('displayName="CardContent"', CARD_PARTS, cardCache);
}

function cardPart<P = {}>(name: string): ComponentType<P> {
    return LazyComponent(name, () => {
        const found = cardModule()?.[name] ?? findExportedComponent(name);
        return isReactElementType(found) ? found : FallbackCard;
    }) as unknown as ComponentType<P>;
}

export const Card = cardPart<CardProps>("Card");

function componentSource(value: unknown): string {
    try {
        if (typeof value === "function") return getFnSource(value);
        const render = value && typeof value === "object" ? (value as { render?: unknown }).render : null;
        if (typeof render === "function") return getFnSource(render);
    } catch {}
    return "";
}

function readStyledDialog(mod: Record<string, unknown>): Record<string, AnyComponent> | null {
    const entries: { value: AnyComponent; src: string }[] = [];
    for (const value of Object.values(mod)) {
        const src = componentSource(value);
        if (!src || src.includes("__scopeDialog")) continue;
        entries.push({ value: value as AnyComponent, src });
    }
    const pick = (pred: (src: string) => boolean) => entries.find(entry => pred(entry.src))?.value ?? null;
    const Dialog = pick(src => src.includes("keepLegacy") && src.includes("onOpenChange:"));
    const DialogContent = pick(src => src.includes("overlayClassname:"));
    if (!Dialog || !DialogContent) return null;
    const mapped: Record<string, AnyComponent> = { Dialog, DialogContent };
    const extra: [string, AnyComponent | null][] = [
        ["DialogTrigger", pick(src => src.includes("aria-haspopup"))],
        ["DialogClose", pick(src => src.includes("asChild:") && src.includes("onClick:") && !src.includes("aria-haspopup"))],
        ["DialogHeader", pick(src => src.includes("flex flex-col") && src.includes("layout:") && !src.includes("overlayClassname:"))],
        ["DialogTitle", pick(src => src.includes("DialogTitle"))],
        ["DialogDescription", pick(src => src.includes("DialogDescription"))],
        ["DialogFooter", pick(src => src.includes("DialogFooter") && src.includes("orientation:"))],
    ];
    for (const [key, value] of extra) if (value) mapped[key] = value;
    return mapped;
}

let styledDialog: Record<string, AnyComponent> | null = null;

function dialogModule(): Record<string, AnyComponent> | null {
    if (styledDialog) return styledDialog;
    syncLazyModules();
    const consider = (exp: unknown) => {
        if (styledDialog || exp == null || typeof exp !== "object") return;
        const read = readStyledDialog(exp as Record<string, unknown>);
        if (read) styledDialog = read;
    };
    for (const [, exp] of getModuleCache()) consider(exp);
    if (styledDialog) return styledDialog;
    for (const id of Object.keys(search("overlayClassname:"))) {
        consider(requireModule(Number(id)));
        if (styledDialog) return styledDialog;
    }
    return null;
}

function dialogPart<P = {}>(name: string): ComponentType<P> {
    return LazyComponent(name, () => (dialogModule()?.[name] ?? findExportedComponent(name)) as AnyComponent | null) as unknown as ComponentType<P>;
}

export const Dialog = dialogPart<DialogProps>("Dialog");
export const DialogContent = dialogPart<DialogContentProps>("DialogContent");
export const DialogHeader = dialogPart<DialogHeaderProps>("DialogHeader");
export const DialogTitle = dialogPart<RadixSubProps>("DialogTitle");
export const DialogDescription = dialogPart<RadixSubProps>("DialogDescription");
export const DialogClose = dialogPart<RadixSubProps>("DialogClose");

export const DropdownMenuItem = dropdownLazy<DropdownMenuItemProps>("DropdownMenuItem");
const DropdownMenuSeparator = dropdownLazy<DropdownMenuSeparatorProps>("DropdownMenuSeparator");
export const DropdownMenuSub = dropdownLazy<DropdownMenuSubProps>("DropdownMenuSub");
export const DropdownMenuSubTrigger = dropdownLazy<DropdownMenuSubTriggerProps>("DropdownMenuSubTrigger");
export const DropdownMenuSubContent = dropdownLazy<DropdownMenuSubContentProps>("DropdownMenuSubContent");

export function accountMenuParts(): AccountMenuParts {
    const kit = accountMenuKit();
    if (kit) {
        return {
            Sub: kit.SubmenuRoot,
            Trigger: kit.SubmenuTrigger,
            Content: kit.SubmenuContent,
            Item: kit.Item,
            Separator: kit.Separator ?? (DropdownMenuSeparator as unknown as AnyComponent),
            desktop: true,
        };
    }
    return {
        Sub: DropdownMenuSub as unknown as AnyComponent,
        Trigger: DropdownMenuSubTrigger as unknown as AnyComponent,
        Content: DropdownMenuSubContent as unknown as AnyComponent,
        Item: DropdownMenuItem as unknown as AnyComponent,
        Separator: DropdownMenuSeparator as unknown as AnyComponent,
        desktop: false,
    };
}

function renderInput(props: InputProps) {
    const Inner = findExportedComponent("Input");
    const src = Inner ? componentSource(Inner) : "";
    const combobox = /Combobox|useComboboxRootContext/.test(src);
    const baseUiUnstyled = /useFieldRootContext|useInput/.test(src);
    if (!createElement) return null;
    if (isReactElementType(Inner) && !combobox && !baseUiUnstyled) return createElement(Inner, props);
    const className = ["void-native-input", props.className].filter(Boolean).join(" ");
    return createElement("input", { ...props, className });
}

export const Input = renderInput as ComponentType<InputProps>;

const SELECT_PARTS = ["Select", "SelectTrigger", "SelectContent", "SelectItem", "SelectValue"] as const;
const selectCache: { current: Record<string, AnyComponent> | null } = { current: null };

function selectModule(): Record<string, AnyComponent> | null {
    return moduleByDisplayNames('name:"SelectTrigger"', SELECT_PARTS, selectCache);
}

interface FallbackSelectCtx {
    value: string;
    open: boolean;
    setOpen(open: boolean): void;
    select(value: string, label?: string): void;
    labels: Record<string, string>;
    registerLabel(value: string, label: string): void;
}

let fallbackSelectContext: ReturnType<typeof React.createContext<FallbackSelectCtx | null>> | null = null;
function getFallbackSelectContext() {
    if (!fallbackSelectContext) fallbackSelectContext = React.createContext<FallbackSelectCtx | null>(null);
    return fallbackSelectContext;
}

const FallbackSelect: AnyComponent = ({ value, defaultValue, onValueChange, children }: Record<string, any>) => {
    if (!createElement) return null;
    const [internalValue, setInternalValue] = React.useState<string>(defaultValue ?? "");
    const [open, setOpen] = React.useState(false);
    const [labels, setLabels] = React.useState<Record<string, string>>({});
    const rootRef = React.useRef<HTMLDivElement | null>(null);
    const current = value !== undefined ? String(value) : internalValue;

    React.useEffect(() => {
        if (!open) return;
        const onDocClick = (e: MouseEvent) => {
            if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
        };
        document.addEventListener("mousedown", onDocClick, true);
        return () => document.removeEventListener("mousedown", onDocClick, true);
    }, [open]);

    const Ctx = getFallbackSelectContext();
    const ctxValue: FallbackSelectCtx = {
        value: current,
        open,
        setOpen,
        labels,
        registerLabel(v: string, label: string) {
            setLabels(prev => (prev[v] === label ? prev : { ...prev, [v]: label }));
        },
        select(v: string) {
            if (value === undefined) setInternalValue(v);
            onValueChange?.(v);
            setOpen(false);
        },
    };
    return createElement(
        Ctx.Provider,
        { value: ctxValue },
        createElement("div", { ref: rootRef, className: "void-select" }, children),
    );
};

const FallbackSelectTrigger: AnyComponent = ({ className, children, ...rest }: Record<string, any>) => {
    if (!createElement) return null;
    const ctx = React.useContext(getFallbackSelectContext());
    const cls = ["void-select-trigger", className].filter(Boolean).join(" ");
    return createElement(
        "button",
        {
            ...rest,
            type: "button",
            role: "combobox",
            "aria-expanded": !!ctx?.open,
            className: cls,
            onClick: (e: MouseEvent) => {
                rest.onClick?.(e);
                ctx?.setOpen(!ctx.open);
            },
        },
        children,
    );
};

const FallbackSelectValue: AnyComponent = ({ placeholder }: Record<string, any>) => {
    if (!createElement) return null;
    const ctx = React.useContext(getFallbackSelectContext());
    const text = (ctx && ctx.labels[ctx.value]) || ctx?.value || placeholder || "";
    return createElement("span", null, text);
};

const FallbackSelectContent: AnyComponent = ({ className, children }: Record<string, any>) => {
    if (!createElement) return null;
    const ctx = React.useContext(getFallbackSelectContext());
    if (!ctx?.open) return null;
    const cls = ["void-select-content", className].filter(Boolean).join(" ");
    return createElement("div", { role: "listbox", className: cls }, children);
};

const FallbackSelectItem: AnyComponent = ({ value, className, children, disabled }: Record<string, any>) => {
    if (!createElement) return null;
    const ctx = React.useContext(getFallbackSelectContext());
    const strVal = String(value ?? "");
    const labelText = typeof children === "string" ? children : strVal;
    React.useEffect(() => {
        ctx?.registerLabel(strVal, labelText);
    }, [strVal, labelText]);
    const selected = ctx?.value === strVal;
    const cls = ["void-select-item", className].filter(Boolean).join(" ");
    return createElement(
        "button",
        {
            type: "button",
            role: "option",
            "aria-selected": selected,
            "data-selected": selected ? "true" : "false",
            disabled,
            className: cls,
            onClick: () => { if (!disabled) ctx?.select(strVal, labelText); },
        },
        children,
    );
};

const FALLBACK_SELECT_PARTS: Record<string, AnyComponent> = {
    Select: FallbackSelect,
    SelectTrigger: FallbackSelectTrigger,
    SelectContent: FallbackSelectContent,
    SelectItem: FallbackSelectItem,
    SelectValue: FallbackSelectValue,
};

function selectPart<P = {}>(name: string): ComponentType<P> {
    return LazyComponent(name, () => {
        const found = selectModule()?.[name] ?? findExportedComponent(name);
        return isReactElementType(found) ? found : FALLBACK_SELECT_PARTS[name];
    }) as unknown as ComponentType<P>;
}

export const Select = selectPart<SelectProps>("Select");
export const SelectTrigger = selectPart<SelectTriggerProps>("SelectTrigger");
export const SelectContent = selectPart<SelectContentProps>("SelectContent");
export const SelectItem = selectPart<SelectItemProps>("SelectItem");
export const SelectValue = selectPart<SelectValueProps>("SelectValue");

export { SettingsDescription, SettingsRow, SettingsSwitch, SettingsTitle };

let styledSwitch: AnyComponent | null = null;

function isStyledSwitchExport(value: unknown): value is AnyComponent {
    const src = componentSource(value);
    return src.includes('"control"===') && src.includes(".Switch") && !src.includes("useFormContext") && !src.includes("useFieldRootContext") && !src.includes("__scopeSwitch");
}

function styledSwitchExport(): AnyComponent | null {
    if (styledSwitch) return styledSwitch;
    syncLazyModules();
    const consider = (exp: unknown) => {
        if (styledSwitch || exp == null || typeof exp !== "object") return;
        for (const value of Object.values(exp as Record<string, unknown>)) {
            if (isStyledSwitchExport(value)) {
                styledSwitch = value;
                return;
            }
        }
    };
    for (const [, exp] of getModuleCache()) consider(exp);
    if (styledSwitch) return styledSwitch;
    for (const id of Object.keys(search('"control"==='))) {
        consider(requireModule(Number(id)));
        if (styledSwitch) return styledSwitch;
    }
    return null;
}

const FallbackSwitch: AnyComponent = ({
    checked,
    defaultChecked,
    onCheckedChange,
    disabled,
    className,
    size: _size,
    ...rest
}: Record<string, any>) => {
    if (!createElement) return null;
    const [internal, setInternal] = React.useState(Boolean(defaultChecked));
    const isChecked = checked !== undefined ? Boolean(checked) : internal;
    const cls = ["void-switch", className].filter(Boolean).join(" ");
    return createElement(
        "button",
        {
            ...rest,
            type: "button",
            role: "switch",
            "aria-checked": isChecked,
            "data-state": isChecked ? "checked" : "unchecked",
            disabled,
            className: cls,
            onClick: (e: MouseEvent) => {
                rest.onClick?.(e);
                if (disabled) return;
                const next = !isChecked;
                if (checked === undefined) setInternal(next);
                onCheckedChange?.(next);
            },
        },
        createElement("span", { className: "void-switch-thumb" }),
    );
};

export const Switch = LazyComponent("Switch", () => {
    const found = styledSwitchExport();
    return isReactElementType(found) ? found : FallbackSwitch;
}) as unknown as ComponentType<SwitchProps>;

let styledTooltip: Record<string, AnyComponent> | null = null;

function readStyledTooltip(mod: Record<string, unknown>): Record<string, AnyComponent> | null {
    let Tooltip: AnyComponent | null = null;
    let TooltipTrigger: AnyComponent | null = null;
    let TooltipContent: AnyComponent | null = null;
    let TooltipProvider: AnyComponent | null = null;
    for (const value of Object.values(mod)) {
        const src = componentSource(value);
        if (!src || src.includes("__scopeTooltip")) continue;
        if (!Tooltip && src.includes("keepLegacy:") && src.includes("desktopUi:")) Tooltip = value as AnyComponent;
        else if (!TooltipProvider && src.includes("disableHoverableContent:") && src.includes(".TooltipProvider")) TooltipProvider = value as AnyComponent;
        else if (!TooltipContent && src.includes("{...e,desktop:")) TooltipContent = value as AnyComponent;
        else if (!TooltipTrigger && src.includes("{...o,desktop:")) TooltipTrigger = value as AnyComponent;
    }
    if (!Tooltip || !TooltipTrigger || !TooltipContent) return null;
    const mapped: Record<string, AnyComponent> = { Tooltip, TooltipTrigger, TooltipContent };
    if (TooltipProvider) mapped.TooltipProvider = TooltipProvider;
    return mapped;
}

function tooltipModule(): Record<string, AnyComponent> | null {
    if (styledTooltip) return styledTooltip;
    syncLazyModules();
    const consider = (exp: unknown) => {
        if (styledTooltip || exp == null || typeof exp !== "object") return;
        const read = readStyledTooltip(exp as Record<string, unknown>);
        if (read) styledTooltip = read;
    };
    for (const [, exp] of getModuleCache()) consider(exp);
    if (styledTooltip) return styledTooltip;
    for (const id of Object.keys(search("desktopUi:"))) {
        consider(requireModule(Number(id)));
        if (styledTooltip) return styledTooltip;
    }
    return null;
}

interface FallbackOpenCtx {
    open: boolean;
    setOpen(open: boolean): void;
}

let fallbackTooltipContext: ReturnType<typeof React.createContext<FallbackOpenCtx | null>> | null = null;
function getFallbackTooltipContext() {
    if (!fallbackTooltipContext) fallbackTooltipContext = React.createContext<FallbackOpenCtx | null>(null);
    return fallbackTooltipContext;
}

const FallbackTooltip: AnyComponent = ({ children }: Record<string, any>) => {
    if (!createElement) return null;
    const [open, setOpen] = React.useState(false);
    const Ctx = getFallbackTooltipContext();
    return createElement(
        Ctx.Provider,
        { value: { open, setOpen } },
        createElement(
            "span",
            {
                className: "void-tooltip-wrap",
                onMouseEnter: () => setOpen(true),
                onMouseLeave: () => setOpen(false),
                onFocus: () => setOpen(true),
                onBlur: () => setOpen(false),
            },
            children,
        ),
    );
};

const FallbackTooltipTrigger: AnyComponent = ({ children }: Record<string, any>) => children ?? null;

const FallbackTooltipContent: AnyComponent = ({ side = "top", align = "center", className, children }: Record<string, any>) => {
    if (!createElement) return null;
    const ctx = React.useContext(getFallbackTooltipContext());
    if (!ctx?.open) return null;
    const cls = ["void-tooltip-content", className].filter(Boolean).join(" ");
    return createElement("div", { role: "tooltip", "data-side": side, "data-align": align, className: cls }, children);
};

const FALLBACK_TOOLTIP_PARTS: Record<string, AnyComponent> = {
    Tooltip: FallbackTooltip,
    TooltipTrigger: FallbackTooltipTrigger,
    TooltipContent: FallbackTooltipContent,
};

function tooltipPart<P = {}>(name: string): ComponentType<P> {
    return LazyComponent(name, () => {
        const found = tooltipModule()?.[name] ?? findExportedComponent(name);
        return isReactElementType(found) ? found : FALLBACK_TOOLTIP_PARTS[name];
    }) as unknown as ComponentType<P>;
}

export const Tooltip = tooltipPart<TooltipProps>("Tooltip");
export const TooltipTrigger = tooltipPart<TooltipTriggerProps>("TooltipTrigger");
export const TooltipContent = tooltipPart<TooltipContentProps>("TooltipContent");

function isReactElementType(v: unknown): v is AnyComponent {
    if (typeof v === "function" || typeof v === "string") return true;
    return typeof v === "object" && v !== null && "$$typeof" in v;
}

function lazyExportWithFallback<P = {}>(name: string, fallback: AnyComponent): ComponentType<P> {
    return LazyComponent(name, () => {
        const found = findExportedComponent(name);
        return isReactElementType(found) ? found : fallback;
    }) as unknown as ComponentType<P>;
}

const FallbackTextarea: AnyComponent = ({ className, style, ...rest }: Record<string, any>) =>
    createElement ? createElement("textarea", {
        ...rest,
        className,
        style: {
            width: "100%",
            minHeight: "4.5rem",
            padding: "0.5rem 0.75rem",
            borderRadius: "0.5rem",
            border: "1px solid var(--border-l2, rgb(255 255 255 / 0.16))",
            background: "var(--surface-l2, rgb(255 255 255 / 0.04))",
            color: "var(--fg-primary, inherit)",
            font: "inherit",
            resize: "vertical",
            ...style,
        },
    }) : null;

const FallbackBadge: AnyComponent = ({ className, style, variant, children, ...rest }: Record<string, any>) =>
    createElement ? createElement("span", {
        ...rest,
        className,
        style: {
            display: "inline-flex",
            alignItems: "center",
            padding: "0.125rem 0.5rem",
            borderRadius: "9999px",
            fontSize: "0.75rem",
            fontWeight: 500,
            lineHeight: 1.4,
            background: variant === "accent" ? "rgb(59 130 246 / 0.2)" : "var(--surface-l2, rgb(255 255 255 / 0.1))",
            color: "var(--fg-primary, inherit)",
            ...style,
        },
    }, children) : null;

const FallbackSpinner: AnyComponent = ({ className, style, size }: Record<string, any>) =>
    createElement ? createElement("span", {
        role: "status",
        "aria-label": "Loading",
        className,
        style: {
            display: "inline-block",
            width: size === "sm" ? "0.875rem" : "1.125rem",
            height: size === "sm" ? "0.875rem" : "1.125rem",
            borderRadius: "9999px",
            border: "2px solid currentColor",
            borderRightColor: "transparent",
            ...style,
        },
    }) : null;

const FallbackCard: AnyComponent = ({ className, style, variant, children, ...rest }: Record<string, any>) =>
    createElement ? createElement("div", {
        ...rest,
        className,
        style: {
            padding: "0.75rem 1rem",
            borderRadius: "0.75rem",
            border: "1px solid var(--border-l1, rgb(255 255 255 / 0.12))",
            background: variant === "ghost" ? "var(--surface-l2, rgb(255 255 255 / 0.04))" : "var(--surface-l1, transparent)",
            ...style,
        },
    }, children) : null;

const FallbackCheckbox: AnyComponent = ({ checked, defaultChecked, onCheckedChange, disabled, className, ...rest }: Record<string, any>) => {
    if (!createElement) return null;
    const [internal, setInternal] = React.useState(Boolean(defaultChecked));
    const isChecked = checked !== undefined ? Boolean(checked) : internal;
    const cls = ["void-checkbox", className].filter(Boolean).join(" ");
    return createElement(
        "button",
        {
            ...rest,
            type: "button",
            role: "checkbox",
            "aria-checked": isChecked,
            "data-state": isChecked ? "checked" : "unchecked",
            disabled,
            className: cls,
            onClick: (e: MouseEvent) => {
                rest.onClick?.(e);
                if (disabled) return;
                const next = !isChecked;
                if (checked === undefined) setInternal(next);
                onCheckedChange?.(next);
            },
        },
        isChecked
            ? createElement("svg", { width: 10, height: 10, viewBox: "0 0 12 12", fill: "none", "aria-hidden": "true" },
                createElement("path", { d: "M2.5 6.2L5 8.7L9.5 3.5", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" }))
            : null,
    );
};

export const Textarea = lazyExportWithFallback<TextareaProps>("Textarea", FallbackTextarea);
export const Checkbox = lazyExportWithFallback<CheckboxProps>("Checkbox", FallbackCheckbox);
export const Spinner = lazyExportWithFallback<SpinnerProps>("Spinner", FallbackSpinner);

let fallbackPopoverContext: ReturnType<typeof React.createContext<FallbackOpenCtx | null>> | null = null;
function getFallbackPopoverContext() {
    if (!fallbackPopoverContext) fallbackPopoverContext = React.createContext<FallbackOpenCtx | null>(null);
    return fallbackPopoverContext;
}

const FallbackPopover: AnyComponent = ({ open: controlledOpen, defaultOpen, onOpenChange, children }: Record<string, any>) => {
    if (!createElement) return null;
    const [internalOpen, setInternalOpen] = React.useState(Boolean(defaultOpen));
    const rootRef = React.useRef<HTMLSpanElement | null>(null);
    const open = controlledOpen !== undefined ? Boolean(controlledOpen) : internalOpen;
    const setOpen = (next: boolean) => {
        if (controlledOpen === undefined) setInternalOpen(next);
        onOpenChange?.(next);
    };
    React.useEffect(() => {
        if (!open) return;
        const onDocClick = (e: MouseEvent) => {
            if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
        };
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key === "Escape") setOpen(false);
        };
        document.addEventListener("mousedown", onDocClick, true);
        document.addEventListener("keydown", onKeyDown, true);
        return () => {
            document.removeEventListener("mousedown", onDocClick, true);
            document.removeEventListener("keydown", onKeyDown, true);
        };
    }, [open]);
    const Ctx = getFallbackPopoverContext();
    return createElement(
        Ctx.Provider,
        { value: { open, setOpen } },
        createElement("span", { ref: rootRef, className: "void-popover-wrap" }, children),
    );
};

const FallbackPopoverTrigger: AnyComponent = ({ children }: Record<string, any>) => {
    if (!createElement) return null;
    const ctx = React.useContext(getFallbackPopoverContext());
    return createElement("span", { onClick: () => ctx?.setOpen(!ctx.open) }, children);
};

const FallbackPopoverContent: AnyComponent = ({ side = "top", align = "center", className, children }: Record<string, any>) => {
    if (!createElement) return null;
    const ctx = React.useContext(getFallbackPopoverContext());
    if (!ctx?.open) return null;
    const cls = ["void-popover-content", className].filter(Boolean).join(" ");
    return createElement("div", { "data-side": side, "data-align": align, className: cls }, children);
};

const FALLBACK_POPOVER_PARTS: Record<string, AnyComponent> = {
    Popover: FallbackPopover,
    PopoverTrigger: FallbackPopoverTrigger,
    PopoverContent: FallbackPopoverContent,
};

function popoverPart<P = {}>(name: string): ComponentType<P> {
    return LazyComponent(name, () => {
        const found = findExportedComponent(name);
        return isReactElementType(found) ? found : FALLBACK_POPOVER_PARTS[name];
    }) as unknown as ComponentType<P>;
}

const Popover = popoverPart<PopoverProps>("Popover");
const PopoverTrigger = popoverPart<PopoverTriggerProps>("PopoverTrigger");
const PopoverContent = popoverPart<PopoverContentProps>("PopoverContent");

function buttonWithPopover({ popoverContent, popoverProps, popoverContentProps, children, ...rest }: ButtonWithPopoverProps) {
    if (!createElement) return null;
    return createElement(
        Popover,
        popoverProps,
        createElement(PopoverTrigger, { asChild: true }, createElement(Button, rest, children)),
        createElement(PopoverContent, popoverContentProps, popoverContent),
    );
}

export const ButtonWithPopover = buttonWithPopover as ComponentType<ButtonWithPopoverProps>;

export const Badge = lazyExportWithFallback<BadgeProps>("Badge", FallbackBadge);

const alertDialogLazy = createModuleLazy("AlertDialog", "AlertDialogContent", "AlertDialogAction");
export const AlertDialog = alertDialogLazy<AlertDialogProps>("AlertDialog");
export const AlertDialogContent = alertDialogLazy<AlertDialogContentProps>("AlertDialogContent");
export const AlertDialogHeader = alertDialogLazy<RadixSubProps>("AlertDialogHeader");
export const AlertDialogFooter = alertDialogLazy<RadixSubProps>("AlertDialogFooter");
export const AlertDialogTitle = alertDialogLazy<RadixSubProps>("AlertDialogTitle");
export const AlertDialogDescription = alertDialogLazy<RadixSubProps>("AlertDialogDescription");
export const AlertDialogAction = alertDialogLazy<RadixSubProps>("AlertDialogAction");
export const AlertDialogCancel = alertDialogLazy<RadixSubProps>("AlertDialogCancel");

export const SidebarComponents = findByPropsLazy("Sidebar", "SidebarContent", "SidebarProvider");
