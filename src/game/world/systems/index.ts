/**
 * 世界的系统与顺序：每帧按 `gameSchedule` 跑一遍。
 */
import { schedule } from '@src/ecs'
import {
  advanceTime,
  placeBuilding,
  setSitePause,
  upgradeCamp,
  upgradeGreatCamp,
  upgradeLumberCamp,
  upgradeQuarry,
  upgradeResidence,
} from '@src/game/world/systems/build'
import { updateCaravan } from '@src/game/world/systems/caravan'
import { buyResources, deliverOrder, tradeResources } from '@src/game/world/systems/trade'
import { assignJobs, growPopulation } from '@src/game/world/systems/population'
import {
  fishRecovery,
  gatherResources,
  growPlantations,
  processSmokehouse,
  processBrickKiln,
  processWorkshop,
  processRanch,
  processLoom,
  processTimber,
  setPlantationCrop,
} from '@src/game/world/systems/production'
import { deliverResources, registerWarehouses } from '@src/game/world/systems/logistics'
import { settleSupplies } from '@src/game/world/systems/supplies'
import { consumeResources, setMealPlan } from '@src/game/world/systems/consumption'
import { updateSnowCover } from '@src/game/world/systems/snowCover'
import { confirmFestival, holdFestival } from '@src/game/world/systems/festival'
import { settlePetitions } from '@src/game/world/systems/petition'
import { settleMood } from '@src/game/world/systems/mood'
import { arriveVillagers, departVillagers, settleGuests } from '@src/game/world/systems/migration'
import { growPlantings } from '@src/game/world/systems/planting'
import { buyTech, refreshOffer, settleTax } from '@src/game/world/systems/tech'
import { unlockLand } from '@src/game/world/systems/expansion'
import { settleMilestones } from '@src/game/world/systems/milestones'
import { settleCityGoals } from '@src/game/world/systems/cityGoals'

export const gameSchedule = schedule(
  advanceTime,
  updateSnowCover,
  updateCaravan,
  fishRecovery,
  placeBuilding,
  setSitePause,
  upgradeCamp,
  upgradeGreatCamp,
  upgradeLumberCamp,
  upgradeQuarry,
  upgradeResidence,
  tradeResources,
  buyResources,
  deliverOrder,
  refreshOffer,
  buyTech,
  unlockLand,
  growPopulation,
  assignJobs,
  setPlantationCrop,
  growPlantations,
  growPlantings,
  gatherResources,
  processTimber,
  processSmokehouse,
  processBrickKiln,
  processWorkshop,
  processRanch,
  processLoom,
  registerWarehouses,
  deliverResources,
  settleSupplies,
  setMealPlan,
  confirmFestival,
  consumeResources,
  settleMood,
  departVillagers,
  arriveVillagers,
  settleGuests,
  holdFestival,
  settlePetitions,
  settleTax,
  settleMilestones,
  settleCityGoals,
)
