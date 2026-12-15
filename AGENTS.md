# Void++

Follow `.rules`. Extra constraint for this fork:

## Channels

Three script identities, one data store. Do not enable two copies. Switch by disabling or deleting the old script first; settings survive because storage is shared. Do not add a channel suffix to `window.VoidPP`, IndexedDB `VoidPP`, `VoidPPSettings`, `voidpp-cookies`, or `queue-persist:v1`.

| Branch | Role | `@namespace` | `@environment` | Publish |
| --- | --- | --- | --- | --- |
| `dev` | Development line. Daily work lands here. | `https://github.com/0-V-linuxdo/VoidPP/dev` | Development | GitHub raw `…/dev/userscript/VoidPP.user.js`; branch README badge uses jsDelivr `@heads/dev`. |
| `voidpp-beta` | Published Beta / test. The install badge. Default branch. | `https://github.com/0-V-linuxdo/VoidPP/voidpp-beta` | Beta | GitHub raw `…/voidpp-beta/userscript/VoidPP.user.js` |
| `voidpp-stable` | Published Stable. Opt-in. | `https://github.com/0-V-linuxdo/VoidPP/voidpp-stable` | Production | GitHub raw `…/voidpp-stable/userscript/VoidPP.user.js`; branch README badge uses jsDelivr `@heads/voidpp-stable`. |

`bun run build` runs `node scripts/build.mjs` (Userscript++ build) and outputs the `dev` channel bundle to `userscript/VoidPP.user.js` using the version in `sites/grok/userscript.json`. `bun run build:dev` (`--dev`) is local only: sourcemaps, `.dev` plugins, and outputs to `dist/` so a local install does not replace the Beta record. Do not commit a `--dev` build. `bun run build:beta` (`--channel voidpp-beta`) and `bun run build:stable` (`--channel voidpp-stable`) target the Beta / Production channels respectively; do not commit those onto `dev`.

After a merge into `dev`, `voidpp-beta`, or `voidpp-stable`, run `bun run build` again on that branch before pushing. The userscript header is baked, so a merge can carry the other channel's header.

New changes go on `dev`. During development, push **only** `dev`. Do not push, cherry-pick, or merge onto `voidpp-beta` or `voidpp-stable` unless the user explicitly says to promote that channel. "脚本更新后,立即推github" means push `dev`. After that push, give the user the GitHub raw URL of the userscript just pushed. `[20260925.3]` BetterCanvas was pushed to both `dev` and `voidpp-beta`; that beta push was not requested. Promote to `voidpp-beta` only when the user asks to ship Beta, then to `voidpp-stable` only when the user asks to ship Stable. The `Void++` branch is retired — do not recreate or fast-forward it. `upstream-main` is the frozen upstream snapshot; do not treat it as a publish line. `bots-default-collapsed` is deleted; do not recreate it. The old branch name `voidpp` is retired; do not recreate it or point `@updateURL` at it.

Canonical **Beta auto-update** URL (both `@downloadURL` and `@updateURL` — GitHub raw, `max-age=300`):

`https://raw.githubusercontent.com/0-V-linuxdo/VoidPP/voidpp-beta/userscript/VoidPP.user.js`

Canonical **Beta click-to-install** URL (README badge — jsDelivr `@heads/voidpp-beta`, no `CSP: sandbox`):

`https://cdn.jsdelivr.net/gh/0-V-linuxdo/VoidPP@heads/voidpp-beta/userscript/VoidPP.user.js`

Development auto-update (click-to-install badge uses jsDelivr `@heads/dev`, not this raw URL):

`https://raw.githubusercontent.com/0-V-linuxdo/VoidPP/dev/userscript/VoidPP.user.js`

Stable auto-update (click-to-install badge uses jsDelivr `@heads/voidpp-stable`, not this raw URL):

`https://raw.githubusercontent.com/0-V-linuxdo/VoidPP/voidpp-stable/userscript/VoidPP.user.js`

`https://cdn.jsdelivr.net/gh/0-V-linuxdo/VoidPP@heads/voidpp-stable/userscript/VoidPP.user.js`

Do not point the README badge at `raw.githubusercontent.com`. That origin sends `Content-Security-Policy: sandbox`, so Chrome MV3 Tampermonkey never intercepts the `.user.js` navigation and the tab just dumps source. Do not use `main`, `voidpp`, `Void++`, `userscript/Void.user.js`, or jsDelivr `@voidpp` / `@voidpp-beta` without `heads/` (404). Tampermonkey auto-update follows whatever `@updateURL` is already baked into the installed copy; keep that on GitHub raw so a 7-day CDN cache cannot hide a VERSION_DATE bump.

Before any push to `dev`, `voidpp-beta`, or `voidpp-stable`:

1. Run `bun run build` on the branch you are pushing (not `--dev`, and pass `--channel voidpp-beta` / `--channel voidpp-stable` only when targeting that channel) so `userscript/VoidPP.user.js` is regenerated.
2. Commit that userscript with the matching source. Do not push source-only.
3. Confirm the userscript header:
   - `// @version` matches `version` in `sites/grok/userscript.json`. Tampermonkey/Violentmonkey only reads that header — bumping `sites/grok/userscript.json` alone leaves the bundle stale and Check for updates will not fire.
   - `@namespace` is `https://github.com/0-V-linuxdo/VoidPP/<channel>` for that branch (`dev`, `voidpp-beta`, or `voidpp-stable`).
   - `@environment` is Development on `dev`, Beta on `voidpp-beta`, Production on `voidpp-stable`.
   - `@downloadURL` and `@updateURL` are the GitHub raw URL of **that** branch, not the other channel.
