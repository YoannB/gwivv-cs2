import { LOCAL_DEPLOY_ID, resolveDeployId } from "@/lib/deploy-id";
import { describe, expect, it } from "vitest";

describe("resolveDeployId", () => {
    it("keeps the Netlify deploy id, trimmed", () => {
        expect(resolveDeployId(" 6b2adef63af59da92cccaa0e ")).toBe("6b2adef63af59da92cccaa0e");
    });
    it.each([[undefined], [""], ["  "], ["0"]])("no real deploy (%j) => local", (raw) => {
        expect(resolveDeployId(raw)).toBe(LOCAL_DEPLOY_ID);
    });
});
