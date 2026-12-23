// Relative imports only here: next.config.ts imports this file.

/** Deploy id outside a real Netlify deploy (next dev, a local or CI build). */
export const LOCAL_DEPLOY_ID = "local";

/** The deploy this code belongs to, inlined by next.config.ts in the server and the browser bundles. */
export const DEPLOY_ID: string = process.env.NEXT_PUBLIC_DEPLOY_ID ?? LOCAL_DEPLOY_ID;

/**
 * Id of the deploy being built, from Netlify's build variable DEPLOY_ID: unique per deploy, even
 * when the same commit is deployed again. Netlify CLI builds set it to "0": not a real deploy.
 */
export function resolveDeployId(raw: string | undefined): string {
    const id = raw?.trim() ?? "";
    return id === "" || id === "0" ? LOCAL_DEPLOY_ID : id;
}
