// The anti-flash boot script injected by app/layout.tsx (next/script beforeInteractive): it sets
// data-theme + has-consent + lang before hydration (see docs/architecture.md → Boot-script placement).
//
// It also marks <html> with `js` first (JavaScript runs: the splash may show, JS-only controls are
// offered; without JS neither happens), and, when the splash is enabled, arms its safety net: after
// `maxMs` it adds `splash-timeout` on <html>, which fades the splash out even if hydration has not
// happened (docs/seo-layout.md → Pre-hydration splash). Both classes live on <html>, never on the
// React-owned splash node (a pre-hydration change there would be a hydration mismatch).
//
// It resolves the theme mode exactly like lib/store.ts hydrateClient does, so the value painted
// before hydration is the value React lands on after it (docs/react-effects.md → Theme persistence):
// localStorage first, JSON-decoded (writeLS stores `"dark"`, quotes included), then the theme
// cookie (URI-encoded by setCookie); "light"/"dark" win, anything else follows the system.
// Keys come from lib/storage.ts and lib/cookies.ts: one declaration, no literal copy here.
//
// Before anything else, in its own try/catch, it removes the comment nodes and whitespace-only text
// nodes that are direct children of <head>. React and Next never render those in <head> (their
// `<!--$-->` markers live in <body>), so only host-injected markup matches: production
// `*.netlify.app` inserts a promotional comment and line breaks after <meta charSet>, which fails
// hydration (#418) and makes React discard the server HTML (docs/architecture.md → Boot-script
// placement). Elements are never touched.
import { COOKIE_CONSENT, COOKIE_THEME } from "./cookies";
import type { SplashConfig } from "./splash";
import { LS_THEME_MODE } from "./storage";

/** On <html> once the boot script ran: JavaScript is on. */
export const JS_CLASS = "js";
/** On <html> once SPLASH.maxMs has passed: the splash fades out, hydrated or not. */
export const SPLASH_TIMEOUT_CLASS = "splash-timeout";

export function buildBootScript(locales: readonly string[], splash: Pick<SplashConfig, "enabled" | "maxMs">): string {
    const ls = JSON.stringify(LS_THEME_MODE);
    const themeCookie = new RegExp(`(?:^|; )${COOKIE_THEME}=([^;]*)`).source;
    const consentCookie = new RegExp(`(?:^|; )${COOKIE_CONSENT}=`).source;
    return (
        "(function(){" +
        "try{for(var h=document.head,k=h.childNodes,i=k.length-1;i>=0;i--){var n=k[i];" +
        "if(n.nodeType===8||(n.nodeType===3&&!/\\S/.test(n.data)))h.removeChild(n);}}catch(e){}" +
        "try{var d=document.documentElement;" +
        `d.classList.add(${JSON.stringify(JS_CLASS)});` +
        (splash.enabled
            ? `setTimeout(function(){d.classList.add(${JSON.stringify(SPLASH_TIMEOUT_CLASS)})},${splash.maxMs});`
            : "") +
        `var m=null;try{m=JSON.parse(localStorage.getItem(${ls}))}catch(e){}` +
        `if(m==null){var c=/${themeCookie}/.exec(document.cookie);if(c)m=decodeURIComponent(c[1]);}` +
        "var sys=matchMedia('(prefers-color-scheme: dark)').matches?'dark':'light';" +
        "d.dataset.theme=(m==='light'||m==='dark')?m:sys;" +
        `if(/${consentCookie}/.test(document.cookie))d.classList.add('has-consent');` +
        "var seg=location.pathname.split('/')[1];" +
        `if(${JSON.stringify(locales)}.indexOf(seg)>-1)d.setAttribute('lang',seg);` +
        "}catch(e){}})();"
    );
}
