import { describe, expect, test } from "bun:test";
import { createSafeGrokRoot, isDocumentHydrated } from "./safe-root.js";

describe("createSafeGrokRoot", () => {
    test("calls client.createRoot immediately when document is already hydrated", () => {
        const doc = { __reactContainer$abc: {}, _reactListeningxyz: true };
        const rendered: unknown[] = [];
        let createCalls = 0;
        const client = {
            createRoot() {
                createCalls++;
                return {
                    render(node: unknown) { rendered.push(node); },
                    unmount() {},
                };
            },
        };

        expect(isDocumentHydrated(doc)).toBe(true);
        const root = createSafeGrokRoot(client, {}, { doc, pollMs: 5, maxWaitMs: 100 });
        root.render("v1");
        expect(createCalls).toBe(1);
        expect(rendered).toEqual(["v1"]);
    });

    test("defers client.createRoot until document has both __reactContainer$ and _reactListening", async () => {
        const doc: Record<string, unknown> = {};
        const rendered: unknown[] = [];
        let createCalls = 0;
        const client = {
            createRoot() {
                createCalls++;
                return {
                    render(node: unknown) { rendered.push(node); },
                    unmount() {},
                };
            },
        };

        const root = createSafeGrokRoot(client, {}, { doc, pollMs: 10, maxWaitMs: 500 });
        root.render("v1");
        root.render("v2");
        expect(createCalls).toBe(0);

        // Simulate Next.js hydrateRoot(document, ...)
        doc.__reactContainer$abc = {};
        expect(isDocumentHydrated(doc)).toBe(false);
        doc._reactListeningxyz = true;
        expect(isDocumentHydrated(doc)).toBe(true);

        await new Promise(r => setTimeout(r, 35));
        expect(createCalls).toBe(1);
        expect(rendered).toEqual(["v2"]);

        root.render("v3");
        expect(rendered).toEqual(["v2", "v3"]);
    });

    test("never calls client.createRoot if unmounted before hydration", async () => {
        const doc: Record<string, unknown> = {};
        let createCalls = 0;
        const client = {
            createRoot() {
                createCalls++;
                return { render() {}, unmount() {} };
            },
        };

        const root = createSafeGrokRoot(client, {}, { doc, pollMs: 10, maxWaitMs: 500 });
        root.render("v1");
        root.unmount();

        doc.__reactContainer$abc = {};
        doc._reactListeningxyz = true;
        await new Promise(r => setTimeout(r, 35));
        expect(createCalls).toBe(0);
    });
});
