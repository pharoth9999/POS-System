/**
 * Typed route metadata for access control and translated page titles.
 */
declare module 'vue-router' {
  interface RouteMeta {
    /** i18n key for the page title and the browser tab. */
    title?: string
    /** Public routes do not require a session. */
    public?: boolean
    /** Roles allowed to access the route. */
    roles?: Array<'ADMIN' | 'CASHIER'>
  }
}

export {}
