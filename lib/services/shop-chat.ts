import { supabase } from '@/lib/supabase'

export type ShopConversation = {
  id: string
  shopId: string
  buyerId: string
  createdAt: string
  lastMessageAt: string
}

export type ShopMessage = {
  id: string
  conversationId: string
  senderId: string
  body: string
  createdAt: string
  readAt: string | null
  mine: boolean
  buyerDeletedAt: string | null
  ownerDeletedAt: string | null
  deletedForEveryoneAt: string | null
}

type ConversationRow = {
  id: string
  shop_id: string
  buyer_id: string
  created_at: string
  last_message_at: string
}

type MessageRow = {
  id: string
  conversation_id: string
  sender_id: string
  body: string
  created_at: string
  read_at: string | null
  buyer_deleted_at: string | null
  owner_deleted_at: string | null
  deleted_for_everyone_at: string | null
}

const CONVERSATION_COLUMNS =
  'id, shop_id, buyer_id, created_at, last_message_at'

const MESSAGE_COLUMNS =
  'id, conversation_id, sender_id, body, created_at, read_at, buyer_deleted_at, owner_deleted_at, deleted_for_everyone_at'

function friendlyError(error: { message: string; code?: string }) {
  if (error.code === '42501') {
    return "Action non autorisée. Vous ne pouvez pas écrire à votre propre boutique."
  }

  return error.message
}

async function requireUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getUser()

  if (error) {
    throw new Error(error.message)
  }

  if (!data.user) {
    throw new Error('Vous devez être connecté pour envoyer un message.')
  }

  return data.user.id
}

function mapConversation(row: ConversationRow): ShopConversation {
  return {
    id: row.id,
    shopId: row.shop_id,
    buyerId: row.buyer_id,
    createdAt: row.created_at,
    lastMessageAt: row.last_message_at,
  }
}

function mapMessage(row: MessageRow, userId: string): ShopMessage {
  return {
    id: row.id,
    conversationId: row.conversation_id,
    senderId: row.sender_id,
    body: row.body,
    createdAt: row.created_at,
    readAt: row.read_at,
    mine: row.sender_id === userId,
    buyerDeletedAt: row.buyer_deleted_at,
    ownerDeletedAt: row.owner_deleted_at,
    deletedForEveryoneAt: row.deleted_for_everyone_at,
  }
}

/**
 * Ouvre la conversation privée entre l'acheteur connecté et une boutique.
 * La conversation est créée automatiquement si elle n'existe pas encore.
 */
export async function getOrCreateShopConversation(
  shopId: string,
): Promise<ShopConversation> {
  const userId = await requireUserId()

  const existing = await supabase
    .from('shop_conversations')
    .select(CONVERSATION_COLUMNS)
    .eq('shop_id', shopId)
    .eq('buyer_id', userId)
    .maybeSingle()

  if (existing.error) {
    throw new Error(friendlyError(existing.error))
  }

  if (existing.data) {
    return mapConversation(existing.data as ConversationRow)
  }

  const created = await supabase
    .from('shop_conversations')
    .insert({ shop_id: shopId, buyer_id: userId })
    .select(CONVERSATION_COLUMNS)
    .single()

  if (created.error) {
    if (created.error.code === '23505') {
      const retry = await supabase
        .from('shop_conversations')
        .select(CONVERSATION_COLUMNS)
        .eq('shop_id', shopId)
        .eq('buyer_id', userId)
        .single()

      if (retry.error) {
        throw new Error(friendlyError(retry.error))
      }

      return mapConversation(retry.data as ConversationRow)
    }

    throw new Error(friendlyError(created.error))
  }

  return mapConversation(created.data as ConversationRow)
}

/**
 * Récupère les messages d'une conversation, du plus ancien au plus récent.
 */