4. The Install section in `README.md` and `README.zh.md` must name the branch you are pushing. Its badge points at that branch's jsDelivr `@heads/<branch>` URL, never at GitHub raw. After a merge, rewrite that section if it still describes another channel.
5. After a `voidpp-beta` push, purge jsDelivr for the Beta file only:
   `curl -s https://purge.jsdelivr.net/gh/0-V-linuxdo/VoidPP@heads/voidpp-beta/userscript/VoidPP.user.js`
6. After the push succeeds, reply with the GitHub raw link of that channel's userscript. Do not stop at the commit hash. `dev` is `https://raw.githubusercontent.com/0-V-linuxdo/VoidPP/dev/userscript/VoidPP.user.js`. Beta and Stable use the raw URLs listed above.
7. Then apply that update with Chrome DevTools and verify it on the Grok page in the user's Void++ tab group before saying the change is done. Do not ask the user to update or reload.

## Apply the update

The installed manager is Violentmonkey 2.49 (`jinjaccalgkegednnccohejagnlnfdag`, Chrome name 暴力猴). If `chrome-extension://jinjaccalgkegednnccohejagnlnfdag/options/index.html` is not already open, open it with `new_page`, run `CheckUpdate`, and close the temporary tab afterward so no leftover manager tabs remain. `chrome_devtools___list_extensions` is not implemented on this connector (`Tool list_extensions not found`). Read the list from `chrome://extensions`: `extensions-manager` shadow root → `extensions-item-list` shadow root → `extensions-item` (`#name`, `id`).

Do not open the GitHub raw `.user.js` in a tab. That response sends `Content-Security-Policy: sandbox`, so the install intercept never runs and the tab only shows source. The extension's own fetch is not subject to that CSP.

Open `chrome-extension://jinjaccalgkegednnccohejagnlnfdag/options/index.html` and evaluate there (extension page, so `chrome.runtime` exists):

```js
await chrome.runtime.sendMessage({ cmd: "CheckUpdate", data: {} })
```

Violentmonkey 2.49 `CheckUpdate` takes `{ ids?, force?, auto? }`. Omit `ids` to check every script. It writes a script only when `@version` is newer (`compareVersion`). Do not pass `force: true` — that re-downloads and re-saves every script that has an update URL, including ones that did not change. `{}` returns the number of scripts that actually updated. Void++ dev is the script whose `@namespace` is `https://github.com/0-V-linuxdo/VoidPP/dev`. If the count is 0, the installed `@version` is already equal or newer, or GitHub raw is still the old body — read the script back before reloading Grok.

Hard-reload only the Grok tab inside the Void++ tab group (the chat the user is in). Do not reload a different `grok.com` tab. `GM_info` is not on the page world; the running build is `window.VoidPP.plugins`. For the Connect Apps submenu, after reload the parent and children must use Grok's Glyph sprites (`plug` for Connect Apps / Connectors, `library` for Skills, `grok-bot` for Bots). Clicking Connectors, Skills, or Bots must set that pill's `aria-selected` to true. The Bots category row (All, Sales, …) is not those tabs.

Do not write `userscript/Void.user.js`. The hop is gone. Old Tampermonkey installs that already ate `[20260911.8]` or `[20260911.9]` follow `@updateURL` to `VoidPP.user.js`. Anyone still on a pre-hop `@updateURL` must reinstall from the canonical file. `[20260925.2]` moves the Beta identity from `…/voidpp` to `…/voidpp-beta`. That is a new script; the old branch does not update it in place.

Tampermonkey `@version` must stay plain numeric (`20260925.2`), never `[20260925.2]`. Bracketed versions parse as equal and Check for updates will not fire.

## Runtime ids

Canonical:

- `window.VoidPP` (`window.Void` stays the same object; do not drop the alias)
- IndexedDB `VoidPP` — read `Void` once, copy, delete the old database. Never write `Void` after `[20260912]`
- Settings key `VoidPPSettings` — read `VoidSettings` once, flush to the new key, delete the old key. Never write `VoidSettings` after `[20260912]`. GM is shared across every `@match` origin and is read before grok.com IndexedDB. A bag with no plugin keys is a miss — fall through to IDB. `save()` must not write `{plugins:{}}`, and must not write at all until `initSettings` calls `markReady()`. Preview frames skip `initSettings`, so they cannot flush. `[20260925.3]` let the `grokusercontent` preview iframe evaluate SettingsStore and `beforeunload`-flush an empty bag into GM.
- Preview iframe scrollbars: `bootstrapPreviewFrame` paints from `prefers-color-scheme` immediately, then HELLO. `replyFrame` always uses `"*"`. `frameCss` targets `*::-webkit-scrollbar`, not just `html,body`. Parent also sets `color-scheme` on Preview/grokusercontent iframes. The white H-bar on project file preview is the opaque `srcdoc` child (`allow-scripts` without `allow-same-origin`) inside `artifacts.grokusercontent.com`. `contentDocument` is blocked; prepend `frameCss` into `iframe.srcdoc` and watch the `srcdoc` attribute. Do not add `allow-same-origin`.
- `hideRightPanel` still blocks `source:"auto"` and `willRestoreRightPanelByIntent`. A manual open is `Toggle right pane` / `Hide pane` / `Toggle Right Panel`, Options / Settings / Files / Preview / Show files, a click inside an open pane, or a click in the sidebar Projects group (`New project` / `Projects options` / `Add project` / `All projects` / `Projects`). Do not treat every `menuitem` as manual. A click that is not one of those clears the 3s hold. `collapseCanvas` and `enforce` close only when the pane goes from closed to open, when the conversation id changes without that hold, or when `hideRightPanel` flips off to on. A later workspace tick must not close a pane the user already opened. A chat-row click is not manual — restore must still close the panel. `onSettingsChange` force-closes only when `hideRightPanel` flips off to on. A `themedScrollbar` change refreshes CSS and must not close a manual pane. Turning `hideRightPanel` off does not reopen the pane. Do not close every `sidePanelContent.type === "rightPanel"` write. Do not add `allow-same-origin` to preview iframes.
- Cookie bridge `voidpp-cookies`
- Settings tab ids `uspp_voidpp_*` (migrated from legacy `voidpp_*_tab` / nav group `voidpp`)

