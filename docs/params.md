# 参数导出

自动生成，别手改。改完参数跑 `npm run params`；机器可读版在同目录 `params.json`，
世界生成的黄金值在 `test/fixtures/golden.json`。

## `core/balance`

| 参数 | 值 |
| --- | --- |
| `GAME_SECONDS_PER_REAL_SECOND` | `1200` |
| `DAY_GAME_SECONDS` | `86400` |
| `DAYS_PER_SEASON` | `5` |
| `START_GAME_SECONDS` | `28800` |
| `VILLAGERS_PER_HOME` | `4` |
| `CAMP_UPGRADE_POP` | `4` |
| `CAMP_BUILD_SPEC` | `{"stageGameSeconds":600,"storage":600,"housing":4}` |
| `BUILD_SPECS` | `{"base-camp":{"stageGameSeconds":600,"storage":600,"housing":4},"grand-camp":{"stageGameSeconds":1800,"storage":600,"housing":8},"great-camp":{"stageGameSeconds":1800,"storage":600,"housing":12},"lumber-camp":{"stageGameSeconds":1800,"coverage":4,"jobs":2,"cost":{"wood":20}},"timber-camp":{"stageGameSeconds":1800,"coverage":4,"jobs":2},"sawmill":{"stageGameSeconds":1800,"jobs":3,"cost":{"wood":60,"stone":20}},"quarry":{"stageGameSeconds":1800,"coverage":4,"jobs":2,"cost":{"wood":40}},"stone-yard":{"stageGameSeconds":1800,"coverage":4,"jobs":2},"iron-mine":{"stageGameSeconds":1800,"coverage":4,"jobs":2,"cost":{"wood":100,"stone":20}},"clay-pit":{"stageGameSeconds":1800,"coverage":4,"jobs":2,"cost":{"wood":80,"stone":20}},"fishery":{"stageGameSeconds":1800,"coverage":1,"jobs":2,"cost":{"wood":20}},"warehouse":{"stageGameSeconds":1800,"jobs":1,"storage":1200,"cost":{"wood":50,"stone":10}},"market":{"stageGameSeconds":1800,"jobs":2,"cost":{"wood":80,"stone":20}},"smokehouse":{"stageGameSeconds":1800,"jobs":2,"cost":{"wood":60,"stone":10}},"brick-kiln":{"stageGameSeconds":1800,"jobs":3,"cost":{"wood":100,"clay":50,"stone":50}},"ranch":{"stageGameSeconds":1800,"coverage":4,"jobs":3,"cost":{"plank":100,"stone":60,"tools":10}},"loom":{"stageGameSeconds":1800,"jobs":2,"cost":{"plank":100,"brick":100,"tools":20}},"workshop":{"stageGameSeconds":1800,"jobs":3,"cost":{"wood":120,"stone":60,"metal":60}},"plantation":{"stageGameSeconds":1800,"jobs":2,"cost":{"wood":30,"stone":10}},"residence":{"stageGameSeconds":1800,"housing":4,"cost":{"wood":40}},"stone-residence":{"stageGameSeconds":1800,"housing":8},"migrant-camp":{"stageGameSeconds":1800,"storage":600,"housing":4,"cost":{"wood":120}}}` |
| `BUILD_STAGE_COUNT` | `2` |
| `CAMP_UPGRADE_COST` | `{"wood":100,"stone":20,"food":200}` |
| `GREAT_CAMP_UPGRADE_COST` | `{"wood":300,"stone":80,"food":400,"plank":80}` |
| `RESIDENCE_UPGRADE_COST` | `{"wood":50,"stone":50}` |
| `TECH_SPECS` | `[{"id":"tree-planting","cost":[{"kind":"wood","amount":100},{"kind":"coin","amount":30}]},{"id":"corn","cost":[{"kind":"food","amount":100},{"kind":"coin","amount":30}]},{"id":"tax","cost":[{"kind":"coin","amount":80}]}]` |
| `AGE3_TECH_SPECS` | `[{"id":"cabbage-head","cost":[{"kind":"food","amount":200},{"kind":"coin","amount":50}]},{"id":"wheat-ear","cost":[{"kind":"food","amount":300},{"kind":"coin","amount":60}]},{"id":"stone-residence","cost":[{"kind":"wood","amount":300},{"kind":"stone","amount":50},{"kind":"coin","amount":100}]},{"id":"bricks","cost":[{"kind":"clay","amount":300},{"kind":"stone","amount":50},{"kind":"coin","amount":100}]},{"id":"dig-stone","cost":[{"kind":"wood","amount":200},{"kind":"stone","amount":100},{"kind":"coin","amount":100}]},{"id":"tool-forge","cost":[{"kind":"wood","amount":300},{"kind":"metal","amount":100},{"kind":"coin","amount":120}]},{"id":"machinery","cost":[{"kind":"coin","amount":600}]},{"id":"stone-roads","cost":[{"kind":"stone","amount":300},{"kind":"brick","amount":80},{"kind":"coin","amount":300}]},{"id":"land1","cost":[{"kind":"coin","amount":400}]},{"id":"land2","cost":[{"kind":"coin","amount":600}]}]` |
| `TECH_CARD_SLOTS` | `3` |
| `LAND_CARD_IDS` | `["land1","land2"]` |
| `PLANTING_INTERVAL_GAME_DAYS` | `5` |
| `PLANTING_SPARSE_GAME_DAYS` | `8` |
| `PLANTING_DENSE_GAME_DAYS` | `12` |
| `MACHINERY_PRODUCTION_MULTIPLIER` | `1.1` |
| `TAX_PEOPLE_PER_GROUP` | `5` |
| `TAX_COINS_PER_GROUP` | `2` |
| `TAX_SETTLE_HOUR` | `12` |
| `DEFAULT_MAP_SEED` | `20261113` |
| `TREES_PER_TILE` | `{"dense":[3,5],"sparse":[2,3]}` |
| `ROCKS_PER_TILE` | `{"rocky":[2,4],"gravel":[1,2]}` |
| `TERRAIN_KINDS` | `["standard","forest","lake","stone"]` |
| `DEFAULT_TERRAIN` | `"standard"` |
| `TERRAIN_PROFILES` | `{"small":{"standard":{"forestPerPatch":90,"forestPatchMin":5,"forestPatchMax":16,"lakeTiles":[12,24],"stoneTiles":[14,20],"lakePatchMin":5,"lakeTilesPerPiece":8,"lakeCenterDistance":4,"stoneCenterDistanceSteps":[5,4,4,3]},"forest":{"forestPerPatch":64,"forestPatchMin":7,"forestPatchMax":22,"lakeTiles":[12,24],"stoneTiles":[14,20],"lakePatchMin":5,"lakeTilesPerPiece":8,"lakeCenterDistance":4,"stoneCenterDistanceSteps":[5,4,4,3]},"lake":{"forestPerPatch":90,"forestPatchMin":5,"forestPatchMax":16,"lakeTiles":[16,32],"stoneTiles":[14,20],"lakePatchMin":5,"lakeTilesPerPiece":8,"lakeCenterDistance":4,"stoneCenterDistanceSteps":[5,4,4,3]},"stone":{"forestPerPatch":90,"forestPatchMin":5,"forestPatchMax":16,"lakeTiles":[12,24],"stoneTiles":[20,28],"lakePatchMin":5,"lakeTilesPerPiece":8,"lakeCenterDistance":4,"stoneCenterDistanceSteps":[5,4,4,3]}},"medium":{"standard":{"forestPerPatch":90,"forestPatchMin":5,"forestPatchMax":16,"lakeTiles":[20,40],"stoneTiles":[25,35],"lakePatchMin":8,"lakeTilesPerPiece":14,"lakeCenterDistance":6,"stoneCenterDistanceSteps":[7,6,5,4]},"forest":{"forestPerPatch":64,"forestPatchMin":7,"forestPatchMax":22,"lakeTiles":[20,40],"stoneTiles":[25,35],"lakePatchMin":8,"lakeTilesPerPiece":14,"lakeCenterDistance":6,"stoneCenterDistanceSteps":[7,6,5,4]},"lake":{"forestPerPatch":90,"forestPatchMin":5,"forestPatchMax":16,"lakeTiles":[28,56],"stoneTiles":[25,35],"lakePatchMin":8,"lakeTilesPerPiece":14,"lakeCenterDistance":6,"stoneCenterDistanceSteps":[7,6,5,4]},"stone":{"forestPerPatch":90,"forestPatchMin":5,"forestPatchMax":16,"lakeTiles":[20,40],"stoneTiles":[35,49],"lakePatchMin":8,"lakeTilesPerPiece":14,"lakeCenterDistance":6,"stoneCenterDistanceSteps":[7,6,5,4]}}}` |
| `MEADOW_PROFILES` | `{"small":{"forestPerPatch":90,"forestPatchMin":0,"forestPatchMax":0,"lakeTiles":[6,12],"stoneTiles":[0,0],"lakePatchMin":3,"lakeTilesPerPiece":5,"lakeCenterDistance":4,"stoneCenterDistanceSteps":[5,4,4,3]},"medium":{"forestPerPatch":90,"forestPatchMin":0,"forestPatchMax":0,"lakeTiles":[10,20],"stoneTiles":[0,0],"lakePatchMin":5,"lakeTilesPerPiece":8,"lakeCenterDistance":6,"stoneCenterDistanceSteps":[7,6,5,4]}}` |
| `FLAT_SHARE_MIN` | `0.25` |
| `FLAT_SHARE_MAX` | `0.32` |
| `WOOD_PER_TREE` | `[30,40]` |
| `STONE_PER_ROCK` | `[120,150]` |
| `CLAY_PER_DEPOSIT` | `[100,200]` |
| `IRON_ORE_PER_DEPOSIT` | `[120,150]` |
| `FISH_PER_TILE` | `{"lake":[60,120],"deeplake":[120,180]}` |
| `FISH_RECOVER_GAME_SECONDS` | `7200` |
| `DEFAULT_RESOURCES` | `{"wood":65,"stone":0,"food":120,"fish":0,"plank":0,"smoked-fish":0,"coin":0,"clay":0,"brick":0,"metal":0,"tools":0,"wool":0,"cloth":0}` |
| `TRAIT_SPECS` | `[{"id":"fisher","buildings":["fishery"],"moodBase":60},{"id":"axer","buildings":["lumber-camp","timber-camp"],"moodBase":60},{"id":"mason","buildings":["quarry","stone-yard"],"moodBase":60},{"id":"green-thumb","buildings":["plantation"],"moodBase":60},{"id":"handy","buildings":["sawmill","smokehouse"],"moodBase":60},{"id":"optimist","buildings":[],"moodBase":70}]` |
| `TRAIT_MATCH_BONUS` | `1.25` |
| `MOOD_BASE` | `60` |
| `MOOD_MATCH_BONUS` | `10` |
| `MOOD_DROP` | `6` |
| `MOOD_RECOVER_UP` | `2` |
| `MOOD_RECOVER_DOWN` | `1` |
| `MOOD_LOW` | `20` |
| `VILLAGER_DEPARTURE_GAME_SECONDS` | `172800` |
| `GUEST_WAIT_GAME_SECONDS` | `86400` |
| `MOOD_RATE_FLOOR` | `0.5` |
| `MOOD_RATE_SPAN` | `120` |
| `MOOD_RATE_CEIL` | `1.25` |
| `MOOD_JITTER` | `1` |
| `FESTIVAL_DAY` | `4` |
| `FESTIVAL_HOUR` | `18` |
| `FESTIVAL_END_HOUR` | `24` |
| `FESTIVAL_FOOD` | `3` |
| `FESTIVAL_FUEL` | `2` |
| `FESTIVAL_COIN_RATE` | `[1,1.5]` |
| `FESTIVAL_MOOD` | `40` |
| `FESTIVAL_MOOD_MISSED` | `-10` |
| `FESTIVAL_XP` | `4` |
| `FESTIVAL_MARKET_RATE` | `1.5` |
| `OMEN_COLD_SPRING_GROW` | `1.2` |
| `OMEN_FISH_BOOM` | `1.5` |
| `OMEN_FISH_FAMINE` | `0.7` |
| `OMEN_AUTUMN_RAIN_GATHER` | `0.8` |
| `OMEN_FUEL_WARM` | `0.8` |
| `OMEN_FUEL_HARSH` | `1.2` |
| `PETITION_HOUR` | `9` |
| `PETITION_FIRST_GAME_SECONDS` | `86400` |
| `PETITION_GAP_GAME_SECONDS` | `518400` |
| `PETITION_LIFE_GAME_SECONDS` | `259200` |
| `PETITION_XP` | `6` |
| `PETITION_MOOD` | `5` |
| `PETITION_FAIL_MOOD` | `-10` |
| `DEFAULT_POPULATION` | `{"people":0,"capacity":0,"working":0,"jobs":0}` |
| `VILLAGER_DAY_START_HOUR` | `8` |
| `VILLAGER_DAY_END_HOUR` | `18` |
| `DEFAULT_WORK_HOURS` | `{"start":8,"end":18}` |
| `VILLAGER_TILE_GAME_SECONDS` | `900` |
| `VILLAGER_PICK_DISTANCE_WEIGHT` | `0.6` |
| `VILLAGER_PICK_TRAIT_WEIGHT` | `0.4` |
| `VILLAGER_WORK_WALK_MULTIPLIER` | `2` |
| `COMMUTE_HINT_GAME_SECONDS` | `14400` |
| `VILLAGER_CART_WALK_MULTIPLIER` | `1.5` |
| `CARAVAN_TILE_GAME_SECONDS` | `1350` |
| `CARAVAN_ARRIVE` | `{"season":"spring","day":2,"hour":10}` |
| `CARAVAN_DEPART` | `{"season":"autumn","day":4,"hour":16}` |
| `CARAVAN_CAMP_HOUR` | `18` |
| `TRADE_OFFER_COUNT` | `6` |
| `TRADE_SPECS` | `[{"kind":"wood","lot":20,"band":[2,4]},{"kind":"stone","lot":20,"band":[3,5]},{"kind":"food","lot":20,"band":[2,3]},{"kind":"fish","lot":20,"band":[2,3]},{"kind":"plank","lot":10,"band":[5,8]},{"kind":"smoked-fish","lot":10,"band":[4,6]},{"kind":"clay","lot":20,"band":[4,6]},{"kind":"brick","lot":10,"band":[10,16]},{"kind":"metal","lot":20,"band":[4,6]},{"kind":"tools","lot":10,"band":[10,16]},{"kind":"wool","lot":20,"band":[4,6]},{"kind":"cloth","lot":10,"band":[13,19]}]` |
| `TRADE_BUY_RATE` | `2` |
| `TRADE_BUY_MARKUP` | `1` |
| `ORDER_ITEM_MIN` | `2` |
| `ORDER_ITEM_MAX` | `3` |
| `ORDER_DAYS_MIN` | `8` |
| `ORDER_DAYS_MAX` | `15` |
| `ORDER_PRICE_RATE` | `2` |
| `ORDER_XP` | `5` |
| `DAILY_OUTPUT` | `{"wood":37,"stone":8.5,"food":40,"fish":17,"plank":5.7,"smoked-fish":5.7,"coin":0,"clay":17,"brick":3.8,"metal":8.5,"tools":3.8,"wool":10,"cloth":2.5}` |
| `VILLAGER_MEAL_GAME_SECONDS` | `28800` |
| `VILLAGER_WINTER_MEAL_GAME_SECONDS` | `21600` |
| `VILLAGER_FUEL_GAME_SECONDS` | `21600` |
| `VILLAGER_MEAL_SETTLE_GAME_SECONDS` | `3600` |
| `SMOKED_FISH_MEAL_VALUE` | `3` |
| `TREND_RATE_DEADBAND` | `0.3` |
| `COIN_TREND_DEADBAND` | `0.01` |
| `EXPERIENCE_MAX` | `100` |
| `EXPERIENCE_AGE_START_MAX` | `20` |
| `EXPERIENCE_AGE2_UNLOCK_CAP` | `20` |
| `EXPERIENCE_AGE3_UNLOCK_CAP` | `10` |
| `EXPERIENCE_UNLOCK_GAIN` | `10` |
| `EXPERIENCE_SETTLE_HOUR` | `4` |
| `EXPERIENCE_DAILY_GAIN` | `3` |
| `EXPERIENCE_CAMP_GAIN` | `20` |
| `EXPERIENCE_STARVE_HOURS` | `6` |
| `EXPERIENCE_UPKEEP_HOURS` | `12` |
| `CITY_GOAL_POPULATION` | `30` |
| `MILESTONE_SPECS` | `[{"id":"lumber-camp","age":1,"xp":4},{"id":"first-delivery","age":1,"xp":2},{"id":"quarry","age":1,"xp":4},{"id":"fishery","age":1,"xp":4},{"id":"plantation","age":1,"xp":4},{"id":"warehouse","age":1,"xp":4},{"id":"residence","age":1,"xp":4},{"id":"wood-stock","age":1,"xp":4,"target":150},{"id":"winter-stock","age":1,"xp":6},{"id":"winter-clean","age":1,"xp":6},{"id":"sawmill","age":2,"xp":4},{"id":"smokehouse","age":2,"xp":4},{"id":"first-trade","age":2,"xp":4},{"id":"plank-stock","age":2,"xp":3,"target":20},{"id":"smoked-stock","age":2,"xp":3,"target":20},{"id":"people-grown","age":2,"xp":4,"target":16},{"id":"coin-purse","age":2,"xp":4,"target":100},{"id":"grand-festival","age":2,"xp":4,"target":1},{"id":"new-land","age":3,"xp":4},{"id":"migrant-camp","age":3,"xp":3},{"id":"clay-pit","age":3,"xp":3},{"id":"iron-mine","age":3,"xp":3},{"id":"brick-kiln","age":3,"xp":4},{"id":"workshop","age":3,"xp":4},{"id":"brick-stock","age":3,"xp":4,"target":40},{"id":"tool-stock","age":3,"xp":4,"target":30},{"id":"stone-residence","age":3,"xp":4},{"id":"machinery","age":3,"xp":6}]` |
| `GATHER_CAPACITY` | `100` |
| `LUMBER_GATHER_GAME_SECONDS_WORK` | `1200` |
| `LUMBER_GATHER_GAME_SECONDS_IDLE` | `7200` |
| `CLAY_GATHER_GAME_SECONDS_WORK` | `3600` |
| `CLAY_GATHER_GAME_SECONDS_IDLE` | `7200` |
| `GATHER_BUBBLE_POINTS` | `4` |
| `QUARRY_GATHER_GAME_SECONDS_WORK` | `7200` |
| `QUARRY_GATHER_GAME_SECONDS_IDLE` | `14400` |
| `STONE_PIT_FRACTION` | `15` |
| `FISHERY_GATHER_GAME_SECONDS_WORK` | `3600` |
| `FISHERY_GATHER_GAME_SECONDS_IDLE` | `7200` |
| `CROP_GROW_GAME_SECONDS` | `64800` |
| `CROP_SPROUT_GAME_SECONDS` | `21600` |
| `BERRY_SPEC` | `{"yieldMin":20,"yieldMax":40,"harvestPerHour":4,"growGameSeconds":64800,"sproutGameSeconds":21600}` |
| `CORN_MULTIPLIER` | `1.5` |
| `CORN_SPEC` | `{"yieldMin":30,"yieldMax":60,"harvestPerHour":6,"growGameSeconds":64800,"sproutGameSeconds":21600}` |
| `CABBAGE_SPEED_MULTIPLIER` | `1.2` |
| `CABBAGE_SPEC` | `{"yieldMin":15,"yieldMax":25,"harvestPerHour":4.8,"growGameSeconds":54000,"sproutGameSeconds":18000}` |
| `WHEAT_HARVEST_MULTIPLIER` | `1.5` |
| `WHEAT_GROW_MULTIPLIER` | `0.8` |
| `WHEAT_SPEC` | `{"yieldMin":45,"yieldMax":90,"harvestPerHour":6,"growGameSeconds":81000,"sproutGameSeconds":27000}` |
| `CROP_SPECS` | `{"berry":{"yieldMin":20,"yieldMax":40,"harvestPerHour":4,"growGameSeconds":64800,"sproutGameSeconds":21600},"corn":{"yieldMin":30,"yieldMax":60,"harvestPerHour":6,"growGameSeconds":64800,"sproutGameSeconds":21600},"cabbage":{"yieldMin":15,"yieldMax":25,"harvestPerHour":4.8,"growGameSeconds":54000,"sproutGameSeconds":18000},"wheat":{"yieldMin":45,"yieldMax":90,"harvestPerHour":6,"growGameSeconds":81000,"sproutGameSeconds":27000}}` |
| `DEFAULT_PLANTATION_CROP` | `"berry"` |
| `SAWMILL_PROCESS_GAME_SECONDS_WORK` | `10800` |
| `SAWMILL_PROCESS_GAME_SECONDS_IDLE` | `21600` |
| `SAWMILL_RAW_CAPACITY` | `20` |
| `SAWMILL_FETCH_AT` | `10` |
| `SAWMILL_FETCH_AMOUNT` | `10` |
| `SMOKEHOUSE_PROCESS_GAME_SECONDS_WORK` | `10800` |
| `SMOKEHOUSE_PROCESS_GAME_SECONDS_IDLE` | `21600` |
| `SMOKEHOUSE_RAW_CAPACITY` | `20` |
| `SMOKEHOUSE_FETCH_AT` | `10` |
| `SMOKEHOUSE_FETCH_AMOUNT` | `10` |
| `BRICK_KILN_PROCESS_GAME_SECONDS_WORK` | `16200` |
| `BRICK_KILN_PROCESS_GAME_SECONDS_IDLE` | `32400` |
| `WORKSHOP_PROCESS_GAME_SECONDS_WORK` | `16200` |
| `WORKSHOP_PROCESS_GAME_SECONDS_IDLE` | `32400` |
| `RANCH_WOOL_GAME_SECONDS_WORK` | `8640` |
| `RANCH_WOOL_GAME_SECONDS_IDLE` | `17280` |
| `LOOM_PROCESS_GAME_SECONDS_WORK` | `16200` |
| `LOOM_PROCESS_GAME_SECONDS_IDLE` | `32400` |
| `CART_LOAD` | `10` |
| `CART_DELIVERY_MAX_EDGES` | `48` |
| `PLANTATION_CART_LOAD` | `20` |
| `CART_DEPART_JITTER` | `2` |
| `STONE_ROAD_SPEED` | `1.2` |
| `ROAD_SHORTCUT_MIN_SAVED` | `3` |
| `ROAD_SHORTCUT_RATIO` | `1.5` |
| `ROAD_SHORTCUT_MAX_LENGTH` | `10` |
| `ROAD_SHORTCUT_SPUR_RATIO` | `2` |
| `HOME_SUPPLY_KINDS` | `["plank","brick","tools"]` |
| `HOME_SUPPLY_CAPACITY` | `3` |
| `HOME_SUPPLY_BONUS` | `0.05` |
| `HOME_LUXURY_AGE` | `4` |
| `CLOTH_MOOD_BONUS` | `10` |
| `WINTER_COAT_MISS_PENALTY` | `10` |
| `HOME_SUPPLY_DECAY_PER_DAY` | `2` |
| `HOME_SUPPLY_DECAY_HOUR` | `3` |
| `WAREHOUSE_DISPATCH_START_HOUR` | `9` |
| `WAREHOUSE_DISPATCH_END_HOUR` | `18` |
| `WAREHOUSE_DELIVERY_RADIUS` | `48` |
| `WAREHOUSE_DELIVERY_STOP_GAME_SECONDS` | `1800` |
| `SNOW_ACCUM_PER_HOUR` | `0.01` |
| `SNOW_MAX` | `0.2` |
| `SNOW_MELT_PER_HOUR` | `0.03` |

