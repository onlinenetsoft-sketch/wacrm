-- ============================================================
-- 071_repair_inbound_webhook_guards
--
-- Reapply the database guarantees required by the inbound webhook
-- (migration 037) for deployments where that migration was not
-- applied, while leaving the later broadcast RPC versions untouched.
--
-- Idempotent. Strict duplicate message rows are collapsed before the
-- unique index is created, matching migration 037's original behavior.
-- ============================================================

WITH ranked AS (
  SELECT id,
         row_number() OVER (
           PARTITION BY conversation_id, message_id
           ORDER BY created_at ASC, id ASC
         ) AS rn
  FROM messages
  WHERE message_id IS NOT NULL
)
DELETE FROM messages m
USING ranked r
WHERE m.id = r.id
  AND r.rn > 1;

CREATE UNIQUE INDEX IF NOT EXISTS idx_messages_conversation_message_id
  ON public.messages (conversation_id, message_id);

CREATE OR REPLACE FUNCTION public.bump_conversation_on_inbound(
  p_conversation_id UUID,
  p_last_message_text TEXT
)
RETURNS VOID
LANGUAGE sql
SECURITY DEFINER
SET search_path = public
AS $$
  UPDATE public.conversations
  SET unread_count = COALESCE(unread_count, 0) + 1,
      last_message_text = p_last_message_text,
      last_message_at = NOW(),
      updated_at = NOW()
  WHERE id = p_conversation_id;
$$;

REVOKE ALL ON FUNCTION public.bump_conversation_on_inbound(UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.bump_conversation_on_inbound(UUID, TEXT) FROM anon;
REVOKE ALL ON FUNCTION public.bump_conversation_on_inbound(UUID, TEXT) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.bump_conversation_on_inbound(UUID, TEXT) TO service_role;

NOTIFY pgrst, 'reload schema';