Do not rename:

- CSS / dataset prefix `void-`
- `@name Void++`. `@namespace` is the channel URL above, not the repo root.

## ConnectorsFlyout

`AvatarPluginsFlyout` (and `BetterAvatarPlugins` / `NoSidebarPlugins`) was renamed to `ConnectorsFlyout`. The settings bag, pin, star, known, and PluginsFlyout keys migrate 1:1. Do not fold this into BetterSidebar or PluginsFlyout. Do not delete it because Settings has Connect Apps.

The plugin-card glyph is Grok Glyph `plug` with the `size` PluginCard passes (px → Glyph `size/4`) and no class. Do not default `void-settings-menu-icon` on that icon. Apply `void-settings-menu-icon` only on the menu row.

The avatar row is a `DropdownMenuSub`, same chevron as Settings and Void++. Label is Connect Apps. Children are Connectors, Skills, and Bots (`connectors` / `skills` / `bots`). Parent and children use Grok Glyph `name` (`plug` / `library` / `grok-bot`), not a raw `<use href="#icon-xs-*">` (sprite sheet is lazy) and not hand-drawn puzzle / Skills geometry / `AiAgentsIcon`. Do not pass those marks through Grok's `Icon` (it strokes filled paths). Do not use the 1rem grid for the parent.

A click opens `PluginsSidebarDialog` on that tab. The dialog stores the tab in local `useState` (`localTabs: true`) and ignores the route. `_peekTab` seeds that state; `_applyTab` returns the pending id during render so the pill does not fall through to the first tab. React Compiler memoizes `PluginsDialogShell`'s page element on `localTabs` alone, so `_shellKey` folds the pending tab into that cache slot and the element `key`. `syncTabDom` clicks the pill whose text is Connectors, Skills, or Bots inside the tablist that contains all three — never by index, and never the Bots category row (All, Sales, …). `_clearPending` runs from that pill's `localTabs` handler so an in-dialog click is not forced back. Do not `replace({page:"skills-and-connectors"})` for this menu — that leaves the dialog. Do not add Marketplaces; that tab is behind `ENABLE_GROK_WEB_PLUGIN_MARKETPLACE` and was not in the three-tab row.

## CustomGreeting

Desktop home is `form[data-composer]`, not `.query-bar`. `/project/` is a project chat even when RoutingStore has no `workspaceId`. Live empty `p.is-empty::before` is already `position:absolute; float:none; height:24px`. Do not inject `min-height:1lh`, `height:auto`, or float/position overrides on focus. Overlay CSS is content-only (`content` / `white-space:nowrap` / clip / `--fg-secondary`). `CYCLING_SEL` is `:is(.query-bar, form[data-composer]) div.absolute.inset-0.pointer-events-none[aria-hidden=true]`. Skip paint while pointerdown-in-composer or the editor is focused; do not unregister an existing overlay on focus. Do not put `overflow-y:hidden` or `clip-path` on the home composer.

Query-bar empty placeholder is Tiptap `p.is-editor-empty::before { content: attr(data-placeholder) }`. Official `float` + `height:0` plus editor `overflow-y:auto` lets a long phrase wrap and show a scrollbar. Empty editor must stay one line with overlay `::before` `white-space:nowrap`, not editor `overflow-y:hidden`.

Do not `setAttribute("data-placeholder", …)`. Tiptap Placeholder `Decoration.node` rewrites that attr on every transaction (focus/selection). A DOM clamp flashes, then the full phrase returns; CSS `text-overflow:clip` then silently crops the tail with no ellipsis.

`text-overflow:ellipsis` + `nowrap` clips at the glyph, not the word (`do f...`). `ellipsis-word` never shipped. `word-break:keep-all` is a no-op under `nowrap`.

Correct path:

- `heroOnlyOutsideProject` (BOOLEAN, default true; a missing key counts as true). Outside a project (`!route.workspaceId`) only the home greeting changes. `_phrases()` returns null, so `_inputPlaceholder()` leaves Grok's value alone and `paintInput()` clears the overlay. Project chats ignore the switch and always replace the input.
- With the switch off, non-project chats use the same phrase list. `_inputPlaceholder()` replaces a string with the first phrase and an array with the full list, so Grok's 8s `CyclingPlaceholderOverlay` rotates custom phrases. That overlay is `div.absolute.inset-0.pointer-events-none[aria-hidden=true]` (`whitespace-nowrap`), a sibling of the textarea, not `.tiptap::before`. Do not `paintInput()` `list[0]` while it is mounted — that stacks the first phrase on the cycling line. A one-item list or a string stays a static placeholder; the Tiptap overlay may clamp that string. Imagine always returns the original value; do not feed Imagine into `_phrases()` / `_inputPlaceholder()`.
- Logged-in home passes `query-bar-placeholder.tip.*` (first item: "Switch to Build Mode to create apps") into QueryBar as an array. The old `whats-on-your-mind` patch no longer exists in the bundle. QueryBar still funnels the normal placeholder through `voice-connecting-placeholder` → `eF`. TextareaEditor drops the native `placeholder` when that array has length > 1 and mounts the cycling overlay instead. Feeding the custom list there is what put a second phrase under the overlay in [20260923.9].
- Logged-out home is `LoggedOutHomeComposer`: a `<textarea placeholder>` string, not Tiptap. Patch that `placeholder:` argument.
- The home title is `HeroHeading`'s `h1`, not `WdRefreshHeading`. Stamp `data-void-ph-hero` there. `className` is a string literal (`"text-center text-2xl …"`), not an identifier — the stamp must accept both, and `all: true` so a re-wrapped factory still gets it. Hero still paints from the stored phrase list and may wrap.
- `_phrases()` / `_inputPlaceholder()` keep the full phrase. Settings and the home Hero stay full text. Do not put a clamped string into `_phrases()` — resize and folder chips will not refresh the decoration.
- Measure the empty `p` (`clientWidth` of the `inset-inline:0` box) with a same-font, `white-space:nowrap` probe. A wrapping probe under-measures and the clamp bails out (`do for` with no `…`).
- `clampToWidth` drops whole trailing words and appends `…`. Do not cut inside a word.
- Paint the clamped string with `registerStyle("placeholderInput")` on the empty paragraph `::before { content:"…" !important }`, and set `.query-bar .tiptap::before { content:none }` in the same sheet so Grok's root-node placeholder cannot stack (`Askenot`). Do not paint it outside a project while `heroOnlyOutsideProject` is on, or while the cycling overlay is mounted. ResizeObserver plus `data-placeholder` / `class` mutations reschedule. Typing drops `is-editor-empty` and the overlay unregisters. Pages without a Tiptap editor skip the overlay; the QueryBar / LoggedOutHomeComposer patches cover those.
- Overlay and lock CSS only when the editor is wholly empty (`p.is-editor-empty` or `p.is-empty:only-child`). Tiptap `is-editor-empty` is the whole document; `is-empty` is this node. Official CSS for "placeholder only on an empty editor" is `p.is-editor-empty:first-child`. `p.is-empty:first-child` matches a blank first line after Enter (`1` on line two). Default `showOnlyCurrent` hangs `data-placeholder` on that node only after focus, so the overlay used to paint the phrase as `--fg-primary` body text. `::before` color is the official muted placeholder (`--fg-secondary`), not `--fg-primary`.
- Imagine (`page` starts with `imagine`, or pathname `/imagine`) uses `imaginePhrases` (short, one line) via the same overlay. Empty list keeps official `Type to imagine`. Do not feed Imagine into `_phrases()` / `_inputPlaceholder()`.

Do not touch ComposerOpacity, InputHistory, BetterCanvas, or real-input autosize for this.

## BetterQuotes

QuoteJump and QuoteSticky are one plugin. `jump.ts` scrolls; `sticky.ts` persists. `icon.ts` replaces the official composer quote chip's left text-block glyph with MessageSquareQuote while the plugin is on. Do not fold any of them into UserQuotes. Do not couple the icon swap to BetterQueue, the stop button, or the scroll math in `jump.ts`.

The in-message quote is `button[aria-label="Jump to quoted message"]` with class `group/quote`, a direct child of `#response-{childId}`. It is no longer wrapped by `[data-testid=user-message]`. Official click is `useScrollToResponse(sourceResponseId)`. Read `sourceResponseId` off the button fiber (the prop itself, or one object level, or `metadata.parentQuoteSource`), never the child `#response-*` id. If that source id exists, `preventDefault` and scroll `#response-{source}` with `pane.scrollTo` after hydrate. `useScrollToResponse` does not mount a virtual row. A quote with no `sourceResponseId` is not a button and has no `group/quote` class (`[20260926.21]`, host `response-6a0b9629`). `sentQuote` must still catch that short muted card inside `#response-*` (`whitespace-pre-wrap` plus `text-secondary` / `bg-surface`, or a flex row with an svg, height ≤ 160) when the host row's `parentQuotedText` matches. Do not require `[data-testid=user-message]`. Do not treat the message body as the card. `[20260926.22]` stamps `data-void-qj-preview` on that card only, and CSS sets `cursor: pointer` on the card and its children. Do not set it on `#response-*`. Do not wrap the card in a button. Do not use `ChatPageStore.quotedText` for a sent card. `propsId` only sees a top-level id and the UUID regex is unanchored, so `id="response-{child}"` must be stripped to the bare uuid and still must not be used as the source. An id is not the source unless visible text (not a jump button) contains the needle — `parentResponseId` is often the previous assistant turn, not the passage. Host pick uses the first 48 characters, else the longest line clip, over `clipLen / messageLen`. Score the visible body first, then the thought body. `0.08` only drops a long parent when a tighter mounted host exists — do not drop the only hit. A target after the citing child is not the source. Store text is `content.message`, then `content.query`, then `nodeToResponse`. Host pick still uses a 48-character clip. The highlight does not: match each `p` / `li` with whitespace and backticks stripped, and paint the whole block. A line clip that dies on a link or a `code` node must not drop the rest of the quote. Do not paint `td` / `th`. Do not paint a block shorter than 8 characters that is only a substring of a longer quote line. Scroll is not `ranges[0]`: group the painted blocks by a 240px vertical gap and scroll the first line of the longest cluster. If that line box is empty, scroll the message root with `getBoundingClientRect`, not `scrollIntoView`. `/project/` leaves `ResponseStore.byId` empty. Do not outline a host the needle missed.

