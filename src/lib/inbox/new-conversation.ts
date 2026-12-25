import type { SupabaseClient } from "@supabase/supabase-js";
import type { Contact } from "@/types";
import { CONTACT_PICKER_LIMIT } from "@/lib/contacts/contact-picker";
import { contactSearchFilter } from "@/lib/contacts/search-filter";

export type NewConversationContact = Pick<
  Contact,
  "id" | "name" | "phone" | "wa_username" | "wa_user_id" | "avatar_url"
>;

const NEW_CONVERSATION_CONTACT_COLUMNS =
  "id, name, phone, wa_username, wa_user_id, avatar_url";
const BASIC_CONVERSATION_CONTACT_COLUMNS = "id, name, phone, avatar_url";

function isMissingWhatsAppIdentityColumn(error: { message: string }) {
  return (
    /wa_username|wa_user_id/.test(error.message) &&
    /column|schema cache|not found/i.test(error.message)
  );
}

export async function searchNewConversationContacts(
  db: SupabaseClient,
  accountId: string,
  rawSearch: string,
): Promise<NewConversationContact[]> {
  const filter = contactSearchFilter(rawSearch);

  async function search(
    columns: string,
  ): Promise<{ data: unknown; error: { message: string } | null }> {
    let query = db
      .from("contacts")
      .select(columns)
      .eq("account_id", accountId)
      .order("name")
      .limit(CONTACT_PICKER_LIMIT);
    if (filter) query = query.or(filter);
    const { data, error } = await query;
    return { data, error };
  }

  let { data, error } = await search(NEW_CONVERSATION_CONTACT_COLUMNS);
  if (error && isMissingWhatsAppIdentityColumn(error)) {
    ({ data, error } = await search(BASIC_CONVERSATION_CONTACT_COLUMNS));
  }
  if (error) throw new Error(error.message);
  return (Array.isArray(data) ? data : []) as NewConversationContact[];
}

export async function findContactConversationId(
  db: SupabaseClient,
  accountId: string,
  contactId: string,
): Promise<string | null> {
  const { data, error } = await db
    .from("conversations")
    .select("id")
    .eq("account_id", accountId)
    .eq("contact_id", contactId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  return (data?.id as string | undefined) ?? null;
}
