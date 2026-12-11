/**
 * 村民的动作名：素材样张与渲染端的关节树共用这一份词表。
 *
 * 只产出一个类型，不依赖 three / DOM / models。
 */

/** 站着待机、走路、推车送货、围火欢呼，以及干活的六样（伐木 / 采石 / 钓鱼 / 摘果 / 挖黏土 / 建造） */
export type VillagerAction =
  | 'idle'
  | 'walk'
  | 'cart'
  | 'cheer'
  | 'chop'
  | 'quarry'
  | 'fish'
  | 'harvest'
  | 'clay'
  | 'build'
