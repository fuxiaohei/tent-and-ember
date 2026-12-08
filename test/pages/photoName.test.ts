/**
 * 照片文件名：镇名净化、格式与年 / 日不补零。
 */
import { describe, expect, it } from 'vitest'
import { photoFileName } from '@src/pages/home/photoName'

describe('photoFileName', () => {
  it('空格 / 斜杠 / 冒号折成 -，空名回 town，格式 镇名-yN-季-dN.png 且年日不补零', () => {
    expect(photoFileName('Hillcrest', 2, 'summer', 3)).toBe('Hillcrest-y2-summer-d3.png')
    expect(photoFileName('Hill crest/a:b', 2, 'summer', 3)).toBe(
      'Hill-crest-a-b-y2-summer-d3.png',
    )
    expect(photoFileName('   ', 2, 'summer', 3)).toBe('town-y2-summer-d3.png')
    expect(photoFileName('Hillcrest', 12, 'winter', 30)).toBe('Hillcrest-y12-winter-d30.png')
  })
})
