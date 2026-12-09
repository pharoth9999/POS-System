/**
 * The open BaseModals, newest last. With a modal on top of another (e.g. "Add category" over
 * the product drawer), only the top one reacts to Escape, and the page stays locked until the
 * last one closes.
 */
export const openModals: symbol[] = []