## `core/gameTime`

| 参数 | 值 |
| --- | --- |
| `CLOCK_STEP_SECONDS` | `600` |
| `FESTIVAL_SEASON_SALT` | `3167` |
| `DEFAULT_SPEED` | `1` |
| `GAME_SPEEDS` | `[1,2]` |

## `core/omen`

| 参数 | 值 |
| --- | --- |
| `OMEN_WEIGHTS` | `[["cold-spring",1],["fish-boom",1],["fish-famine",1],["autumn-rain",1],["warm-winter",2],["harsh-winter",2]]` |
| `OMEN_TOTAL_WEIGHT` | `8` |
| `OMEN_SEASONS` | `{"cold-spring":"spring","fish-boom":"summer","fish-famine":"summer","autumn-rain":"autumn","warm-winter":"winter","harsh-winter":"winter"}` |
| `OMEN_SALT` | `7417` |

## `core/dayPhase`

| 参数 | 值 |
| --- | --- |
| `PHASE_CLOCK_SECONDS` | `{"dawn":19800,"day":43200,"dusk":63000,"night":79200}` |
| `DAWN_START_SECONDS` | `18000` |
| `DAY_START_SECONDS` | `21600` |
| `DUSK_START_SECONDS` | `61200` |
| `NIGHT_START_SECONDS` | `64800` |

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
| `SPELL_DAYS_MIN` | `0.5` |
| `SPELL_DAYS_MAX` | `2` |
| `SPELL_SALT` | `9227` |
| `BASE_WEIGHTS` | `{"spring":[0.45,0.35,0.2,0],"summer":[0.5,0.3,0.2,0],"autumn":[0.45,0.35,0.2,0],"winter":[0.45,0.35,0,0.2]}` |
| `OMEN_WEIGHTS` | `{"cold-spring":[0.25,0.35,0.15,0.25],"fish-boom":[0.25,0.45,0.3,0],"fish-famine":[0.7,0.25,0.05,0],"autumn-rain":[0.15,0.3,0.55,0],"warm-winter":[0.65,0.3,0,0.05],"harsh-winter":[0.2,0.3,0,0.5]}` |

