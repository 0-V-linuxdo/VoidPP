const DOC_HYDRATE_MAX_WAIT_MS = 10000;
const DOC_HYDRATE_POLL_MS = 50;

export function isDocumentHydrated(doc = typeof document !== "undefined" ? document : null) {
    if (!doc) return false;
    let hasContainer = false;
    let hasListening = false;
    for (const key of Object.keys(doc)) {
        if (key.startsWith("__reactContainer$")) hasContainer = true;
        else if (key.startsWith("_reactListening")) hasListening = true;
        if (hasContainer && hasListening) return true;
    }
    return false;
}

// React 19's listenToAllSupportedEvents(el) marks el.ownerDocument._reactListening* = true
// while attaching only "selectionchange" to document. If Void++ calls Grok's ReactDOMClient.createRoot(el)
// before Next.js calls hydrateRoot(document, ...), React skips attaching click/pointer/key listeners
// to document and breaks every React event handler on Grok. Defer createRoot until document is hydrated.
export function createSafeGrokRoot(
    client,
    el,
    { doc = typeof document !== "undefined" ? document : null, maxWaitMs = DOC_HYDRATE_MAX_WAIT_MS, pollMs = DOC_HYDRATE_POLL_MS } = {},
) {
    if (isDocumentHydrated(doc)) return client.createRoot(el);

    let realRoot = null;
    let unmounted = false;
    let hasPending = false;
    let pendingNode = null;
    let timer = 0;
    const startedAt = Date.now();

    const flush = () => {
        if (unmounted || realRoot) return;
        if (!isDocumentHydrated(doc) && Date.now() - startedAt < maxWaitMs) {
            timer = setTimeout(flush, pollMs);
            return;
        }
        timer = 0;
        realRoot = client.createRoot(el);
        if (hasPending) realRoot.render(pendingNode);
    };

    timer = setTimeout(flush, pollMs);

    return {
        render(node) {
            if (unmounted) return;
            if (realRoot) {
                realRoot.render(node);
                return;
            }
            hasPending = true;
            pendingNode = node;
            if (isDocumentHydrated(doc)) {
                if (timer) {
                    clearTimeout(timer);
                    timer = 0;
                }
                flush();
            }
        },
        unmount() {
            unmounted = true;
            if (timer) {
                clearTimeout(timer);
                timer = 0;
            }
            hasPending = false;
            pendingNode = null;
            if (realRoot) {
                const r = realRoot;
                realRoot = null;
                r.unmount();
            }
        },
    };
}
