ALTER TABLE public.players
  ADD COLUMN IF NOT EXISTS render_poses TEXT[] NOT NULL DEFAULT '{}';

ALTER TABLE public.players DROP CONSTRAINT IF EXISTS players_render_poses_chk;
ALTER TABLE public.players
  ADD CONSTRAINT players_render_poses_chk CHECK (
    cardinality(render_poses) <= 29
    AND render_poses <@ ARRAY[
      'PoseER0', 'PhotoGroup13ER01', 'PoseER02', 'PoseER01',
      'HeartER0', 'PhotoGroup15ER0', 'PhotoGroupER01',
      'PhotoGroup6ER04', 'DCInkling2Pose', 'OTHInklin4Pose', 'OTHInklin3Pose',
      'PhotoGroup4ER01', 'PhotoGroupER5NV', 'PhotoGroupER4NV', 'PhotoGroup9ER03',
      'PhotoGroup9ER01', 'PhotoGroup8ER0', 'PhotoGroup5ER03', 'PhotoGroup5ER02',
      'PhotoGroup9ER0', 'PhotoGroup8ER03', 'PhotoGroup8ER02', 'PhotoGroup8ER01',
      'PhotoGroup5ER01', 'PhotoGroup18ER01', 'PhotoGroup18ER0', 'PhotoGroup16ER0',
      'PhotoGroup15ER01', 'ER0_SP'
    ]::text[]
  );

COMMENT ON COLUMN public.players.render_poses IS
  'Poses de render elegidas por el jugador (ids de la web). Vacío = automático. El worker solo usa estas.';