## `core/resources`

| 参数 | 值 |
| --- | --- |
| `BASIC_RESOURCE_KINDS` | `["wood","stone","food","fish"]` |
| `AGE2_RESOURCE_KINDS` | `["plank","smoked-fish","coin"]` |
| `AGE3_RESOURCE_KINDS` | `["clay","brick","metal","tools","wool","cloth"]` |
| `AGE3_ROW2_KINDS` | `["plank","smoked-fish","clay","brick"]` |
| `AGE3_ROW3_KINDS` | `["metal","tools","coin"]` |
| `RESOURCE_KINDS` | `["wood","stone","food","fish","plank","smoked-fish","coin","clay","brick","metal","tools","wool","cloth"]` |
| `STORED_RESOURCE_KINDS` | `["wood","stone","food","fish","plank","smoked-fish","clay","brick","metal","tools","wool","cloth"]` |
| `EMPTY_RESOURCES` | `{"wood":0,"stone":0,"food":0,"fish":0,"plank":0,"smoked-fish":0,"coin":0,"clay":0,"brick":0,"metal":0,"tools":0,"wool":0,"cloth":0}` |
| `FLAT_TRENDS` | `{"wood":"flat","stone":"flat","food":"flat","fish":"flat","plank":"flat","smoked-fish":"flat","coin":"flat","clay":"flat","brick":"flat","metal":"flat","tools":"flat","wool":"flat","cloth":"flat"}` |
| `FORMAT_UNITS` | `["K","M","G","T","P"]` |