Reverse (source → quotes) is a `.void-qj-back` badge on the source host, not a click on the message body. Selecting text there must still create a new quote. Anchor stays the `[20260926.16]` horizontal formula: `box.right - 28` on `#response-*`. `[20261010.12]` Do not track the badge with `position: fixed` and a scroll listener. A 40px scroll left the badge 40px behind the timestamp until the next frame, then it snapped. Scroll is composited; the `scroll` event is late. While it is following, parent it to the `#response-*` host (`position: relative`, overflow visible) and set `position: absolute` with `followOffset` (center on `.void-timestamp`, otherwise the first short line). That offset is `offsetTop` inside the host, not a viewport rect. It then moves on the same frame as the message. Reparent to `document.body` and use `position: fixed` only while `box.top + offset` is above the header stick. CSS anchor positioning does not work here: the message plane has a transform, and `top: max(19px, anchor(center))` computed to a stuck `19px`. Do not move it onto a prose box or clamp it to `window.innerWidth` — `[20260926.17]` and `[20260926.18]` did, and the official Jump card plus the avatar menu stayed dead. The glyph is MessageSquareQuote, built with `createElementNS` inside `jump.ts`. Do not `import` `icon.ts` from `jump.ts`. Do not `innerHTML`. `[20261010.9]` The resting badge has no outer ring. The circle was `box-shadow: inset 0 0 0 1px var(--fg-secondary)` on a 24px `border-radius: 999px` button, not part of the glyph. Resting `background` is `transparent` and that inset shadow is gone. Hover still uses `--button-ghost-hover`. `:focus-visible` still uses the accent ring. Keep the 24px hit target and `.void-qj-count`. A count above 1 is a `.void-qj-count` child, not a replacement of the icon. `onClick` stays the `.16` gate. `/project/` keeps messages in `MessageStore.conversations[cid].nodes`; `ResponseStore.byId` can be empty, so do not scan only that store. A backlink requires non-empty `parentQuotedText`. The source id is `metadata.parentQuoteSource.sourceResponseId`, else `parentResponseId` — never a bare thread `parentId` with an empty quote. Mounted jump buttons and a live composer (`quotePopupData.responseId`, else `quotedText` inside the source body) are the same index. One cite jumps; more than one opens `.void-qj-menu`. Scroll the citing card with `pane.scrollTo`, not `scrollIntoView`. Host the badge on `document.body`. React will delete a child of `#response-*`.

The transcript is `[data-testid=chat-transcript-scroller]` (`data-transcript-renderer=plane`). Rows are `absolute` + `translateY`. `scrollIntoView` on `#response-*` no-ops. Scroll with `getBoundingClientRect()` (includes the transform) and `pane.scrollTo(scrollTop + delta)`. Do not call `scrollIntoView` on a response root. Only `metadata.parentQuoteSource.sourceResponseId` is a hard source. `parentResponseId` is the previous turn — `[20260926.24]` child `6a0b9629` had an empty `sourceResponseId` and `parentResponseId` `e7ca918c`, a mounted thought card whose body does not contain the quote. Do not `land` that parent id when `blobScore` is 0, and do not add `.void-qj-hit` to a guessed `#response-*` when `findRanges` is empty. A mounted `#response-{sourceResponseId}` is not a guess — `[20260926.25]` child `17bea7f3` had hard `8a579136` already in the DOM (line 524px above mid) and `fits` still dropped it, so `preventDefault` left the official jump dead. Do not veto that hard id with `blobScore`. After `await`, re-read `#response-{id}` if the node disconnected. `[20260926.26]` `findRanges` missed the quote because Grok paints it in a `span`, not `p`/`li`, and `resolveNeedle` preferred store `parentQuotedText` over the button text. Official Jump needle is the button's visible text when it is ≥ 8 chars. `[20260926.27]` child needle `请圈 A / B / C。` lived inside an 82-character `p`; `blockFits` rejected it (`length <= line + 12`) and `CSS.highlights` stayed empty, so land painted `.void-qj-hit` on that paragraph. `clipRanges` searches raw text-node values (no `norm` remap) and paints only that sentence with `::highlight(void-qj)`. Do not outline the `p` or `#response-*` when the sentence range is missing. `[20260926.28]` one path: resolve (button text + `sourceResponseId`), mount that id without a `fits` veto, `clipRanges` on raw text, then paint. `[20260926.30]` one `pane.scrollTo` centers the sentence midline between the pane top and the query bar. A delta under 24px does not scroll. A box taller than that band pins its top. `[20260926.31]` a long `behavior:"smooth"` stops mid-way when the virtualizer writes `scrollTop`. If `|centerDelta|` is more than 1.2 viewports, jump with `behavior:"auto"`. After layout, if the pin is gone, instant-hop until `#response-{id}` is connected, then one smooth only when the remainder is at most 1.2 viewports. A hard id never falls through to `pickMessage`. Do not use `scrollIntoView`. Take over only when there is no button or the hard id is unmounted. Do not fall through to `parentResponseId` or `passageId` while a hard id exists. No range means scroll the card top and do not outline. `messageEls` reads `[id^='response-']` first; `user-message` / `assistant-message` are gone. Search the store for a non-citing message (`parentQuotedText` does not cover the needle), then instant-scroll until that row mounts. Do not treat a neighboring cite as the source.

