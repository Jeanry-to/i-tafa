BEGIN;

CREATE OR REPLACE FUNCTION public.shop_chat_is_owner(p_shop_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
    SELECT EXISTS (
        SELECT 1
        FROM public.shops s
        WHERE s.id = p_shop_id
          AND s.owner_id = auth.uid()
    );
$function$;

CREATE OR REPLACE FUNCTION public.shop_chat_is_participant(p_conversation_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path TO ''
AS $function$
    SELECT EXISTS (
        SELECT 1
        FROM public.shop_conversations c
        WHERE c.id = p_conversation_id
          AND (
              c.buyer_id = auth.uid()
              OR public.shop_chat_is_owner(c.shop_id)
          )
    );
$function$;

CREATE OR REPLACE FUNCTION public.shop_chat_delete_message_for_me(p_message_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
DECLARE
    v_buyer_id uuid;
    v_shop_id uuid;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Authentification requise';
    END IF;

    SELECT c.buyer_id, c.shop_id
    INTO v_buyer_id, v_shop_id
    FROM public.shop_messages m
    JOIN public.shop_conversations c
      ON c.id = m.conversation_id
    WHERE m.id = p_message_id;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Message introuvable';
    END IF;

    IF auth.uid() <> v_buyer_id
       AND NOT public.shop_chat_is_owner(v_shop_id) THEN
        RAISE EXCEPTION 'Accès refusé';
    END IF;

    IF auth.uid() = v_buyer_id THEN
        UPDATE public.shop_messages
        SET buyer_deleted_at = now()
        WHERE id = p_message_id
          AND deleted_for_everyone_at IS NULL
          AND buyer_deleted_at IS NULL;
    ELSE
        UPDATE public.shop_messages
        SET owner_deleted_at = now()
        WHERE id = p_message_id
          AND deleted_for_everyone_at IS NULL
          AND owner_deleted_at IS NULL;
    END IF;
END;
$function$;

CREATE OR REPLACE FUNCTION public.shop_chat_mark_read(p_conversation_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO ''
AS $function$
BEGIN
    IF auth.uid() IS NULL
       OR NOT public.shop_chat_is_participant(p_conversation_id) THEN
        RAISE EXCEPTION 'Accès refusé';
    END IF;

    UPDATE public.shop_messages
    SET read_at = now()
    WHERE conversation_id = p_conversation_id
      AND sender_id <> auth.uid()
      AND read_at IS NULL;
END;
$function$;

COMMIT;
