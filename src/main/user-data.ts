import { join } from 'path'

/**
 * 本机数据目录名固定，不跟随应用显示名称变化。
 * Electron 默认用应用名推导 userData 目录，改名后既有数据会留在旧目录里，
 * 因此这里固定目录名，保证改名、换开发/打包方式都不会丢失本机数据。
 */
export const USER_DATA_DIR_NAME = 'taskhelper'

export function resolveUserDataPath(appDataPath: string): string {
  return join(appDataPath, USER_DATA_DIR_NAME)
}