## `core/villagers`

| 参数 | 值 |
| --- | --- |
| `VILLAGER_NAMES` | `["Ada","Bram","Cora","Drew","Elsie","Finn","Greta","Hugo","Iris","Jory","Kira","Leo","Mabel","Nell","Otto","Pia","Quin","Rosa","Seth","Tess","Ulla","Vera","Wade","Wren","Yara","Zane","Alma","Bo","Cleo","Dara","Emil","Fran","Gil","Hana","Ines","Jon","Kit","Lena","Milo","Nora"]` |
| `NAME_SALT` | `6151` |
| `SEED_SALT` | `9157` |
| `TRAIT_SALT` | `4231` |
| `ARRIVAL_SALT` | `3313` |
| `VILLAGER_DOOR_RADIUS` | `0.7` |
| `VILLAGER_SPOT_SLOTS` | `4` |
| `VILLAGER_SPOT_RADIUS` | `0.4` |
| `SLOT_START_ANGLE` | `0.7853981633974483` |
| `SLOT_ANGLE_STEP` | `1.5707963267948966` |
| `SLOT_TURN_SALT` | `3319` |
| `SLOT_RADIUS_SALT` | `4423` |
| `SLOT_YAW_SALT` | `5527` |
| `VILLAGER_WORK_SLOTS` | `3` |
| `WORK_SLOT_SIDE` | `0.26` |
| `WORK_SLOT_FRONT` | `0.38` |
| `HARVEST_STAND_RADIUS` | `0.44` |
| `HARVEST_STAND_GAP` | `0.5` |
| `HARVEST_STAND_TURN` | `0.5235987755982988` |
| `HARVEST_STAND_EDGE` | `0.72` |
| `FISHING_EDGE` | `0.5` |

