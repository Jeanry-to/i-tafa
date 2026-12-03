'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import Link from 'next/link'
import { useParams } from 'next/navigation'
import { ArrowLeft, Loader2, MessageCircle, Send } from 'lucide-react'

import { BrandLogo } from '@/components/brand-logo'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { supabase } from '@/lib/supabase'
import {
  getCurrentProfile,
  getMarketplaceProducts,
  getOrCreateShopConversation,
  getOwnedShopId,
  getShopMessages,
  sendShopMessage,
  type MarketplaceProduct,
  type ShopConversation,
  type ShopMessage,
} from '@/lib/services/api'

function formatPrice(product: MarketplaceProduct) {
  if (product.price === null) {
    return 'Prix sur demande'
  }

  return (
    new Intl.NumberFormat('fr-FR').format(product.price) +
    ' ' +
    product.currency
  )
}

function whatsappLink(phone: string) {
  const digits = phone.replace(/\D/g, '')

  if (digits.length < 9) {
    return null
  }

  let international = digits

  if (digits.startsWith('00')) {
    international = digits.slice(2)
  } else if (digits.startsWith('0')) {
    international = '261' + digits.slice(1)
  } else if (digits.length === 9) {
    international = '261' + digits
  }

  return 'https://wa.me/' + international
}

function formatMessageTime(value: string) {
  return new Date(value).toLocaleTimeString('fr-FR', {
    hour: '2-digit',
    minute: '2-digit',
  })
}

