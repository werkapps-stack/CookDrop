/** Brand constants. Change the name or domain here only. */
export const APP_NAME = 'Cookdrop'
export const APP_DOMAIN = 'cookdrop.app'

/** Magic links stay valid this long (spec: 24 h, single use). */
export const MAGIC_LINK_TTL_SECONDS = 60 * 60 * 24
/** The emailed link that confirms deleting an account. */
export const DELETE_LINK_TTL_SECONDS = 60 * 30

/**
 * Stripe Tax code for every product (spec: one constant). "General - Electronically Supplied
 * Services", standard VAT rate. Confirm with the tax advisor: e-books can have reduced rates.
 */
export const TAX_CODE = 'txcd_10000000'
/** The success page can sign a new buyer in once, this long after the order was created (D23). */
/** Days in sales stats and code expiry dates are days here (D28). */
export const TIME_ZONE = 'Europe/Berlin'

export const CHECKOUT_SIGNIN_WINDOW_MS = 60 * 60 * 1000

/** Handles that would collide with app routes or impersonate us. */
export const RESERVED_HANDLES = new Set([
  'admin',
  'api',
  'app',
  'auth',
  'account',
  'checkout',
  'cookdrop',
  'help',
  'legal',
  'library',
  'login',
  'logout',
  'pricing',
  'shopping-list',
  'signup',
  'studio',
  'support',
  'www',
])

/**
 * Countries creators can get paid in (spec: EU/EEA and UK). Check Stripe's cross-border
 * transfer rules before adding others.
 */
export const PAYOUT_COUNTRIES = [
  'AT',
  'BE',
  'BG',
  'HR',
  'CY',
  'CZ',
  'DK',
  'EE',
  'FI',
  'FR',
  'DE',
  'GR',
  'HU',
  'IE',
  'IT',
  'LV',
  'LI',
  'LT',
  'LU',
  'MT',
  'NL',
  'NO',
  'PL',
  'PT',
  'RO',
  'SK',
  'SI',
  'ES',
  'SE',
  'IS',
  'GB',
] as const
export type PayoutCountry = (typeof PAYOUT_COUNTRIES)[number]

/**
 * Business details for the legal pages (DECISIONS D27). Fill in every "[…]" before going live:
 * the legal pages show a draft notice while any is left. The lawyer approves the final wording.
 */
export const LEGAL = {
  owner: '[Full name of the business owner]',
  address: '[Street and number, postcode, city, Germany]',
  email: 'hi@cookdrop.app',
  phone: '[Phone number]',
  vatId: '[VAT ID (USt-IdNr.) DE…, once issued]',
  /** ISO date; each page shows it in its own language. */
  updated: '2027-01-01',
} as const
export const LEGAL_IS_DRAFT = Object.values(LEGAL).some((value) => value.startsWith('['))
