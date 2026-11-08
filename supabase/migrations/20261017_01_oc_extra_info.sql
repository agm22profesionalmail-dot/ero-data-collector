ALTER TABLE public.players
  ADD COLUMN IF NOT EXISTS oc_full_name   TEXT,
  ADD COLUMN IF NOT EXISTS oc_traits      TEXT,
  ADD COLUMN IF NOT EXISTS oc_description TEXT;

ALTER TABLE public.players DROP CONSTRAINT IF EXISTS players_oc_info_chk;
ALTER TABLE public.players
  ADD CONSTRAINT players_oc_info_chk CHECK (
    char_length(oc_full_name) <= 80
    AND char_length(oc_traits) <= 300
    AND char_length(oc_description) <= 1000
  );

COMMENT ON COLUMN public.players.oc_full_name IS
  'Nombre completo del OC. Solo se escribe vía player_set_oc_info y exige estar enlazado a un artista.';

-- Solo player_set_oc_info puede cambiar estas columnas; un UPDATE/INSERT directo las deja como estaban.
CREATE OR REPLACE FUNCTION public.players_guard_oc_info()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $$
BEGIN
  IF coalesce(current_setting('edc.oc_info', true), '') = '1' THEN
    RETURN NEW;
  END IF;
  IF TG_OP = 'INSERT' THEN
    NEW.oc_full_name := NULL;
    NEW.oc_traits := NULL;
    NEW.oc_description := NULL;
  ELSE
    NEW.oc_full_name := OLD.oc_full_name;
    NEW.oc_traits := OLD.oc_traits;
    NEW.oc_description := OLD.oc_description;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS players_guard_oc_info ON public.players;
CREATE TRIGGER players_guard_oc_info
  BEFORE INSERT OR UPDATE ON public.players
  FOR EACH ROW EXECUTE FUNCTION public.players_guard_oc_info();

CREATE OR REPLACE FUNCTION public.player_set_oc_info(
  p_player_id   UUID,
  p_full_name   TEXT,
  p_traits      TEXT,
  p_description TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1
      FROM public.players p
      JOIN public.player_artists pa ON pa.player_id = p.id AND pa.consent_at IS NOT NULL
     WHERE p.id = p_player_id AND p.user_id = auth.uid()
  ) THEN
    RAISE EXCEPTION 'character not linked to an artist' USING ERRCODE = '28000';
  END IF;

  PERFORM set_config('edc.oc_info', '1', true);
  UPDATE public.players
     SET oc_full_name   = nullif(btrim(coalesce(p_full_name, '')), ''),
         oc_traits      = nullif(btrim(coalesce(p_traits, '')), ''),
         oc_description = nullif(btrim(coalesce(p_description, '')), '')
   WHERE id = p_player_id;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.player_set_oc_info(UUID, TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.player_set_oc_info(UUID, TEXT, TEXT, TEXT) TO authenticated;

CREATE OR REPLACE FUNCTION public.artist_group(p_key TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public, extensions
AS $$
DECLARE
  v_artist_id UUID;
  v_mcp       BOOLEAN;
  v_players   JSONB;
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM auth.identities
     WHERE user_id = auth.uid() AND provider = 'discord'
  ) THEN
    RAISE EXCEPTION 'unauthorized' USING ERRCODE = '28000';
  END IF;

  SELECT a.id, coalesce(a.must_change_password, false)
    INTO v_artist_id, v_mcp
    FROM public.artists a
    JOIN auth.identities i ON i.user_id = auth.uid() AND i.provider = 'discord'
   WHERE a.access_key_hash IS NOT NULL
     AND a.access_key_hash = crypt(p_key, a.access_key_hash)
     AND a.discord_id = i.provider_id
     AND a.status = 'approved';

  IF v_artist_id IS NULL THEN
    RAISE EXCEPTION 'unauthorized' USING ERRCODE = '28000';
  END IF;

  IF v_mcp THEN
    RETURN jsonb_build_object('must_change_password', true, 'players', '[]'::jsonb);
  END IF;

  SELECT jsonb_agg(
    jsonb_build_object(
      'player_id',      p.id,
      'slot',           p.slot,
      'user_id',        p.user_id,
      'alias',          p.alias,
      'discord_id',     p.discord_id,
      'discord_name',   p.discord_name,
      'discord_avatar', p.discord_avatar,
      'x_username',     p.x_username,
      'x_avatar',       p.x_avatar,
      'banner_path',    p.banner_path,
      'oc_full_name',   p.oc_full_name,
      'oc_traits',      p.oc_traits,
      'oc_description', p.oc_description,
      'has_variant',    (pac.player_id IS NOT NULL),
      'variant_render', CASE WHEN pac.player_id IS NOT NULL
                          THEN p.user_id::text
                               || CASE WHEN p.slot > 0 THEN '/c' || p.slot::text ELSE '' END
                               || '/artist/' || v_artist_id::text || '.png' END,
      'sheet',          public.player_sheet(
                          coalesce(pac.player_type,          p.player_type),
                          coalesce(pac.skin_tone,            p.skin_tone),
                          coalesce(pac.eye_color,            p.eye_color),
                          coalesce(pac.color,                p.color),
                          coalesce(pac.hair,                 p.hair),
                          coalesce(pac.eye_brows,            p.eye_brows),
                          coalesce(pac.bottom,               p.bottom),
                          coalesce(pac.bottom_variation,     p.bottom_variation),
                          coalesce(pac.gear_head,            p.gear_head),
                          coalesce(pac.gear_head_variation,  p.gear_head_variation),
                          coalesce(pac.gear_cloth,           p.gear_cloth),
                          coalesce(pac.gear_cloth_variation, p.gear_cloth_variation),
                          coalesce(pac.gear_shoes,           p.gear_shoes),
                          coalesce(pac.gear_shoes_variation, p.gear_shoes_variation))
    )
    ORDER BY p.created_at, p.slot
  ) INTO v_players
  FROM public.player_artists pa
  JOIN public.players p ON p.id = pa.player_id
  LEFT JOIN public.player_artist_chars pac
         ON pac.player_id = p.id AND pac.artist_id = v_artist_id
  WHERE pa.artist_id = v_artist_id;

  RETURN jsonb_build_object(
    'must_change_password', false,
    'players',              coalesce(v_players, '[]'::jsonb)
  );
END;
$$;
REVOKE EXECUTE ON FUNCTION public.artist_group(TEXT) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.artist_group(TEXT) TO authenticated;