export default function ShopPage() {
  const params = useParams()
  const rawId = params?.id
  const shopId = Array.isArray(rawId) ? rawId[0] : (rawId ?? '')

  const [loading, setLoading] = useState(true)
  const [signedIn, setSignedIn] = useState(false)
  const [products, setProducts] = useState<MarketplaceProduct[]>([])
  const [error, setError] = useState('')

  const [userId, setUserId] = useState('')
  const [isOwner, setIsOwner] = useState(false)

  const [chatOpen, setChatOpen] = useState(false)
  const [chatLoading, setChatLoading] = useState(false)
  const [chatError, setChatError] = useState('')
  const [conversation, setConversation] = useState<ShopConversation | null>(
    null,
  )
  const [messages, setMessages] = useState<ShopMessage[]>([])
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const bottomRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    let cancelled = false

    async function load() {
      let isSignedIn = false

      try {
        isSignedIn = !!(await getCurrentProfile())
      } catch {
        isSignedIn = false
      }

      if (cancelled) {
        return
      }

      setSignedIn(isSignedIn)

      if (!isSignedIn) {
        setLoading(false)
        return
      }

      try {
        const items = await getMarketplaceProducts()

        if (!cancelled) {
          setProducts(items)
        }
      } catch {
        if (!cancelled) {
          setError('Impossible de charger la boutique pour le moment.')
        }
      } finally {
        if (!cancelled) {
          setLoading(false)
        }
      }
    }

    void load()

    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (!signedIn) {
      return
    }

    let cancelled = false

    async function loadIdentity() {
      try {
        const { data } = await supabase.auth.getUser()
        const ownedShopId = await getOwnedShopId()

        if (!cancelled) {
          setUserId(data.user?.id ?? '')
          setIsOwner(!!ownedShopId && ownedShopId === shopId)
        }
      } catch {
        // Sans cette information, le bouton reste simplement visible.
      }
    }

    void loadIdentity()

    return () => {
      cancelled = true
    }
  }, [signedIn, shopId])

  useEffect(() => {
    if (!conversation) {
      return
    }

    const conversationId = conversation.id
    let cancelled = false

    const timer = window.setInterval(async () => {
      try {
        const list = await getShopMessages(conversationId)

        if (!cancelled) {
          setMessages(list)
        }
      } catch {
        // On réessaiera au prochain passage.
      }
    }, 5000)

    return () => {
      cancelled = true
      window.clearInterval(timer)
    }
  }, [conversation])

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages.length, chatOpen])

  const shopProducts = useMemo(
    () => products.filter((product) => product.shopId === shopId),
    [products, shopId],
  )

  const shopName = shopProducts[0]?.shopName ?? ''
  const shopPhone = shopProducts[0]?.shopPhone ?? ''
  const shopContactLink = shopPhone ? whatsappLink(shopPhone) : null

  async function openChat() {
    setChatOpen(true)
    setChatLoading(true)
    setChatError('')

    try {
      const current = await getOrCreateShopConversation(shopId)
      setConversation(current)

      const list = await getShopMessages(current.id)
      setMessages(list)
    } catch (err) {
      setChatError(
        err instanceof Error
          ? err.message
          : 'Impossible d’ouvrir la conversation.',
      )
    } finally {
      setChatLoading(false)
    }
  }

  async function handleSend() {
    if (!conversation || sending || !draft.trim()) {
      return
    }

    setSending(true)
    setChatError('')

    try {
      const sent = await sendShopMessage(conversation.id, draft)
      setMessages((previous) =>
        previous.some((message) => message.id === sent.id)
          ? previous
          : [...previous, sent],
      )
      setDraft('')
    } catch (err) {
      setChatError(
        err instanceof Error ? err.message : 'Impossible d’envoyer le message.',
      )
    } finally {
      setSending(false)
    }
  }

  if (loading) {
    return (
      <main className="flex min-h-screen items-center justify-center">
        <Loader2
          className="size-6 animate-spin text-muted-foreground"
          aria-hidden="true"
        />
      </main>
    )
  }

  return (
    <main className="mx-auto min-h-screen max-w-5xl px-4 py-6">
      <header className="flex items-center justify-between gap-4">
        <BrandLogo />

        <Link
          href="/marketplace"
          className="inline-flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground"
        >
          <ArrowLeft className="size-4" aria-hidden="true" />
          Retour à la Marketplace
        </Link>
      </header>

      {!signedIn ? (
        <div className="mt-10 text-center">
          <p className="text-sm text-muted-foreground">
            Connectez-vous pour découvrir cette boutique.
          </p>

          <Button
            className="mt-4"
            onClick={() => (window.location.href = '/')}
          >
            Se connecter
          </Button>
        </div>
      ) : error ? (
        <p className="mt-10 text-center text-sm text-muted-foreground">
          {error}
        </p>
      ) : shopProducts.length === 0 ? (
        <p className="mt-10 text-center text-sm text-muted-foreground">
          {"Cette boutique est introuvable ou n'a pas encore de produit disponible."}
        </p>
      ) : (
        <>
          <section className="mt-8">
            <h1 className="font-display text-2xl font-bold">{shopName}</h1>

            <p className="mt-1 text-sm text-muted-foreground">
              {shopProducts.length} produit(s) ou service(s) disponible(s)
            </p>

            <div className="mt-4 flex flex-wrap gap-2">
              {!isOwner ? (
                <Button onClick={() => void openChat()} disabled={chatLoading}>
                  <MessageCircle className="size-4" aria-hidden="true" />
                  Contacter le vendeur
                </Button>
              ) : null}

              {shopContactLink ? (
                <Button
                  variant="outline"
                  onClick={() =>
                    window.open(
                      shopContactLink,
                      '_blank',
                      'noopener,noreferrer',
                    )
                  }
                >
                  Contacter sur WhatsApp
                </Button>
              ) : null}
            </div>
          </section>

          {chatOpen ? (
            <section className="mt-6 rounded-xl border bg-card p-4 text-card-foreground">
              <div className="flex items-center justify-between gap-2">
                <h2 className="font-display text-lg font-semibold">
                  Message privé à {shopName}
                </h2>

                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => setChatOpen(false)}
                >
                  Fermer
                </Button>
              </div>

              {chatLoading ? (
                <div className="mt-4 flex justify-center">
                  <Loader2
                    className="size-5 animate-spin text-muted-foreground"
                    aria-hidden="true"
                  />
                </div>
              ) : (
                <>
                  <div className="mt-4 flex max-h-80 flex-col gap-2 overflow-y-auto">
                    {messages.length === 0 ? (
                      <p className="text-sm text-muted-foreground">
                        Écrivez votre premier message au vendeur.
                      </p>
                    ) : (
                      messages.map((message) => {
                        const mine = message.senderId === userId

                        return (
                          <div
                            key={message.id}
                            className={
                              mine
                                ? 'ml-auto max-w-[80%] rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground'
                                : 'mr-auto max-w-[80%] rounded-lg bg-muted px-3 py-2 text-sm'
                            }
                          >
                            <p className="whitespace-pre-wrap break-words">
                              {message.deletedForEveryone
                                ? 'Message supprimé'
                                : message.body}
                            </p>
                            <p className="mt-1 text-[10px] opacity-70">
                              {formatMessageTime(message.createdAt)}
                            </p>
                          </div>
                        )
                      })
                    )}

                    <div ref={bottomRef} />
                  </div>

                  {chatError ? (
                    <p className="mt-3 text-sm text-destructive">
                      {chatError}
                    </p>
                  ) : null}

                  {conversation ? (
                    <div className="mt-4 flex items-end gap-2">
                      <textarea
                        value={draft}
                        onChange={(event) => setDraft(event.target.value)}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter' && !event.shiftKey) {
                            event.preventDefault()
                            void handleSend()
                          }
                        }}
                        rows={2}
                        placeholder="Votre message…"
                        className="min-h-[44px] flex-1 resize-none rounded-md border bg-background px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-ring"
                      />

                      <Button
                        onClick={() => void handleSend()}
                        disabled={sending || !draft.trim()}
                        aria-label="Envoyer le message"
                      >
                        {sending ? (
                          <Loader2
                            className="size-4 animate-spin"
                            aria-hidden="true"
                          />
                        ) : (
                          <Send className="size-4" aria-hidden="true" />
                        )}
                      </Button>
                    </div>
                  ) : null}
                </>
              )}
            </section>
          ) : null}

          <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {shopProducts.map((product) => (
              <article
                key={product.id}
                className="flex flex-col gap-3 rounded-xl border bg-card p-4 text-card-foreground"
              >
                {product.images?.length ? (
                  <div className="grid grid-cols-2 gap-2">
                    {product.images.slice(0, 5).map((image, index) => (
                      <img
                        key={product.id + '-' + index}
                        src={image.url}
                        alt={product.name + ' - image ' + (index + 1)}
                        className="h-36 w-full rounded-lg object-cover"
                        loading="lazy"
                      />
                    ))}
                  </div>
                ) : null}

                <div className="flex flex-wrap items-center gap-2">
                  {product.promotion ? <Badge>{product.promotion}</Badge> : null}
                  {product.discount ? <Badge>{product.discount}</Badge> : null}
                </div>

                <h2 className="font-display text-lg font-semibold">
                  {product.name}
                </h2>

                <p className="text-sm font-medium">{formatPrice(product)}</p>

                {product.description ? (
                  <p className="text-sm text-muted-foreground">
                    {product.description}
                  </p>
                ) : null}
              </article>
            ))}
          </div>
        </>
      )}
    </main>
  )
}
