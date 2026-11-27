import { describe, expect, it } from 'vitest'
import { APP_NAME } from '../shared/app-name'
import { resolveUserDataPath } from './user-data'

describe('本机数据目录', () => {
  it('与应用显示名称无关，改名后仍指向同一个目录', () => {
    const appData = '/Users/test/Library/Application Support'

    const path = resolveUserDataPath(appData)

    expect(path).toBe('/Users/test/Library/Application Support/taskhelper')
    expect(path).not.toContain(APP_NAME)
  })
})