Swap the official composer quote chip's leading glyph in place: same `<svg>`, MessageSquareQuote paths only. The official mark is the three-bar text block (horizontal `<line>`s or short `H` paths such as Lucide Menu). Do not treat an empty icon button or `line.length >= 2` as the dismiss X — `[20260923.23]` did, so `leadingSvg` skipped the bars and the chip stayed `≡`. The X is a crossing path or the right-hand glyph, never the leftmost bars. Watch `childList` and attribute `d`: React rewrites `d` on the same `<path>` nodes and a childList-only observer never repaints. Do not `display:none` the svg and do not insert a sibling — `[20260923.22]` collapsed the row and hid the X. The fallback `.void-qs-mark` uses the same svg. Imagine stays unpainted.

`quotedText` / `quotePopupData` are one global pair. There is no `quotedTextByConversationId`. Only drafts use `queryByConversationId`. After conversation hydrate the official composer does not remount a chip from `setQuotedText` plus a cloned popup. Persist UI is the fallback chip.

Snap (`saved` Map) dies only on explicit dismiss or `sendMessage` / `queueMessage` / `sendResponse` that carries a user body. Drop the snap before the host send returns, and keep a short `consumedUntil` so an empty `quotedText` cannot restore it. Do not `setQuotedText("")` or `setQuotePopupData(null)` on the Send pointerdown or composer Enter — Grok reads those fields when it builds the turn, and that read happens after pointerdown. Clear the store only after `sendMessage` / `queueMessage` / `sendResponse` returns. Do not require `parentQuotedText` on the payload — Grok may attach the quote from `ChatPageStore` and omit that field. A query-bar Send/Submit press and Enter in the composer (not Shift+Enter) drop the snap the same way, without clearing the store first. Do not `markConsumed` from `fetch` to `/rest/app-chat/conversations`. Nav draft-save POSTs the same shape (`message` / `text` / `fileAttachments` + `parentQuotedText`). During dest empty, `ownKey()` falls back to `lastKey` and that fetch would delete the outgoing chat's snap.

Remember as soon as `quotedText` is non-empty. Key is `conversationId`, or `pathCid` while the store id is still empty. Dest empty must still remember. Refusing remember is why the official chip looked fine until the first switch.

`destKey` for apply / `clearLive` is `conversationId` only. Do not fold in `optimisticConversationId`, path, or route agreement. Dest empty or path/store disagree: hide the chip, do not drop snap, do not `clearLive` (except a settled home with no path, route, or cid — then clear the live store so a blank composer does not keep the last quote). Path-first dest leaks the chip onto the next chat. Triple-source agreement plus `clearLive` on flicker drops the chip on switch-back.

Do not treat `lastText` as the only copy. After dest flips to B, lastText is wiped; the Map is source of truth. `stashOutgoing` after that wipe is a no-op.

Do not use `ownKey() = destKey() || lastKey` to drop snaps. During dest empty it points at the chat you just left.

Host the fallback as a sibling of `.query-bar` (form / composer shell / `document.body` overlay), never as a React child of the query bar. React remounts those children and deletes the node. Observer may re-paint only while dest has a snap.

`officialVisible` matching 12 chars inside `.query-bar` can hide the fallback when the draft editor still contains the quote snippet. Official chip will not be there after hydrate — do not treat that match as "chip already shown".

Do not wrap `setChatPageLoaded` to fight hydrate. That fought ModeSync. Restore on dest settle plus observer paint is enough.

Docked DevTools can collapse `innerHeight` and `visualViewport.height` to about 1px. Grok then `setState`s `quotedText` empty and calls `setConversationId` without going through `setQuotedText`. That frame is not navigation. While either height is under 80px, pin the snap, do not `clearLive`, and do not retarget `lastKey`. Restore when the viewport is tall again. A raw store subscription must remember a non-empty `quotedText`, because the setter wrapper never sees a `setState` write. `/project/` is not home: dest empty must not `clearLive` only because `pathCid()` is empty. Do not store the project id in `pathCid`. `officialVisible` must ignore the Tiptap editor and hidden nodes, or the fallback chip is removed while the official chip is already gone.

`[20261012.2]` Native "Add to chat" is the `absolute z-50 rounded-full` button on the response, not the composer chip and not `button[aria-label="Jump to quoted message"]`. Its click reads `eN.range` from the last render of that response (`eN = useChatPageStore(s => s.quotePopupData)`). The stored `range` is the live `getRangeAt(0)`, not a clone. A second selection on the same message writes a new `{range, responseId}` into the store, but that response does not re-render, so the button still quotes the first passage and the composer looks unchanged. On `pointerdown` of that button, remember the current selection. On `click` (document capture, before React), write that selection into the toolbar popup object the render closed over. Do not `preventDefault` the pointerdown — that can swallow the button click. Do not `preventDefault` / `stopPropagation` the click when the retarget lands. `jump` must ignore this button. A toolbar popup has `range.cloneRange`. Do not remember it as the composer snap, clone it before it is stored, and do not `scheduleRestore` when it is cleared. `setQuotedSource` is the native commit: remember that text, and do not let the toolbar dismiss put the previous snap back.

