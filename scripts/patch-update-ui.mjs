import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/**
 * Parse inline Markdown (`**bold**` and `` `code` ``) into plain tokens.
 * Never uses innerHTML; safe to render into React/Preact VNodes.
 */
export function parseInlineMarkdown(text) {
  const input = String(text ?? "");
  if (!input) return [];
  const tokens = [];
  const re = /`([^`\n]+)`|\*\*([^*\n]+)\*\*/g;
  let last = 0;
  let m;
  while ((m = re.exec(input)) !== null) {
    if (m.index > last) tokens.push({ type: "text", value: input.slice(last, m.index) });
    if (m[1] !== undefined) tokens.push({ type: "code", value: m[1] });
    else if (m[2] !== undefined) tokens.push({ type: "bold", value: m[2] });
    last = re.lastIndex;
  }
  if (last < input.length) tokens.push({ type: "text", value: input.slice(last) });
  return tokens;
}

/**
 * Resolve localized strings for the update notification toast based on active page/browser language.
 */
export function getUpdateUiStrings(lang) {
  const raw = String(
    lang ??
      (typeof document !== "undefined" && document.documentElement?.lang) ??
      (typeof navigator !== "undefined" && navigator.language) ??
      "en",
  ).trim();
  const zh = /^zh\b/i.test(raw);
  if (zh) {
    return {
      updatedTitle: (name) => `${name} 已更新`,
      updatedFrom: (from) => `已从 v${from} 更新。`,
      moreChanges: (n) => `另有 ${n} 项更新`,
      idleHint: "悬停可暂停",
      pausedHint: "已暂停自动关闭",
      viewDetails: "查看详情 →",
      changelogTitle: (from) => `v${from} 之后的更新内容`,
      closeLabel: "关闭",
    };
  }
  return {
    updatedTitle: (name) => `${name} updated`,
    updatedFrom: (from) => `Updated from v${from}.`,
    moreChanges: (n) => `+${n} more ${n === 1 ? "change" : "changes"}`,
    idleHint: "Hover to pause",
    pausedHint: "Auto-close paused",
    viewDetails: "View details →",
    changelogTitle: (from) => `What's new since v${from}`,
    closeLabel: "Close",
  };
}

const INLINE_MD_HELPER = `function renderInlineMd(text) {
    const s = String(text ?? "");
    if (!s) return "";
    const out = [];
    const re = /\`([^\`\\n]+)\`|\\*\\*([^*\\n]+)\\*\\*/g;
    let last = 0, m, idx = 0;
    while ((m = re.exec(s)) !== null) {
        if (m.index > last) out.push(s.slice(last, m.index));
        if (m[1] !== undefined) {
            const cls = m[1].length <= 22 ? "uspp-inline-code uspp-inline-code-nowrap" : "uspp-inline-code";
            out.push(h("code", { key: "c" + idx++, className: cls }, m[1]));
        } else if (m[2] !== undefined) {
            out.push(h("strong", { key: "b" + idx++, className: "uspp-inline-strong" }, m[2]));
        }
        last = re.lastIndex;
    }
    if (last < s.length) out.push(s.slice(last));
    return out.length ? out : s;
}`;

const UPDATE_I18N_HELPER = `function getUpdateUiStrings() {
    const raw = String(
        (typeof document !== "undefined" && document.documentElement && document.documentElement.lang) ||
        (typeof navigator !== "undefined" && navigator.language) ||
        "en"
    ).trim();
    if (/^zh\\b/i.test(raw)) {
        return {
            updatedTitle: name => \`\${name} 已更新\`,
            updatedFrom: from => \`已从 v\${from} 更新。\`,
            moreChanges: n => \`另有 \${n} 项更新\`,
            idleHint: "悬停可暂停",
            pausedHint: "已暂停自动关闭",
            viewDetails: "查看详情 →",
            changelogTitle: from => \`v\${from} 之后的更新内容\`,
        };
    }
    return {
        updatedTitle: name => \`\${name} updated\`,
        updatedFrom: from => \`Updated from v\${from}.\`,
        moreChanges: n => \`+\${n} more \${n === 1 ? "change" : "changes"}\`,
        idleHint: "Hover to pause",
        pausedHint: "Auto-close paused",
        viewDetails: "View details →",
        changelogTitle: from => \`What's new since v\${from}\`,
    };
}`;

