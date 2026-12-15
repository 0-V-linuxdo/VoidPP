// @ts-nocheck
/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */
import type { ReactNode } from "react";
import { U } from "../../u.js";

export interface ModalProps {
    onClose(): void;
}

interface ModalOptions {
    modalKey?: string;
}

export function openModal(render: (props: ModalProps) => ReactNode, options?: ModalOptions): string {
    return U.openModal(render, options);
}
export function closeModal(key: string): void { return U.closeModal(key); }