## BetterQueue

ModeSync and QueuePersist are one plugin. `mode.ts` captures each queued row's mode, paints the chip, and sends with that mode. `persist.ts` writes the same rows to IndexedDB key `queue-persist:v1` and replays them after refresh. Do not split them back into two plugins. Do not add a second `queueMessage` wrapper — `noteEnqueue` / `afterEnqueue` run inside the mode wrapper. Keep `Symbol.for("voidpp.modeSync.enqueueIntent")` and `Symbol.for("voidpp.modeSync.intent")`. Do not rename the IDB key or `.void-ms-*` classes.

Settings: `showQueueMode`, `stickyOnNavigate`, `persistAcrossRefresh`, all default on. First register migrates `plugins.ModeSync.enabled === false` onto the first two flags and `plugins.QueuePersist.enabled === false` onto `persistAcrossRefresh`, then deletes the old keys (and pin/star/known entries). Both old plugins explicitly off also turns BetterQueue off. Imagine stays skipped.

`qid` reads `queue_item_id` / `queueItemId`, then the same fields (and `.id`) on `.item`, then a top-level `.id` when the object is not a gateway envelope (`type` string). `idForRow` zips by index only when the row text matches that item (or the item text is still empty), and otherwise stamps `row:${body}`. A row must contain the Remove / Edit / Send now rail. Do not treat the header `span.line-clamp-2` ("Queued messages") as a row, and do not restore that `.line-clamp-2` fallback — `[20260923.25]` did, so the collapsed header grew a second chip. `aria-expanded="false"` paints nothing and strips chips inside the toggle. Keep `rail.before(chip)` on real rows. The chip menu marks the row, not the composer. Match `modeSlug` of `chip.dataset.mode` / `itemIntent` / `intent` / `liveIntent`, and also the chip `aria-label` / `title` against the choice label or `CATALOG`. Selected row is `.void-ms-qopt-on` with `aria-checked` and a check. Do not rely on `--fg-accent` alone — `[20260923.27]` did, so Build looked unselected.

