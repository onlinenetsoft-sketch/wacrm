import { beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  broadcasts: [] as Array<{ id: string }>,
  pendingRecipients: [] as Array<{ id: string }>,
  recipientUpdates: [] as Array<Record<string, unknown>>,
  broadcastUpdates: [] as Array<Record<string, unknown>>,
}))

vi.mock('next/server', () => ({
  NextResponse: {
    json: (body: unknown, init?: { status?: number }) => ({
      body,
      status: init?.status ?? 200,
    }),
  },
}))

vi.mock('@/lib/auth/account', () => ({
  requireRole: async () => ({ accountId: 'acct-1', userId: 'user-1' }),
  toErrorResponse: () => ({ body: { error: 'error' }, status: 500 }),
}))

vi.mock('@/lib/flows/admin-client', () => ({
  supabaseAdmin: () => {
    const makeBuilder = (table: string) => {
      let operation = 'select'
      let patch: Record<string, unknown> | null = null

      const chain: Record<string, unknown> = {
        select: () => {
          operation = 'select'
          return chain
        },
        update: (value: Record<string, unknown>) => {
          operation = 'update'
          patch = value
          return chain
        },
        eq: () => chain,
        in: () => chain,
        then: (
          resolve: (value: unknown) => unknown,
          reject: (reason: unknown) => unknown,
        ) => {
          if (operation === 'update') {
            if (table === 'broadcast_recipients') h.recipientUpdates.push(patch ?? {})
            if (table === 'broadcasts') h.broadcastUpdates.push(patch ?? {})
            return Promise.resolve({ data: [], error: null }).then(resolve, reject)
          }
          if (table === 'broadcasts') {
            return Promise.resolve({ data: h.broadcasts, error: null }).then(resolve, reject)
          }
          if (table === 'broadcast_recipients') {
            return Promise.resolve({ data: h.pendingRecipients, error: null }).then(resolve, reject)
          }
          return Promise.resolve({ data: [], error: null }).then(resolve, reject)
        },
      }

      return chain
    }

    return {
      from: (table: string) => makeBuilder(table),
    }
  },
}))

import { POST } from './route'

beforeEach(() => {
  h.broadcasts = []
  h.pendingRecipients = []
  h.recipientUpdates = []
  h.broadcastUpdates = []
})

describe('POST /api/whatsapp/broadcast/cancel-all', () => {
  it('stops active broadcasts and cancels pending recipients', async () => {
    h.broadcasts = [{ id: 'bc-1' }, { id: 'bc-2' }]
    h.pendingRecipients = [{ id: 'r-1' }, { id: 'r-2' }]

    const response = (await POST()) as unknown as {
      status: number
      body: {
        success: boolean
        stopped_broadcasts: number
        stopped_recipients: number
      }
    }

    expect(response.status).toBe(200)
    expect(response.body).toMatchObject({
      success: true,
      stopped_broadcasts: 2,
      stopped_recipients: 2,
    })
    expect(h.recipientUpdates[0]).toMatchObject({
      status: 'failed',
      error_message: 'Cancelled by agent',
    })
    expect(h.broadcastUpdates[0]).toMatchObject({
      status: 'failed',
      delivery_locked_at: null,
      delivery_lease_until: null,
    })
  })

  it('returns zero counts when no broadcasts are pending', async () => {
    const response = (await POST()) as unknown as {
      status: number
      body: { stopped_broadcasts: number; stopped_recipients: number }
    }

    expect(response.status).toBe(200)
    expect(response.body.stopped_broadcasts).toBe(0)
    expect(response.body.stopped_recipients).toBe(0)
  })
})
