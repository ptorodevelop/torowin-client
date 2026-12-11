export interface Envelope {
  id: number
  name: string
  slug: string
  icon: string
  color: string
  /** Precio por boleta con el descuento del sobre en la rifa activa. */
  price: string | number
  /** Precio por boleta sin descuento (precio de la rifa). */
  regular_price?: number
  benefits: string[]
  min_tickets: number
  discount_percent?: string | number
}
