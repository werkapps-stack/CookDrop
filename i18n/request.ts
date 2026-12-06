import { getRequestConfig } from 'next-intl/server'

/**
 * English only until M8. Kept static so public pages stay prerendered;
 * the German switch (user setting) is decided in M8.
 */
export default getRequestConfig(async () => {
  const locale = 'en'
  return {
    locale,
    messages: (await import(`../messages/${locale}.json`)).default,
  }
})
