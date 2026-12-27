# 参数导出

自动生成，别手改。改完参数跑 `npm run params`；机器可读版在同目录 `params.json`，
地图生成的黄金值在 `test/fixtures/golden.json`。

## `core/balance`

| 参数 | 值 |
| --- | --- |
| `GAME_SECONDS_PER_REAL_SECOND` | `1200` |
| `DAY_GAME_SECONDS` | `86400` |
| `DAYS_PER_SEASON` | `5` |
| `START_GAME_SECONDS` | `28800` |
| `DEFAULT_MAP_SEED` | `20261113` |
| `TREES_PER_TILE` | `{"dense":[3,5],"sparse":[2,3]}` |
| `ROCKS_PER_TILE` | `{"rocky":[2,4],"gravel":[1,2]}` |
| `TERRAIN_KINDS` | `["standard","forest","lake","stone"]` |
| `DEFAULT_TERRAIN` | `"standard"` |
| `TERRAIN_PROFILES` | `{"small":{"standard":{"forestPerPatch":90,"forestPatchMin":5,"forestPatchMax":16,"lakeTiles":[16,31],"stoneTiles":[21,30],"lakePatchMin":5,"lakeTilesPerPiece":8,"lakeCenterDistance":4,"stoneCenterDistanceSteps":[5,4,4,3]},"forest":{"forestPerPatch":64,"forestPatchMin":7,"forestPatchMax":22,"lakeTiles":[16,31],"stoneTiles":[21,30],"lakePatchMin":5,"lakeTilesPerPiece":8,"lakeCenterDistance":4,"stoneCenterDistanceSteps":[5,4,4,3]},"lake":{"forestPerPatch":90,"forestPatchMin":5,"forestPatchMax":16,"lakeTiles":[16,32],"stoneTiles":[21,30],"lakePatchMin":5,"lakeTilesPerPiece":8,"lakeCenterDistance":4,"stoneCenterDistanceSteps":[5,4,4,3]},"stone":{"forestPerPatch":90,"forestPatchMin":5,"forestPatchMax":16,"lakeTiles":[16,31],"stoneTiles":[20,28],"lakePatchMin":5,"lakeTilesPerPiece":8,"lakeCenterDistance":4,"stoneCenterDistanceSteps":[5,4,4,3]}},"medium":{"standard":{"forestPerPatch":90,"forestPatchMin":5,"forestPatchMax":16,"lakeTiles":[26,52],"stoneTiles":[38,53],"lakePatchMin":8,"lakeTilesPerPiece":14,"lakeCenterDistance":6,"stoneCenterDistanceSteps":[7,6,5,4]},"forest":{"forestPerPatch":64,"forestPatchMin":7,"forestPatchMax":22,"lakeTiles":[26,52],"stoneTiles":[38,53],"lakePatchMin":8,"lakeTilesPerPiece":14,"lakeCenterDistance":6,"stoneCenterDistanceSteps":[7,6,5,4]},"lake":{"forestPerPatch":90,"forestPatchMin":5,"forestPatchMax":16,"lakeTiles":[28,56],"stoneTiles":[38,53],"lakePatchMin":8,"lakeTilesPerPiece":14,"lakeCenterDistance":6,"stoneCenterDistanceSteps":[7,6,5,4]},"stone":{"forestPerPatch":90,"forestPatchMin":5,"forestPatchMax":16,"lakeTiles":[26,52],"stoneTiles":[35,49],"lakePatchMin":8,"lakeTilesPerPiece":14,"lakeCenterDistance":6,"stoneCenterDistanceSteps":[7,6,5,4]}}}` |
| `FLAT_SHARE_MIN` | `0.25` |
| `FLAT_SHARE_MAX` | `0.32` |
| `WOOD_PER_TREE` | `[30,40]` |
| `STONE_PER_ROCK` | `[120,150]` |
| `CLAY_PER_DEPOSIT` | `[100,200]` |
| `IRON_ORE_PER_DEPOSIT` | `[120,150]` |
| `FISH_PER_TILE` | `{"lake":[60,120],"deeplake":[120,180]}` |
| `FISH_RECOVER_GAME_SECONDS` | `7200` |
| `SNOW_ACCUM_PER_HOUR` | `0.01` |
| `SNOW_MAX` | `0.2` |
| `SNOW_MELT_PER_HOUR` | `0.03` |

## `core/gameTime`

| 参数 | 值 |
| --- | --- |
| `CLOCK_STEP_SECONDS` | `600` |
| `DEFAULT_SPEED` | `1` |
| `GAME_SPEEDS` | `[1,2]` |

## `core/dayPhase`

| 参数 | 值 |
| --- | --- |
| `PHASE_CLOCK_SECONDS` | `{"dawn":21600,"day":43200,"dusk":64800,"night":79200}` |
| `DAWN_START_SECONDS` | `18000` |
| `DAY_START_SECONDS` | `25200` |
| `DUSK_START_SECONDS` | `61200` |
| `NIGHT_START_SECONDS` | `68400` |

