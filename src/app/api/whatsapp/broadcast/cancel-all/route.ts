import { NextResponse } from 'next/server'

import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/flows/admin-client'

export async function POST() {
  try {
    const { accountId } = await requireRole('agent')
    const admin = supabaseAdmin()

    const { data: broadcasts, error: broadcastError } = await admin
      .from('broadcasts')
      .select('id')
      .eq('account_id', accountId)
      .in('status', ['sending', 'scheduled'])

    if (broadcastError) {
      console.error('[broadcast-cancel-all] failed to load broadcasts:', broadcastError)
      return NextResponse.json({ error: 'Failed to stop broadcasts' }, { status: 500 })
    }

    const broadcastIds = (broadcasts ?? []).map((broadcast) => broadcast.id)
    if (broadcastIds.length === 0) {
      return NextResponse.json({ success: true, stopped_broadcasts: 0, stopped_recipients: 0 })
    }

    const { data: pendingRecipients, error: recipientError } = await admin
      .from('broadcast_recipients')
      .select('id')
      .in('broadcast_id', broadcastIds)
      .eq('status', 'pending')

    if (recipientError) {
      console.error('[broadcast-cancel-all] failed to load recipients:', recipientError)
      return NextResponse.json({ error: 'Failed to stop broadcast recipients' }, { status: 500 })
    }

    const recipientIds = (pendingRecipients ?? []).map((recipient) => recipient.id)

    if (recipientIds.length > 0) {
      const { error: updateRecipientsError } = await admin
        .from('broadcast_recipients')
        .update({
          status: 'failed',
          error_message: 'Cancelled by agent',
        })
        .in('id', recipientIds)

      if (updateRecipientsError) {
        console.error('[broadcast-cancel-all] failed to cancel recipients:', updateRecipientsError)
        return NextResponse.json({ error: 'Failed to stop broadcast recipients' }, { status: 500 })
      }
    }

    const { error: updateBroadcastsError } = await admin
      .from('broadcasts')
      .update({
        status: 'failed',
        delivery_locked_at: null,
        delivery_lease_until: null,
        updated_at: new Date().toISOString(),
      })
      .in('id', broadcastIds)

    if (updateBroadcastsError) {
      console.error('[broadcast-cancel-all] failed to cancel broadcasts:', updateBroadcastsError)
      return NextResponse.json({ error: 'Failed to stop broadcasts' }, { status: 500 })
    }

    return NextResponse.json({
      success: true,
      stopped_broadcasts: broadcastIds.length,
      stopped_recipients: recipientIds.length,
    })
  } catch (error) {
    console.error('[broadcast-cancel-all] unexpected error:', error)
    return toErrorResponse(error)
  }
}
