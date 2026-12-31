/** The icon for a location by its code: warehouse, home (Warehouse B) or shop. */
const ICONS = { WH_A: 'warehouse', WH_B: 'home', SHOP_C: 'shop' } as const

export const placeIcon = (code?: string) => ICONS[code as keyof typeof ICONS] ?? 'warehouse'