## `core/season`

| 参数 | 值 |
| --- | --- |
| `SEASON_ORDER` | `["spring","summer","autumn","winter"]` |
| `DEFAULT_SEASON` | `"spring"` |
| `SEASON_FADE_SECONDS` | `1` |

## `core/weather`

| 参数 | 值 |
| --- | --- |
| `WEATHERS` | `["sunny","cloudy","rain","snow"]` |
| `DEFAULT_WEATHER` | `"sunny"` |
| `WEATHER_FADE_SECONDS` | `1.6` |

## `core/mapName`

| 参数 | 值 |
| --- | --- |
| `MAP_NAME_WORDS` | `["Willowbrook","Greenhollow","Brookhaven","Maplewood","Stonebridge","Ashenmere","Ravenscar","Elder Mill","Oakenford","Fernhill","Pebblewick","Cloverdale","Misty Vale","Hazelbury","Thornfield","Brightwater","Silverspring","Redwood Bend","Fairmeadow","Windmere","Starfall","Moonbrook","Sunhollow","Rainford","Snowbell","Cloudrest","Cedarwick","Birchgate","Pinehaven","Oakendale","Elmwood","Acorn Ridge","Berryford","Cherrybrook","Applecross","Plum Hollow","Reedhaven","Lakeshore","Riverbend","Hillcrest","Daleview","Meadowgate","Forest End","Heatherglen","Brackenhill","Clover Mill","Shoreside","Cove Landing","Isleview","Harborlight","Ashford","Briarwood","Cinder Hill","Dawnmere","Eastcliff","Foxglove","Glimmer Bay","Harveston","Ivybridge","Juniper Hill","Kestrel Vale","Larkhaven","Lindenwood","Millbrook","Nettlefield","Old Orchard","Pinecrest","Quarryside","Rosemead","Sagebrook","Thistlewood","Upland","Violet Bay","Wrenfield","Yarrowdale","Amberglen","Bramblewood","Copperhill","Dunewatch","Emberwick","Falcon Ridge","Goldleaf","Honeysuckle","Ironwood","Jade Harbor","Kingswell","Larkspur","Mossbank","Northgate","Oakhaven","Primrose","Quickwater","Ridgeway","Saltmarsh","Timberline","Umberfield","Verdant Vale","Wildrose","Yewgarden","Zephyr Cove"]` |
| `MAP_NAME_SALT` | `271` |

## `core/hex/coords`

| 参数 | 值 |
| --- | --- |
| `HEX_SIZE` | `1` |
| `HEX_CORNERS` | `[{"x":0.8660254037844387,"z":0.49999999999999994},{"x":6.123233995736766e-17,"z":1},{"x":-0.8660254037844385,"z":0.5000000000000003},{"x":-0.8660254037844388,"z":-0.4999999999999997},{"x":-1.8369701987210297e-16,"z":-1},{"x":0.8660254037844384,"z":-0.5000000000000004}]` |
| `NEIGHBOR_EVEN` | `[[1,0],[0,1],[-1,1],[-1,0],[-1,-1],[0,-1]]` |
| `NEIGHBOR_ODD` | `[[1,0],[1,1],[0,1],[-1,0],[0,-1],[1,-1]]` |

## `core/hex/terrain`

| 参数 | 值 |
| --- | --- |
| `TERRAIN_ORDER` | `["flat","meadow","grass","forest","rocky","gravel","lake","deeplake"]` |

## `core/hex/terrainForest`

| 参数 | 值 |
| --- | --- |
| `CENTER_DISTANCE_STEPS` | `[7,6,5]` |
| `LINKS_PER_PATCH` | `2` |
| `MAX_LINK_DISTANCE` | `10` |
| `MAX_LINK_PATH` | `16` |
| `DENSE_RADIUS` | `1` |
| `DENSE_NOISE` | `1.3` |
| `SPARSE_RADIUS` | `2.15` |
| `SPARSE_NOISE` | `1.45` |
| `HALO_MEADOW` | `2.8` |
| `CENTER_SALT` | `521288629` |
| `EDGE_SALT` | `1013904242` |
| `PATH_SALT` | `1779033703` |
| `HALO_BLOB_A_SALT` | `2654435769` |
| `HALO_BLOB_B_SALT` | `1374496523` |
| `HALO_SPECKLE_SALT` | `2246822507` |

## `core/hex/terrainStone`

| 参数 | 值 |
| --- | --- |
| `STONE_PATCH_COUNT` | `3` |
| `STONE_PATCH_MIN` | `3` |
| `STONE_COUNT_SALT` | `1359893119` |
| `STONE_CENTER_SALT` | `608135816` |
| `STONE_GROW_SALT` | `3084996962` |
| `STONE_SPECKLE_SALT` | `3735928559` |

