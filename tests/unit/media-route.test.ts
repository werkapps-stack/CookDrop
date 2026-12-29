import { beforeEach, describe, expect, it, vi } from 'vitest'

const getObject = vi.hoisted(() => vi.fn())
vi.mock('@/lib/storage', () => ({ getObject }))
const { GET } = await import('@/app/media/[...path]/route')

const creator = '3f2c1a9e-8b7d-4c6e-9f10-1a2b3c4d5e6f'
const file = '0a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d'
const get = (path: string) =>
  GET(new Request(`http://localhost/media/${path}`), { params: Promise.resolve({ path: path.split('/') }) })

describe('/media route', () => {
  beforeEach(() => getObject.mockReset())

  it('streams a stored image with long-lived caching', async () => {
    getObject.mockResolvedValue({ body: new Blob(['webp']).stream(), length: 4, etag: '"abc"' })
    const res = await get(`${creator}/recipe/${file}.webp`)
    expect(res.status).toBe(200)
    expect(res.headers.get('content-type')).toBe('image/webp')
    expect(res.headers.get('cache-control')).toBe('public, max-age=31536000, immutable')
    expect(getObject).toHaveBeenCalledWith(`${creator}/recipe/${file}.webp`)
  })

  it.each([
    `../mietklar/${file}.webp`,
    `${creator}/recipe/../../secrets.webp`,
    `${creator}/invoices/${file}.webp`,
    `${creator}/recipe/${file}.pdf`,
    `${creator}/recipe/${file}.webp/extra`,
    `mietklar/${creator}/recipe/${file}.webp`,
  ])('refuses anything that is not an uploaded image path: %s', async (path) => {
    expect((await get(path)).status).toBe(404)
    expect(getObject).not.toHaveBeenCalled()
  })

  it('404s when the file is gone', async () => {
    getObject.mockResolvedValue(null)
    expect((await get(`${creator}/avatar/${file}.webp`)).status).toBe(404)
  })
})
