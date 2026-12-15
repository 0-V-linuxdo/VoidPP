// @ts-nocheck
/*
 * Void++, a modification for grok.com
 * Copyright (c) 2026 Void++ Contributors
 * SPDX-License-Identifier: GPL-3.0-or-later
 */

export interface VoidPPEventMap {
    pluginToggle: void;
    pluginPin: void;
    pluginStar: void;
    reloadNeeded: void;
    streamEnd: { responseId: string };
}