## `core/construction`

| 参数 | 值 |
| --- | --- |
| `PLACEABLE_BUILDINGS` | `["base-camp","grand-camp","great-camp","lumber-camp","timber-camp","sawmill","quarry","stone-yard","iron-mine","clay-pit","fishery","warehouse","market","smokehouse","brick-kiln","workshop","ranch","loom","plantation","residence","stone-residence","migrant-camp"]` |
| `PAUSABLE_BUILDINGS` | `["lumber-camp","timber-camp","quarry","stone-yard","fishery","plantation","sawmill","smokehouse","brick-kiln","workshop","ranch","loom"]` |
| `BUILD_MENU` | `{"gathering":["lumber-camp","quarry","iron-mine","clay-pit","ranch"],"food":["fishery","plantation"],"production":["sawmill","smokehouse","brick-kiln","workshop","loom"],"home":["warehouse","residence","market","migrant-camp"]}` |
| `AGE2_BUILDINGS` | `["sawmill","market","smokehouse"]` |
| `AGE3_BUILDINGS` | `["migrant-camp","iron-mine","clay-pit","ranch","loom"]` |
| `BUILDING_TECH` | `{"brick-kiln":"bricks","workshop":"tool-forge"}` |
| `SITE_STAGES` | `["foundation","construction","finished"]` |
| `FACING_YAW` | `1.0471975511965976` |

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