const NOTIFY_JS_OLD = `export function notify(opts = {}) {
    const n = { id: ++seq, at: Date.now(), type: String(opts.type || "INFO").toUpperCase(), title: opts.title ?? SCRIPT_NAME, body: opts.body ?? "", icon: opts.icon, onClick: opts.onClick, plugin: opts.plugin };
    history.unshift(n);
    if (history.length > MAX_HISTORY) history.length = MAX_HISTORY;
    shown = [n, ...shown].slice(0, MAX_SHOWN);
    ensureRoot();
    emit();
    const close = () => { if (!shown.includes(n)) return; shown = shown.filter(x => x !== n); emit(); };
    const duration = opts.duration ?? 5000;
    if (duration > 0) setTimeout(close, duration);
    if (opts.system) sendSystem(n);
    return close;
}`;

const NOTIFY_JS_NEW = `export function notify(opts = {}) {
    const duration = opts.duration ?? 5000;
    const n = { id: ++seq, at: Date.now(), type: String(opts.type || "INFO").toUpperCase(), title: opts.title ?? SCRIPT_NAME, body: opts.body ?? "", icon: opts.icon, onClick: opts.onClick, plugin: opts.plugin, duration, remaining: duration, startedAt: 0, timer: null, paused: false };
    const close = () => {
        if (n.timer) { clearTimeout(n.timer); n.timer = null; }
        if (!shown.includes(n)) return;
        shown = shown.filter(x => x !== n);
        emit();
    };
    const startTimer = () => {
        if (n.remaining <= 0) { close(); return; }
        n.startedAt = Date.now();
        n.timer = setTimeout(close, n.remaining);
    };
    n.close = close;
    n.pause = () => {
        if (n.paused || !n.timer) return;
        clearTimeout(n.timer);
        n.timer = null;
        n.remaining = Math.max(0, n.remaining - (Date.now() - n.startedAt));
        n.paused = true;
        emit();
    };
    n.resume = () => {
        if (!n.paused) return;
        n.paused = false;
        startTimer();
        emit();
    };
    history.unshift(n);
    if (history.length > MAX_HISTORY) history.length = MAX_HISTORY;
    shown = [n, ...shown].slice(0, MAX_SHOWN);
    ensureRoot();
    emit();
    if (duration > 0) startTimer();
    if (opts.system) sendSystem(n);
    return close;
}`;

const NOTIFY_HOST_OLD = `function NotifyHost() {
    useSubscription(subscribeNotifications);
    if (!shown.length) return null;
    return h("div", { className: "uspp-notify-stack" }, shown.map(n => h("div", {
        key: n.id, className: "uspp-notify", "data-type": n.type, role: "status", "data-clickable": n.onClick ? "" : undefined,
        onClick: () => { if (!n.onClick) return; try { n.onClick(); } catch (e) { logger.error("通知点击处理出错", e); } shown = shown.filter(x => x !== n); emit(); },
    },
    n.icon && h("div", { className: "uspp-notify-icon" }, typeof n.icon === "function" ? h(n.icon, { size: 5 }) : n.icon),
    h("div", { className: "uspp-notify-text" },
        h("div", { className: "uspp-notify-title" }, n.title),
        n.body && h("div", { className: "uspp-notify-body" }, n.body)),
    h("button", { type: "button", className: "uspp-btn uspp-btn-icon", "aria-label": "Close", onClick: e => { e.stopPropagation(); shown = shown.filter(x => x !== n); emit(); } }, h(CloseIcon, { size: 4 })))));
}`;

const NOTIFY_HOST_NEW = `function NotifyHost() {
    useSubscription(subscribeNotifications);
    if (!shown.length) return null;
    const isZh = typeof document !== "undefined" && /^zh\\b/i.test(String(document.documentElement?.lang || navigator?.language || ""));
    return h("div", { className: "uspp-notify-stack" }, shown.map(n => h("div", {
        key: n.id, className: "uspp-notify", "data-type": n.type, role: "status",
        "data-clickable": n.onClick ? "" : undefined,
        "data-paused": n.paused ? "" : undefined,
        onMouseEnter: n.pause,
        onMouseLeave: n.resume,
        onClick: () => { if (!n.onClick) return; try { n.onClick(); } catch (e) { logger.error("通知点击处理出错", e); } n.close ? n.close() : (shown = shown.filter(x => x !== n), emit()); },
    },
    h("div", { className: "uspp-notify-head" },
        n.icon && h("div", { className: "uspp-notify-icon" }, typeof n.icon === "function" ? h(n.icon, { size: 5 }) : n.icon),
        h("div", { className: "uspp-notify-title" }, n.title),
        h("button", { type: "button", className: "uspp-btn uspp-btn-icon uspp-notify-close", "aria-label": isZh ? "关闭" : "Close", onClick: e => { e.stopPropagation(); n.close ? n.close() : (shown = shown.filter(x => x !== n), emit()); } }, h(CloseIcon, { size: 3.5 }))),
    n.body && h("div", { className: "uspp-notify-body" }, n.body),
    n.duration > 0 && h("div", { className: "uspp-notify-progress", style: { animationDuration: \`\${n.duration}ms\` } }))));
}`;