After load, the chip must show the mode `gatewaySendMode` will send. "没被改过" means `userAdjustedSessionModeByConversationId[cid]` is empty (or equal to that conversation's `lastModel`): the chip may still say Heavy, but an untouched Build conversation (`lastModel` Build, or no `lastModel` yet while `buildTurnSent` / `preview-pane-build:` is set) sends Build. Sync the chip to that with `{source:"sync"}`. Do not copy a stale `modelMode` onto a new chat — a new chat sends `selectedModeId`, so write `modelMode` to match the chip. Do not `setSelectedModeId(..., {source:"user"})` just to make them match; that records a pick and changes what is sent.

At send, the visible chip wins. If that chip is not the already-acked `session.model`, `setSelectedModeId(chip, {source:"user"})` so Grok's lease emits a full `session.update`, then hold the `response.create` socket write until inbound `session.updated` has `session.model` equal to the chip. The lease sends through `session.send` / the connection socket, not `gatewayConnectionManager.send`, so wrapping only the manager does not delay the frame. Do not `followModelMode()` inside the send wrapper — that only rewrites the chip and leaves the old session. Do not treat mode fields on `response.create` as the model; that event has none. Do not craft a partial `{model}` `session.update` (it replaces the desired session and drops `x_grok`). Do not wait when `hasSession` is false or the ack is still unknown. A queue row still sends the mode recorded at enqueue, not the live chip.

Jump reads the chip text (including `.void-qs-chip`). It does not need the official chip. Click-to-line uses `Range.getClientRects()[0]` plus visual viewport mid-Y, not `scrollIntoView` on the message root.

Settings: `jumpToPassage` and `persistAcrossChats`, both default on. First register migrates `plugins.QuoteJump.enabled === false` and `plugins.QuoteSticky.enabled === false` onto those flags, then deletes the old keys (and pin/star entries) before orphan prune. Both old plugins explicitly off also turns BetterQuotes off.

Regression table:

- 22.15 path-first dest — leak onto the next chat
- 22.16 three-source dest + `clearLive` on disagree — loss on switch-back
- 22.17 store dest + dest empty refuses remember + fetch consume — loss on switch-back
- 22.18 `conversationId` dest, remember on any `quotedText`, no fetch consume, sibling host — persist without leak
- 25.13 DevTools viewport collapses to 1px and `setState` clears `quotedText` — loss on console toggle
- 26.9 send clears `quotedText`; 25.13 restore treated that as a hydrate gap — leftover chip after send
- 26.9 source → quote used `ResponseStore` only — no badge on `/project/` where `byId` is empty
- 26.9 `pickMessage` trusted `parentResponseId` — Jump outlined the previous turn when the passage lived on an older message
- 26.9 Send `pointerdown` cleared `quotedText` before Grok built the turn — official quote was not sent
- 26.10 numbered lines: quote text drops `1.` / `2.` while the passage keeps them, so the first 48 characters miss and Jump outlines the previous turn
- 26.11 newest-first + short line clips — Jump landed on a later turn that embedded the same quote
- 26.12 coverage floor `0.08` plus `preventDefault` — official Jump did nothing when the only hit was a long parent or an unmounted source
- 26.13 `findRange` returned the first 48-character clip inside one text node — a numbered quote lit only one middle line
- 26.14 line clips skipped a spaced intro and a `code` line — only list items 1 and 2 lit
- 26.15 `ranges[0]` was a 5-character table cell — Jump scrolled to the message top instead of the numbered passage
- 26.23 three cites of one passage — `pickMessage` landed on the nearer card while `#response-{source}` was unmounted
- 26.24 empty `sourceResponseId` — `parentResponseId` outlined the previous turn (`e7ca918c`) that did not contain the quote
- 26.25 mounted `sourceResponseId` — `fits` dropped `#response-8a579136` after `preventDefault`, so the official Jump did not scroll
- 26.26 official Jump outlined the tall source card and stayed put — `findRanges` skipped `span`, store needle was the last cite, land scrolled the host center
- 26.27 button text matched, but an 82-character `p` got `.void-qj-hit` and `CSS.highlights` stayed empty — `blockFits` dropped the sentence and `rangeCovering` never built a text `Range`
- 26.28 stacked vetoes (`fits`, `parentResponseId`, `passageId`, `preventDefault` on a mounted official Jump) — each patch broke another case
- 26.29 official Jump only highlighted — a sentence low in a tall card stayed below the viewport because `ownScroll` skipped the comfort-band check
- 26.30 two scrolls — official Jump then a comfort-band nudge, and `settleScroll` fired a second `scrollTo`
- 26.31 long `smooth` on a far mounted row — the virtualizer cancelled the animation and the scroll stopped mid-way
- 12.2 second native Add to chat reused the first selection — the response did not re-render, so `eN.range` was still the previous passage and the composer did not change

## Sources pill

`[20261011.8]` Do not add a SourceChips plugin, and do not restyle the chip with CSS. The circle is not a stylesheet. The sources pill component already has `flatIcons`. Multiple favicons take the other branch: `size-5` plus `overflow-hidden rounded-full bg-surface border border-border-l1`, and a `radial-gradient(circle 12px…)` mask. The pill itself is always `"rounded-full cursor-pointer"` and `"bg-surface-l1 border border-border-l1"`. Strip those three strings in the bundle (`all: true`; the module is duplicated). Leave the `size-4` image and the pill fill. Do not match other `rounded-full` controls.

## CompleteToast

Toast only when a chat finishes **off the page you are looking at**, and only if this page saw that turn go live. A reply you already watched must not toast after you leave. History that arrives already closed must not toast. `[20260927.1]` `maybeFinish` / `onStreamEnd` returned while `currentIds()` contained the cid and did not `markToasted`, then `finishClosed()` treated that same turn as new on the next `MessageStore` / `ResponseStore` tick. `[20261010.5]` `finishClosed` toasted any closed assistant that was not in `toasted` — search highlight (`loadPreviewResponses` → `appendResponses`) and a page change that hydrates a non-project chat both did that, and a later response id toasted again because a background `show` did not `watched.add`.

`settleWatching` writes every id for that turn (`responseId`, gateway `node.id`, `node.content.responseId`, `activeGeneration.assistantId` / `responseId`, and `streamedMessageId` while that cid is current) and adds the cid to `watched`. `finishClosed` never shows: a closed row is `watched.add` + `absorbFinish` only. Toast only from a cid leaving `live`, or from `streamEnd`, via `maybeFinish`. After that show, `watched.add(cid)` so a later id on the same turn is absorbed. `show` for a cid that already has a card updates the title and preview; it does not build a second card. Clear `watched` for an off-screen cid only when the live activity is a new turn: `queue.length > 0`, phase `sending`, or every live generation id is absent from `toasted`. Do not clear it when a live id was already absorbed (same-turn tail, `partial`, id swap on the same node). Do not toast from `ChatPageStore` / `RoutingStore` — those subscriptions only dismiss. `isCurrentToast` is `currentIds()` or `streamedMessageId`, never sticky `lastMessageId`. Do not key `toasted` on cid alone when a response id exists. Do not change ResponseNotification, BetterQueue, or BetterNavigator for this.

## MessageStars

The header list star docks left of chat More. Desktop More is `Conversation Actions` (`#icon-xs-ellipsis`); the panel control is `Toggle right pane` / `Hide pane`. `pickHeaderMore` matches those (and `More` / `更多` / 对话操作 / 会话操作). If that pair is in the top row, do not float the star on BetterNavigator ticks.

The message star is the rightmost control on the action bar. Do not absolutely position it, and do not drop it into the leading hover span when a version pager is present. `[20261010.13]` User rows are `[Edit / Copy span] [Previous message + n / n + Next message] [trailing hover span]`. The trailing span is empty and sits on the right. `placeBeside` used to pin `.void-stars-bubble` at the leading span's right edge (`position:absolute`, `left` = that edge). That box is the same 32×32 as `Previous message`, so the star covered the switcher. Put the star in the trailing span, in flow, so the order is Edit, Copy, pager, star. A row with no pager (assistant: Copy, Like, Dislike, Regenerate, More) keeps the star as the last child of that span. The trailing span already has `opacity-0` / `group-hover:opacity-100` / `[.last-response_&]:opacity-100`. Do not add `void-stars-bar` to make a containing block. Do not put `void-stars-rest` or copied `opacity-0` on the star. `[20261010.14]` The latest reply's bar is always shown by `[.last-response_&]:opacity-100`, not by hover. `void-stars-rest` set the star's own opacity to 0 with a 0.15s transition and toggled that class off `#response-*` `:hover`, so the star flashed while Copy, Like, and Regenerate stayed. The star is a child of that span. Inherit its opacity.
