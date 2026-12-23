// A plain click (main button, no modifier) is the only one a progressively enhanced link may take
// over: Ctrl/Cmd/Shift/Alt and middle clicks stay with the browser (new tab, new window, download).
export interface ClickLike {
    button: number;
    metaKey: boolean;
    ctrlKey: boolean;
    shiftKey: boolean;
    altKey: boolean;
}

export const isPlainClick = (e: ClickLike): boolean =>
    e.button === 0 && !e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey;
