/**
 * Typed route metadata for access control and translated page titles.
 */
declare module 'vue-router' {
  interface RouteMeta {
    /** i18n key for the page title and the browser tab. */
    title?: string
    /** Keep the admin shell fixed to the viewport and scroll only the page's inner list. */
    stickyPage?: boolean
    /** Public routes do not require a session. */
    public?: boolean
    /** Roles allowed to access the route. */
    roles?: Array<'ADMIN' | 'CASHIER'>
    /** CashierLayout: the page scrolls and gets padding (the POS manages its own scrolling). */
    padded?: boolean
    /** The sidebar item this page belongs to, when its route name differs (both layouts). */
    nav?: string
  }
}

export {}