export async function getShopMessages(
  conversationId: string,
): Promise<ShopMessage[]> {
  const userId = await requireUserId()

  // Identifie le rôle du participant connecté.
  const conversation = await supabase
    .from('shop_conversations')
    .select('buyer_id')
    .eq('id', conversationId)
    .single()

  if (conversation.error) {
    throw new Error(friendlyError(conversation.error))
  }

  const isBuyer = conversation.data.buyer_id === userId

  const result = await supabase
    .from('shop_messages')
    .select(MESSAGE_COLUMNS)
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true })

  if (result.error) {
    throw new Error(friendlyError(result.error))
  }

  return ((result.data ?? []) as MessageRow[])
    .filter((row) => {
      // Une suppression pour tous reste visible sous forme de notification.
      if (row.deleted_for_everyone_at) return true

      // Chaque participant masque ses messages selon sa propre suppression.
      return isBuyer
        ? !row.buyer_deleted_at
        : !row.owner_deleted_at
    })
    .map((row) => mapMessage(row, userId))
}

/**
 * Envoie un message dans une conversation.
 */
export async function sendShopMessage(
  conversationId: string,
  body: string,
): Promise<ShopMessage> {
  const userId = await requireUserId()
  const text = body.trim()

  if (!text) {
    throw new Error('Le message ne peut pas être vide.')
  }

  if (text.length > 2000) {
    throw new Error('Le message est trop long (2000 caractères maximum).')
  }

  const result = await supabase
    .from('shop_messages')
    .insert({
      conversation_id: conversationId,
      sender_id: userId,
      body: text,
    })
    .select(MESSAGE_COLUMNS)
    .single()

  if (result.error) {
    throw new Error(friendlyError(result.error))
  }

  return mapMessage(result.data as MessageRow, userId)
}

/**
 * Marque comme lus les messages reçus de l'autre personne.
 */
export async function markShopConversationRead(
  conversationId: string,
): Promise<void> {
  const result = await supabase.rpc('shop_chat_mark_read', {
    p_conversation_id: conversationId,
  })

  if (result.error) {
    throw new Error(friendlyError(result.error))
  }
}
/**
 * Masque un message uniquement pour le participant connecté.
 */
export async function deleteShopMessageForMe(
  messageId: string,
): Promise<void> {
  await requireUserId()

  const result = await supabase.rpc(
    'shop_chat_delete_message_for_me',
    { p_message_id: messageId },
  )

  if (result.error) {
    throw new Error(friendlyError(result.error))
  }
}

/**
 * Supprime le contenu d'un message pour les deux participants.
 * Seul son expéditeur peut effectuer cette action.
 */
export async function deleteShopMessageForEveryone(
  messageId: string,
): Promise<void> {
  await requireUserId()

  const result = await supabase.rpc(
    'shop_chat_delete_message_for_everyone',
    { p_message_id: messageId },
  )

  if (result.error) {
    throw new Error(friendlyError(result.error))
  }
}

export type ShopInboxConversation = {
  conversationId: string
  buyerId: string
  buyerName: string
  buyerPseudo: string | null
  buyerAvatar: string | null
  lastMessage: string
  lastMessageAt: string
  unreadCount: number
}

/**
 * Récupère les conversations de la boutique du vendeur connecté.
 */
export async function getShopInbox(
  shopId: string,
): Promise<ShopInboxConversation[]> {
  await requireUserId()

  const { data, error } = await supabase.rpc(
    'shop_chat_get_inbox',
    { p_shop_id: shopId },
  )

  if (error) {
    throw new Error(friendlyError(error))
  }

  return (data ?? []).map((row: {
    conversation_id: string
    buyer_id: string
    buyer_name: string
    buyer_pseudo: string | null
    buyer_avatar: string | null
    last_message: string
    last_message_at: string
    unread_count: number | string
  }) => ({
    conversationId: row.conversation_id,
    buyerId: row.buyer_id,
    buyerName: row.buyer_name,
    buyerPseudo: row.buyer_pseudo,
    buyerAvatar: row.buyer_avatar,
    lastMessage: row.last_message,
    lastMessageAt: row.last_message_at,
    unreadCount: Number(row.unread_count ?? 0),
  }))
}