export function patchNotifyJs(src) {
  if (!src.includes(NOTIFY_JS_OLD)) {
    throw new Error("USPP core/ui/notify.js missing notify() anchor");
  }
  if (!src.includes(NOTIFY_HOST_OLD)) {
    throw new Error("USPP core/ui/notify.js missing NotifyHost() anchor");
  }
  return src.replace(NOTIFY_JS_OLD, NOTIFY_JS_NEW).replace(NOTIFY_HOST_OLD, NOTIFY_HOST_NEW);
}

const SETTINGS_AFTER_START_OLD = `function afterStart() {
    const changed = noteRunningVersion();
    if (changed) notify({
        title: \`\${SCRIPT_NAME} updated to v\${changed.to}\`,
        body: changed.entries.length ? \`\${changed.entries.flatMap(e => e.notes).slice(0, 2).join(" · ")}\${changed.entries.flatMap(e => e.notes).length > 2 ? " …" : ""} — click for details.\` : \`Updated from v\${changed.from}.\`,
        type: "success", duration: 12000,
        onClick: changed.entries.length ? () => openChangelog({ entries: changed.entries, title: \`What's new since v\${changed.from}\` }) : undefined,
    });
    maybeAutoCheck(announceUpdate).catch(() => { });
}`;

const SETTINGS_AFTER_START_NEW = `${INLINE_MD_HELPER}

${UPDATE_I18N_HELPER}

function buildUpdateBody(changed, t) {
    const notes = changed.entries.flatMap(e => e.notes);
    if (!notes.length) return t.updatedFrom(changed.from);
    const shown = notes.slice(0, 2);
    const rest = notes.length - shown.length;
    return h("div", { className: "uspp-update-body" },
        shown.length === 1
            ? h("p", { className: "uspp-update-summary" }, renderInlineMd(shown[0]))
            : h("ul", { className: "uspp-update-notes" }, shown.map((n, i) => h("li", { key: i }, renderInlineMd(n)))),
        rest > 0 && h("div", { className: "uspp-update-more" }, t.moreChanges(rest)),
        h("div", { className: "uspp-update-cta" },
            h("span", { className: "uspp-update-status" },
                h("span", { className: "uspp-update-hint-idle" }, t.idleHint),
                h("span", { className: "uspp-update-hint-paused" }, t.pausedHint)),
            h("span", { className: "uspp-update-link" }, t.viewDetails)));
}

let afterStartRan = false;
const UPDATE_SHOWN_KEY = "voidpp:updateToastShown";

function claimUpdateToast(version) {
    const v = String(version ?? "");
    if (!v) return false;
    try {
        if (localStorage.getItem(UPDATE_SHOWN_KEY) === v) return false;
        localStorage.setItem(UPDATE_SHOWN_KEY, v);
    } catch { /* ignore storage errors */ }
    return true;
}

function afterStart() {
    if (afterStartRan) return;
    afterStartRan = true;
    const changed = noteRunningVersion();
    if (changed && claimUpdateToast(changed.to)) {
        const t = getUpdateUiStrings();
        const verLabel = changed.from ? \`v\${changed.from} → v\${changed.to}\` : \`v\${changed.to}\`;
        notify({
            title: h("span", { className: "uspp-update-head" },
                h("span", { className: "uspp-update-dot", "aria-hidden": "true" }),
                h("span", null, t.updatedTitle(SCRIPT_NAME)),
                h("span", { className: "uspp-update-ver" }, verLabel)),
            body: buildUpdateBody(changed, t),
            type: "success", duration: 12000,
            onClick: changed.entries.length ? () => openChangelog({ entries: changed.entries, title: t.changelogTitle(changed.from) }) : undefined,
        });
    }
    maybeAutoCheck(announceUpdate).catch(() => { });
}`;

