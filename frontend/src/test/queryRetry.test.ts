import { describe, expect, it } from 'vitest'
import { ApiError } from '../api/client'
import { shouldRetry } from '../api/queryRetry'

describe('shouldRetry', () => {
  it('never retries 4xx', () => {
    expect(shouldRetry(0, new ApiError(404))).toBe(false)
    expect(shouldRetry(0, new ApiError(422))).toBe(false)
  })
  it('retries a 5xx once', () => {
    expect(shouldRetry(0, new ApiError(500))).toBe(true)
    expect(shouldRetry(1, new ApiError(503))).toBe(false)
  })
  it('retries a network error once', () => {
    expect(shouldRetry(0, new TypeError('Failed to fetch'))).toBe(true)
    expect(shouldRetry(1, new TypeError('Failed to fetch'))).toBe(false)
  })
})
