/** backend: modules/locations/entities/location.entity.ts */
export const LocationType = {
  WAREHOUSE: 'WAREHOUSE',
  SHOP: 'SHOP',
  /** The virtual IN_TRANSIT location: stock on the road. */
  TRANSIT: 'TRANSIT',
} as const
export type LocationType = (typeof LocationType)[keyof typeof LocationType]

/** WH_A, WH_B, SHOP_C, IN_TRANSIT (created by the backend seed). */
export type LocationCode = 'WH_A' | 'WH_B' | 'SHOP_C' | 'IN_TRANSIT'

export interface Location {
  id: string
  code: LocationCode
  name: string
  type: LocationType
  canSell: boolean
  isActive: boolean
}