export function patchSettingsIndex(src) {
  let out = src;
  if (!out.includes('from "../ui/react.js"')) {
    const anchor = 'import { notify } from "../ui/notify.js";';
    if (!out.includes(anchor)) throw new Error("USPP core/settings/index.js missing notify import anchor");
    out = out.replace(anchor, `${anchor}\nimport { h } from "../ui/react.js";`);
  }
  if (!out.includes(SETTINGS_AFTER_START_OLD)) {
    throw new Error("USPP core/settings/index.js missing afterStart update notify block");
  }
  return out.replace(SETTINGS_AFTER_START_OLD, SETTINGS_AFTER_START_NEW);
}

const UPDATES_TAB_OLD = `        e.notes.length > 0 && h("ul", { className: "uspp-changelog-notes" }, e.notes.map((n, i) => h("li", { key: i }, n))))));`;
const UPDATES_TAB_NEW = `        e.notes.length > 0 && h("ul", { className: "uspp-changelog-notes" }, e.notes.map((n, i) => h("li", { key: i }, renderInlineMd(n)))))));`;

export function patchUpdatesTab(src) {
  if (!src.includes(UPDATES_TAB_OLD)) {
    throw new Error("USPP core/settings/UpdatesTab.js missing ChangelogList notes anchor");
  }
  const anchor = "const when = t =>";
  if (!src.includes(anchor)) {
    throw new Error("USPP core/settings/UpdatesTab.js missing helper anchor");
  }
  return src
    .replace(anchor, `${INLINE_MD_HELPER}\n\n${anchor}`)
    .replace(UPDATES_TAB_OLD, UPDATES_TAB_NEW);
}

const LIGHT_TOKEN_OLD = `--uspp-button-ghost-hover:rgb(0 0 0 / .06);`;
const LIGHT_TOKEN_NEW = `--uspp-button-ghost-hover:rgb(0 0 0 / .06);--uspp-accent:#1a73e8;`;
const DARK_TOKEN_OLD = `--uspp-button-ghost-hover:rgb(255 255 255 / .08);`;
const DARK_TOKEN_NEW = `--uspp-button-ghost-hover:rgb(255 255 255 / .08);--uspp-accent:#8ab4f8;`;

const STYLES_OLD = `.uspp-notify-stack { position: fixed; right: 16px; bottom: 16px; z-index: 2147483600; display: flex; flex-direction: column; gap: 8px; width: min(360px, calc(100vw - 32px)); pointer-events: none; }
.uspp-notify { display: flex; align-items: flex-start; gap: 10px; padding: 10px 8px 10px 14px; border-radius: 14px; background: var(--uspp-surface-l2); color: var(--uspp-fg-primary); border: 1px solid var(--uspp-border-l2); box-shadow: 0 8px 32px rgb(0 0 0 / .3); font-size: 14px; pointer-events: auto; animation: uspp-fade .12s ease-out; }
.uspp-notify[data-clickable] { cursor: pointer; }
.uspp-notify[data-type="ERROR"] { border-color: var(--uspp-fg-danger); }
.uspp-notify-text { flex: 1; min-width: 0; }
.uspp-notify-title { font-weight: 600; }
.uspp-notify-body { color: var(--uspp-fg-secondary); font-size: 13px; margin-top: 2px; word-break: break-word; }`;

