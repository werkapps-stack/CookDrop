/** Stripe Checkout Session ids as they arrive in the success URL, e.g. cs_test_a1B2… */
export const CHECKOUT_SESSION_ID = /^cs_(test|live)_[A-Za-z0-9]{10,250}$/
