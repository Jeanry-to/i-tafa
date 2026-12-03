
'use client'

import { useCallback, useEffect, useState } from 'react'
import {
  ArrowLeft,
  Loader2,
  MessageCircle,
  Send,
  UserRound,
  RefreshCw,
} from 'lucide-react'

import { supabase } from '@/lib/supabase'
import {
  getShopInbox,
  getShopMessages,
  sendShopMessage,
  markShopConversationRead,
  type ShopInboxConversation,
  type ShopMessage,
} from '@/lib/services/shop-chat'

type ShopInboxProps = {
  shopId: string
  currentUserId: string
}

export function ShopInbox({
  shopId,
  currentUserId,
}: ShopInboxProps) {
  const [conversations, setConversations] = useState<
    ShopInboxConversation[]
  >([])
  const [selected, setSelected] =
    useState<ShopInboxConversation | null>(null)
  const [messages, setMessages] = useState<ShopMessage[]>([])
  const [text, setText] = useState('')
  const [loading, setLoading] = useState(true)
  const [loadingMessages, setLoadingMessages] = useState(false)
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const loadInbox = useCallback(async () => {
    try {
      setError(null)
      const rows = await getShopInbox(shopId)
      setConversations(rows)

      setSelected((current) => {
        if (!current) return null
        return rows.find(
          (item) => item.conversationId === current.conversationId,
        ) ?? null
      })
    } catch (err) {
      console.error('Erreur chargement boîte de réception:', err)
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible de charger les conversations.',
      )
    } finally {
      setLoading(false)
    }
  }, [shopId])

  const loadMessages = useCallback(
    async (conversationId: string) => {
      try {
        setLoadingMessages(true)
        setError(null)

        const rows = await getShopMessages(conversationId)
        setMessages(rows)

        await markShopConversationRead(conversationId)
        await loadInbox()
      } catch (err) {
        console.error('Erreur chargement messages boutique:', err)
        setError(
          err instanceof Error
            ? err.message
            : 'Impossible de charger les messages.',
        )
      } finally {
        setLoadingMessages(false)
      }
    },
    [loadInbox],
  )

  useEffect(() => {
    void loadInbox()
  }, [loadInbox])

  useEffect(() => {
    const channel = supabase
      .channel(`shop-inbox:${shopId}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'shop_messages',
        },
        () => {
          void loadInbox()
          if (selected) {
            void loadMessages(selected.conversationId)
          }
        },
      )
      .subscribe()

    return () => {
      void supabase.removeChannel(channel)
    }
  }, [shopId, selected, loadInbox, loadMessages])

  async function openConversation(
    conversation: ShopInboxConversation,
  ) {
    setSelected(conversation)
    await loadMessages(conversation.conversationId)
  }

  async function handleSend(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (!selected || !text.trim() || sending) return

    try {
      setSending(true)
      setError(null)

      await sendShopMessage(selected.conversationId, text)
      setText('')

      await loadMessages(selected.conversationId)
      await loadInbox()
    } catch (err) {
      console.error('Erreur envoi message vendeur:', err)
      setError(
        err instanceof Error
          ? err.message
          : 'Impossible d’envoyer le message.',
      )
    } finally {
      setSending(false)
    }
  }

  const totalUnread = conversations.reduce(
    (total, item) => total + item.unreadCount,
    0,
  )

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="size-7 animate-spin text-primary" />
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-[500px] overflow-hidden rounded-xl border bg-background">
      <section
        className={`w-full flex-col border-r md:flex md:w-[340px] ${
          selected ? 'hidden' : 'flex'
        }`}
      >
        <div className="flex items-center justify-between border-b p-4">
          <div>
            <h2 className="font-semibold">Messages Marketplace</h2>
            <p className="text-sm text-muted-foreground">
              {conversations.length} conversation(s)
              {' · '}
              {totalUnread} non lu(s)
            </p>
          </div>

          <button
            type="button"
            onClick={() => void loadInbox()}
            className="rounded-lg p-2 hover:bg-muted"
            aria-label="Actualiser"
          >
            <RefreshCw className="size-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto">
          {conversations.length === 0 ? (
            <div className="p-8 text-center text-muted-foreground">
              <MessageCircle className="mx-auto mb-3 size-9" />
              <p className="font-medium">Aucun message</p>
              <p className="mt-1 text-sm">
                Les messages des acheteurs apparaîtront ici.
              </p>
            </div>
          ) : (
            conversations.map((conversation) => (
              <button
                key={conversation.conversationId}
                type="button"
                onClick={() => void openConversation(conversation)}
                className={`flex w-full items-start gap-3 border-b p-4 text-left hover:bg-muted/60 ${
                  selected?.conversationId === conversation.conversationId
                    ? 'bg-muted'
                    : ''
                }`}
              >
                {conversation.buyerAvatar ? (
                  <img
                    src={conversation.buyerAvatar}
                    alt=""
                    className="size-10 rounded-full object-cover"
                  />
                ) : (
                  <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted">
                    <UserRound className="size-5" />
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex items-center justify-between gap-2">
                    <p className="truncate font-medium">
                      {conversation.buyerName}
                    </p>

                    {conversation.unreadCount > 0 && (
                      <span className="rounded-full bg-primary px-2 py-0.5 text-xs text-primary-foreground">
                        {conversation.unreadCount}
                      </span>
                    )}
                  </div>

                  {conversation.buyerPseudo && (
                    <p className="truncate text-xs text-muted-foreground">
                      @{conversation.buyerPseudo}
                    </p>
                  )}

                  <p className="mt-1 truncate text-sm text-muted-foreground">
                    {conversation.lastMessage || 'Nouvelle conversation'}
                  </p>
                </div>
              </button>
            ))
          )}
        </div>
      </section>

      <section
        className={`min-w-0 flex-1 flex-col ${
          selected ? 'flex' : 'hidden md:flex'
        }`}
      >
        {selected ? (
          <>
            <header className="flex items-center gap-3 border-b p-4">
              <button
                type="button"
                onClick={() => {
                  setSelected(null)
                  setMessages([])
                }}
                className="rounded-lg p-2 hover:bg-muted md:hidden"
                aria-label="Retour"
              >
                <ArrowLeft className="size-5" />
              </button>

              {selected.buyerAvatar ? (
                <img
                  src={selected.buyerAvatar}
                  alt=""
                  className="size-10 rounded-full object-cover"
                />
              ) : (
                <div className="flex size-10 items-center justify-center rounded-full bg-muted">
                  <UserRound className="size-5" />
                </div>
              )}

              <div className="min-w-0">
                <p className="truncate font-semibold">
                  {selected.buyerName}
                </p>
                <p className="text-xs text-muted-foreground">
                  Acheteur Marketplace
                </p>
              </div>
            </header>

            <div className="flex-1 space-y-3 overflow-y-auto p-4">
              {loadingMessages ? (
                <div className="flex justify-center p-8">
                  <Loader2 className="size-6 animate-spin text-primary" />
                </div>
              ) : messages.length === 0 ? (
                <p className="py-8 text-center text-sm text-muted-foreground">
                  Aucun message dans cette conversation.
                </p>
              ) : (
                messages.map((message) => (
                  <div
                    key={message.id}
                    className={`flex ${
                      message.mine ? 'justify-end' : 'justify-start'
                    }`}
                  >
                    <div
                      className={`max-w-[85%] rounded-2xl px-4 py-2 text-sm ${
                        message.mine
                          ? 'bg-primary text-primary-foreground'
                          : 'bg-muted'
                      }`}
                    >
                      {message.deletedForEveryoneAt ? (
                        <p className="italic opacity-70">
                          Ce message a été supprimé.
                        </p>
                      ) : (
                        <p className="whitespace-pre-wrap break-words">
                          {message.body}
                        </p>
                      )}

                      <p className="mt-1 text-right text-[10px] opacity-70">
                        {new Date(message.createdAt).toLocaleString('fr-FR', {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                      </p>
                    </div>
                  </div>
                ))
              )}
            </div>

            <form
              onSubmit={handleSend}
              className="flex items-center gap-2 border-t p-3"
            >
              <input
                value={text}
                onChange={(event) => setText(event.target.value)}
                placeholder="Écrire un message..."
                maxLength={2000}
                className="h-11 min-w-0 flex-1 rounded-lg border bg-background px-3 text-sm outline-none focus:ring-2 focus:ring-primary"
              />

              <button
                type="submit"
                disabled={!text.trim() || sending}
                className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-primary text-primary-foreground disabled:opacity-50"
                aria-label="Envoyer"
              >
                {sending ? (
                  <Loader2 className="size-5 animate-spin" />
                ) : (
                  <Send className="size-5" />
                )}
              </button>
            </form>
          </>
        ) : (
          <div className="flex flex-1 flex-col items-center justify-center p-8 text-center text-muted-foreground">
            <MessageCircle className="mb-3 size-12" />
            <p className="font-medium">Vos conversations Marketplace</p>
            <p className="mt-1 text-sm">
              Sélectionnez un acheteur pour consulter ses messages.
            </p>
          </div>
        )}
      </section>

      {error && (
        <div className="absolute bottom-4 left-1/2 z-10 -translate-x-1/2 rounded-lg bg-destructive px-4 py-2 text-sm text-destructive-foreground shadow-lg">
          {error}
        </div>
      )}
    </div>
  )
}
