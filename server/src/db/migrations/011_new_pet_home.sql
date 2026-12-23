-- New pictures for the pet and its home. Outfits, looks and furniture that no longer exist can't be shown any more,
-- so the coins spent on them go back to the student, once. Nothing is deleted: purchases and inventory stay as they were.
WITH back AS (
  INSERT INTO reward_ledger (id, student_id, source_key, xp, coins, bond, reason, created_at)
  SELECT 'rl_home_' || p.student_id, p.student_id, 'refund:new-home', 0, SUM(p.price), 0, 'Coins back for older pet items',
         to_char(now() AT TIME ZONE 'utc', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
  FROM purchases p JOIN student_stats s ON s.student_id = p.student_id
  WHERE p.item_code IN (
    'outfit_bowtie', 'outfit_scarf', 'outfit_hoodie', 'outfit_sweater', 'outfit_raincoat', 'outfit_overalls', 'outfit_kimono', 'outfit_cape',
    'outfit_astronaut', 'hat_beanie', 'hat_flowers', 'hat_beret', 'hat_party', 'hat_straw', 'hat_grad', 'hat_wizard',
    'hat_crown', 'acc_glasses', 'acc_sunglasses', 'acc_headphones', 'acc_backpack', 'acc_wings', 'decor_window', 'decor_window_curtains',
    'decor_window_round', 'decor_frame_heart', 'decor_poster_planet', 'decor_clock', 'decor_garland', 'decor_lamp_mobile', 'decor_lamp_pendant', 'decor_fairy_lights',
    'decor_plant', 'decor_cactus', 'decor_sunflower', 'decor_cabinet', 'decor_bed', 'decor_sofa', 'decor_bookshelf', 'decor_rug',
    'decor_rug_round', 'decor_rug_star', 'decor_sign_meow', 'decor_cushion', 'decor_toybox', 'seasonal_pumpkin', 'seasonal_pumpkins', 'seasonal_santa',
    'seasonal_sweater_snow', 'seasonal_wreath', 'seasonal_tree', 'seasonal_snowman', 'seasonal_lanterns', 'dog_beagle', 'dog_shiba', 'dog_husky',
    'rabbit_snow', 'rabbit_chocolate', 'rabbit_dutch', 'rabbit_cinnamon', 'rabbit_lilac', 'wall_lavender', 'wall_mint', 'wall_peach',
    'wall_night', 'wall_sakura', 'floor_wood', 'floor_tiles', 'floor_grass', 'floor_cloud', 'room_window', 'room_round_window',
    'room_shuttered_window', 'room_arched_window', 'room_cork_board', 'room_wall_clock', 'room_arched_mirror', 'room_autumn_wreath', 'room_book_shelf_wall', 'room_plant_shelf_wall',
    'room_floor_lamp', 'room_fairy_lights_wall', 'room_monstera', 'room_cactus', 'room_hanging_pothos', 'room_festive_tree', 'room_study_desk', 'room_side_table',
    'room_desk_chair', 'room_wooden_chair', 'room_armchair', 'room_loveseat', 'room_book_stack', 'room_mug', 'room_table_lamp', 'room_alarm_clock',
    'room_candle', 'room_globe', 'room_blossom_vase', 'room_snow_globe', 'room_cosy_bed', 'room_dresser', 'room_cube_storage', 'room_tall_bookshelf',
    'room_wardrobe', 'room_tv_stand', 'room_fireplace', 'room_round_rug', 'room_striped_runner', 'room_toy_basket'
  )
  GROUP BY p.student_id HAVING SUM(p.price) > 0
  ON CONFLICT DO NOTHING
  RETURNING student_id, coins
)
UPDATE student_stats s SET coins = s.coins + back.coins FROM back WHERE s.student_id = back.student_id;