## `core/hex/harvest`

| 参数 | 值 |
| --- | --- |
| `LUMBER_GATHER` | `{"resource":"wood","workHours":{"start":8,"end":18},"workSeconds":1200,"idleSeconds":7200,"order":"nearest","exhaustible":true}` |
| `QUARRY_GATHER` | `{"resource":"stone","workHours":{"start":8,"end":18},"workSeconds":7200,"idleSeconds":14400,"order":"nearest","exhaustible":true}` |
| `GATHER_SPECS` | `{"lumber-camp":{"resource":"wood","workHours":{"start":8,"end":18},"workSeconds":1200,"idleSeconds":7200,"order":"nearest","exhaustible":true},"timber-camp":{"resource":"wood","workHours":{"start":8,"end":18},"workSeconds":1200,"idleSeconds":7200,"order":"nearest","exhaustible":true},"quarry":{"resource":"stone","workHours":{"start":8,"end":18},"workSeconds":7200,"idleSeconds":14400,"order":"nearest","exhaustible":true},"stone-yard":{"resource":"stone","workHours":{"start":8,"end":18},"workSeconds":7200,"idleSeconds":14400,"order":"nearest","exhaustible":true},"iron-mine":{"resource":"metal","workHours":{"start":8,"end":18},"workSeconds":7200,"idleSeconds":14400,"order":"nearest","exhaustible":true},"clay-pit":{"resource":"clay","workHours":{"start":8,"end":18},"workSeconds":3600,"idleSeconds":7200,"order":"nearest","exhaustible":true},"fishery":{"resource":"fish","workHours":{"start":8,"end":18},"workSeconds":3600,"idleSeconds":7200,"order":"fullest","pausesWhenFrozen":true}}` |
| `NO_CLAIMS` | `[]` |
| `STONE_PIT_TIMING` | `{"workHours":{"start":8,"end":18},"workSeconds":108000,"idleSeconds":216000}` |

## `core/hex/delivery`

| 参数 | 值 |
| --- | --- |
| `CART_EDGE_GAME_SECONDS` | `600` |
| `CART_DEPART_SEED_SALT` | `5291` |
| `CART_QUEUE_SEED_SALT` | `7331` |
