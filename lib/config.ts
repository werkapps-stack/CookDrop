/** Brand constants. Change the name or domain here only. */
export const APP_NAME = 'Cookdrop'
export const APP_DOMAIN = 'cookdrop.app'

/** Magic links stay valid this long (spec: 24 h, single use). */
export const MAGIC_LINK_TTL_SECONDS = 60 * 60 * 24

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