const STYLES_NEW = `.uspp-notify-stack { position: fixed; right: 16px; bottom: 16px; z-index: 2147483600; display: flex; flex-direction: column; gap: 8px; width: min(384px, calc(100vw - 32px)); pointer-events: none; }
.uspp-notify { position: relative; overflow: hidden; display: flex; flex-direction: column; gap: 8px; padding: 14px 16px 12px; border-radius: 16px; background: var(--uspp-surface-l2); color: var(--uspp-fg-primary); border: 1px solid var(--uspp-border-l2); box-shadow: 0 10px 32px rgb(0 0 0 / .32); font-size: 14px; line-height: 1.45; pointer-events: auto; animation: uspp-fade .12s ease-out; transition: border-color .15s, background .15s; }
.uspp-notify[data-clickable] { cursor: pointer; }
.uspp-notify[data-clickable]:hover { border-color: var(--uspp-ring); }
.uspp-notify[data-type="ERROR"] { border-color: var(--uspp-fg-danger); }
.uspp-notify-head { display: flex; align-items: center; gap: 10px; }
.uspp-notify-icon { flex: none; display: inline-flex; align-items: center; }
.uspp-notify-title { flex: 1; min-width: 0; font-weight: 600; line-height: 1.35; }
.uspp-notify-close { width: 24px; height: 24px; flex: none; margin: -2px -4px -2px 0; border-radius: 9999px; }
.uspp-notify-body { color: var(--uspp-fg-secondary); font-size: 13px; line-height: 1.55; overflow-wrap: break-word; }
.uspp-notify-progress { position: absolute; left: 0; right: 0; bottom: 0; height: 2px; background: var(--uspp-accent); opacity: .7; transform-origin: left center; animation: uspp-countdown linear forwards; pointer-events: none; }
.uspp-notify[data-paused] .uspp-notify-progress { animation-play-state: paused; opacity: .35; }
@keyframes uspp-countdown { from { transform: scaleX(1); } to { transform: scaleX(0); } }
.uspp-update-head { display: inline-flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.uspp-update-dot { width: 8px; height: 8px; border-radius: 50%; background: #22c55e; flex: none; box-shadow: 0 0 0 3px rgb(34 197 94 / .18); }
.uspp-update-ver { display: inline-flex; align-items: center; padding: 1px 8px; border-radius: 9999px; background: var(--uspp-surface-l3); color: var(--uspp-fg-primary); font: 600 11px/1.6 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; letter-spacing: .01em; }
.uspp-update-body { display: flex; flex-direction: column; gap: 10px; }
.uspp-update-summary { margin: 0; display: -webkit-box; -webkit-line-clamp: 3; -webkit-box-orient: vertical; overflow: hidden; }
.uspp-update-notes { margin: 0; padding: 0; list-style: none; display: flex; flex-direction: column; gap: 6px; }
.uspp-update-notes li { position: relative; padding-left: 12px; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.uspp-update-notes li::before { content: ""; position: absolute; left: 0; top: 8px; width: 4px; height: 4px; border-radius: 50%; background: var(--uspp-fg-tertiary); }
.uspp-update-more { font-size: 12px; color: var(--uspp-fg-tertiary); }
.uspp-update-cta { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding-top: 9px; border-top: 1px solid var(--uspp-border-l1); font-size: 12px; }
.uspp-update-status { color: var(--uspp-fg-tertiary); }
.uspp-update-hint-paused { display: none; }
.uspp-notify[data-paused] .uspp-update-hint-idle { display: none; }
.uspp-notify[data-paused] .uspp-update-hint-paused { display: inline; }
.uspp-update-link { color: var(--uspp-accent); font-weight: 500; }
.uspp-inline-strong { font-weight: 600; color: var(--uspp-fg-primary); }
.uspp-inline-code { padding: 1px 5px; border-radius: 5px; background: var(--uspp-surface-l3); color: var(--uspp-fg-primary); font: 12px/1.35 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; overflow-wrap: anywhere; -webkit-box-decoration-break: clone; box-decoration-break: clone; }
.uspp-inline-code-nowrap { white-space: nowrap; }`;

const CHANGELOG_CSS_OLD = `.uspp-changelog-notes { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 4px; }`;
const CHANGELOG_CSS_NEW = `.uspp-changelog-notes { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 6px; line-height: 1.5; color: var(--uspp-fg-secondary); }`;

export function patchStylesCss(src) {
  if (!src.includes(LIGHT_TOKEN_OLD) || !src.includes(DARK_TOKEN_OLD)) {
    throw new Error("USPP core/ui/styles.css.js missing theme token anchors");
  }
  if (!src.includes(STYLES_OLD)) {
    throw new Error("USPP core/ui/styles.css.js missing notify styles anchor");
  }
  if (!src.includes(CHANGELOG_CSS_OLD)) {
    throw new Error("USPP core/ui/styles.css.js missing changelog styles anchor");
  }
  return src
    .replace(LIGHT_TOKEN_OLD, LIGHT_TOKEN_NEW)
    .replace(DARK_TOKEN_OLD, DARK_TOKEN_NEW)
    .replace(STYLES_OLD, STYLES_NEW)
    .replace(CHANGELOG_CSS_OLD, CHANGELOG_CSS_NEW);
}

export function applyUpdateUiPatches(usppDir) {
  const files = [
    [join(usppDir, "core/ui/notify.js"), patchNotifyJs],
    [join(usppDir, "core/settings/index.js"), patchSettingsIndex],
    [join(usppDir, "core/settings/UpdatesTab.js"), patchUpdatesTab],
    [join(usppDir, "core/ui/styles.css.js"), patchStylesCss],
  ];
  for (const [file, fn] of files) {
    writeFileSync(file, fn(readFileSync(file, "utf8")));
  }
}
