/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

import "./ConfirmDialog.css";

import { Button } from "@turbopack/common/components";
import { React, useEffect } from "@turbopack/common/react";
import type { ReactNode } from "react";

export interface ConfirmDialogProps {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	title: string;
	description: string | ReactNode;
	confirmText?: string;
	cancelText?: string;
	danger?: boolean;
	onConfirm: () => void;
}

export function ConfirmDialog({ open, onOpenChange, title, description, confirmText = "Confirm", cancelText = "Cancel", danger, onConfirm }: ConfirmDialogProps) {
	useEffect(() => {
		if (!open) return;
		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key !== "Escape") return;
			e.preventDefault();
			e.stopPropagation();
			onOpenChange(false);
		};
		document.addEventListener("keydown", onKeyDown, true);
		return () => document.removeEventListener("keydown", onKeyDown, true);
	}, [open, onOpenChange]);

	if (!open) return null;

	return (
		<div
			className="void-confirm-backdrop"
			onClick={() => onOpenChange(false)}
		>
			<div
				role="alertdialog"
				aria-modal="true"
				className="void-confirm-dialog"
				onClick={e => e.stopPropagation()}
			>
				<div className="void-confirm-header">
					<h2 className="void-confirm-title">{title}</h2>
					<div className="void-confirm-description">{description}</div>
				</div>
				<div className="void-confirm-footer">
					<Button variant="secondary" size="sm" onClick={() => onOpenChange(false)}>
						{cancelText}
					</Button>
					<Button
						variant={danger ? "danger" : "primary"}
						size="sm"
						onClick={() => {
							onOpenChange(false);
							onConfirm();
						}}
					>
						{confirmText}
					</Button>
				</div>
			</div>
		</div>
	);
}
