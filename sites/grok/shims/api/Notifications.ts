// @ts-nocheck
/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
import { U } from "../../u.js";

export const ToastType = Object.freeze({
    MESSAGE: 0,
    SUCCESS: 1,
    ERROR: 2,
    INFO: 3,
    WARNING: 4,
    LOADING: 5,
} as const);

export type ToastType = (typeof ToastType)[keyof typeof ToastType];

interface ToastOptions {
    duration?: number;
    id?: string | number;
    description?: string;
    action?: { label: string; onClick: () => void };
}

const NAMES = ["MESSAGE", "SUCCESS", "ERROR", "INFO", "WARNING", "LOADING"];

export function showToast(message: string, type: ToastType = ToastType.MESSAGE, options?: ToastOptions): string | number {
    const name = typeof type === "number" ? NAMES[type] : type;
    return U.showToast(message, name, options);
}
