/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "../shared.css";

import { Button } from "@components";
import { Cross2Icon } from "@components/icons";
import { React, useEffect } from "@turbopack/common/react";
import { classes } from "@utils/css";
import type { ReactNode } from "react";

type DialogSize = "sm" | "md" | "lg";

export function VoidPPDialogShell({ title, subtitle, onClose, children, size = "md", nested }: {
    title: ReactNode;
    subtitle?: string;
    onClose(): void;
    children: ReactNode;
    size?: DialogSize;
    nested?: boolean;
}) {
    useEffect(() => {
        const onKeyDown = (e: KeyboardEvent) => {
            if (e.key !== "Escape") return;
            e.preventDefault();
            e.stopPropagation();
            onClose();
        };
        document.addEventListener("keydown", onKeyDown, true);
        return () => document.removeEventListener("keydown", onKeyDown, true);
    }, [onClose]);

    return (
        <div
            role="dialog"
            aria-modal="true"
            className={classes("void-dialog-content", `void-dialog-content-${size}`, nested && "void-dialog-nested")}
            onClick={e => e.stopPropagation()}
        >
            <Button
                variant="tertiary"
                size="sm"
                shape="square"
                aria-label="Close"
                className="void-dialog-close"
                onClick={onClose}
            >
                <Cross2Icon />
            </Button>
            <div className="void-dialog-header">
                <h2 className="void-dialog-title">{title}</h2>
                {subtitle && <p className="void-dialog-subtitle">{subtitle}</p>}
            </div>
            {children}
        </div>
    );
}
