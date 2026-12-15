/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import type { SettingsDescriptionProps, SettingsRowProps, SettingsTitleProps, SwitchProps } from "@grok-types";
import { classes, classNameFactory } from "@utils/css";
import type { ComponentType } from "react";

import { Switch } from "./components";
import { React } from "./react";

const cl = classNameFactory("void-settings-");

export const SettingsTitle: ComponentType<SettingsTitleProps> = ({ children, className }) =>
    React.createElement("div", { className: classes(cl("title"), className) }, children);

export const SettingsDescription: ComponentType<SettingsDescriptionProps> = ({ children }) =>
    React.createElement("div", { className: cl("description") }, children);

export const SettingsRow: ComponentType<SettingsRowProps> = ({ children, action, hidden, className }) => {
    if (hidden) return null;
    return React.createElement(
        "div",
        { className: classes(cl("row"), className) },
        React.createElement("div", { className: cl("row-body") }, children),
        action ?? null,
    );
};

export const SettingsSwitch: ComponentType<SwitchProps> = props =>
    React.createElement(Switch, { size: "sm", ...props });
