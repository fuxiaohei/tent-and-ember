/**
 * 绵羊的动作名：素材样张与渲染端的关节树共用这一份词表。
 *
 * 只产出一个类型，不依赖 three / DOM / models。
 */

/** 走路 / 吃草 / 趴着休息 */
export type SheepAction = 'walk' | 'graze' | 'rest'