## `core/hex/terrainLake`

| 参数 | 值 |
| --- | --- |
| `LAKE_PATCH_MIN_COUNT` | `2` |
| `LAKE_PATCH_MAX` | `3` |
| `LAKE_CENTER_ATTEMPTS` | `[24,16]` |
| `LAKE_DEEP_STEP` | `[0.5,0.8]` |
| `LAKE_COMPACT_MIN` | `2.5` |
| `LAKE_COUNT_SALT` | `1160258022` |
| `LAKE_CENTER_SALT` | `3041331479` |
| `LAKE_SPLIT_SALT` | `528734635` |
| `LAKE_SECOND_CENTER_SALT` | `1541459225` |
| `LAKE_ANGLE_SALT` | `3248222580` |
| `LAKE_SPECKLE_SALT` | `2600822924` |
| `LAKE_DEEP_SALT` | `2332991093` |

## `core/hex/mapShape`

| 参数 | 值 |
| --- | --- |
| `LOBE_AMP` | `0.65` |
| `EDGE_AMP` | `0.22` |
| `RADIAL_WIGGLE_AMP` | `0.06` |
| `DETAIL_AMP` | `0.02` |
| `MIN_RADIUS_SCALE` | `0.35` |
| `SUPERELLIPSE_P` | `3.5` |
| `MAX_DIST` | `0.99` |
| `EDGE_MARGIN_START` | `0.86` |
| `EDGE_MARGIN_K` | `8` |
| `CLEANUP_PASSES` | `4` |
| `AREA_FRACTION` | `[0.6,0.7]` |
| `FRACTION_SALT` | `2654435769` |
| `LOBE_SALT` | `1374496523` |
| `EDGE_SALT` | `2246822507` |
| `WIGGLE_SALT` | `668265263` |
| `DETAIL_SALT` | `3266489909` |
| `NOISE_FIELDS` | `{"lobe":{"freq":1.7,"offsetX":4.2,"offsetY":9.1,"salt":1374496523},"edge":{"freq":4.5,"offsetX":7.7,"offsetY":2.9,"salt":2246822507},"wiggle":{"freq":0.24,"offsetX":2.4,"offsetY":6.8,"salt":668265263},"detail":{"freq":0.41,"offsetX":11.3,"offsetY":3.1,"salt":3266489909}}` |

## `core/hex/mapSize`

| 参数 | 值 |
| --- | --- |
| `DEFAULT_MAP_SIZE` | `"small"` |
| `MAP_SIZES` | `{"small":{"cols":24,"rows":30},"medium":{"cols":32,"rows":40}}` |
| `MAP_SIZE_IDS` | `["small","medium"]` |

## `core/hex/trees`

| 参数 | 值 |
| --- | --- |
| `COVER_CHANCE` | `{"forest":1,"grass":0.7,"meadow":0.2,"rocky":0,"gravel":0,"lake":0,"deeplake":0,"flat":0}` |
| `FOREST_SPARSE` | `0.1` |
| `GROW_CHANCE` | `0.85` |
| `TREE_SPREAD` | `0.56` |
| `MIN_GAP` | `0.44` |
| `PLACE_TRIES` | `8` |
| `SCALE_MIN` | `0.8` |
| `SCALE_SPREAD` | `0.28` |
| `TREE_SCALE_MAX` | `1.08` |
| `TONE` | `{"dense":0,"sparse":1}` |
| `BEND` | `0.05` |
| `SWAY_AMP` | `0.0325` |
| `SWAY_AMP_SPREAD` | `0.045500000000000006` |
| `SWAY_RATE` | `2.028` |
| `SWAY_RATE_SPREAD` | `1.1440000000000001` |
| `TREE_SALT` | `668265263` |
| `TREE_PLACE_SALT` | `461845907` |
| `SWAY_SALT` | `1592594996` |
| `VARIANT_SALT` | `2654435761` |
| `WOOD_SALT` | `1369949138` |
| `YOUNG_SHARE` | `0.35` |
| `PLANTING_SALT` | `1831565813` |
| `PLANTING_COVER_SALT` | `1013904242` |
| `YOUNG_TREE_SCALE` | `0.45` |

## `core/hex/rocks`

| 参数 | 值 |
| --- | --- |
| `ROCK_TIER_COUNT` | `4` |
| `SCALE_MIN` | `0.45` |
| `SCALE_SPREAD` | `0.1` |
| `RING` | `{"single":0.02,"pair":0.3,"cluster":0.44}` |
| `ROCK_SALT` | `2654435769` |
| `ROCK_TIER_SALT` | `2135587861` |
| `STONE_SALT` | `728649497` |

## `core/hex/fish`

| 参数 | 值 |
| --- | --- |
| `FISH_SALT` | `1062874257` |
