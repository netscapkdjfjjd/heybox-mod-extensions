import type { IExtensionContext } from 'heybox-mod-api'
import {
  resolveMultiPlatformGamePath,
  type ExtensionQueryPathContext,
} from '@heybox-mod-extensions/shared-utils/platform'
import { EXECUTABLE, GAME_ID, GAME_NAME, MOD_PATH, NEXUS_GAME_DOMAIN, typeId } from './constants'
import { installers, installKind, testKind } from './installers'

export default async function main(context: IExtensionContext): Promise<boolean> {
  context.registerGame({
    id: GAME_ID,
    name: GAME_NAME,
    shortName: GAME_NAME,
    executable: EXECUTABLE,
    requiredFiles: [EXECUTABLE],
    queryPath: (queryCtx?: ExtensionQueryPathContext) => resolveMultiPlatformGamePath(
      context,
      { steamAppIds: [String(GAME_ID)] },
      queryCtx,
    ),
    modPath: '.',
    modPathIsRelative: true,
    queryModPath: () => '.',
    mergeMods: true,
    requiresCleanup: true,
    environment: { SteamAPPId: String(GAME_ID) },
    details: {
      steamAppId: GAME_ID,
      nexusGameDomainName: NEXUS_GAME_DOMAIN,
      customOpenModsPath: MOD_PATH,
    },
  })

  for (const { kind, priority, name } of installers) {
    const test = (files: string[], id: number | string) => testKind(kind, files, id)
    context.registerModType(
      typeId(kind),
      200 - priority,
      id => Number(id) === GAME_ID,
      () => '{gamePath}',
      (input: unknown) => {
        const files = Array.isArray(input) ? input : (input as { files?: unknown } | null)?.files
        return Array.isArray(files) && test(files.map(String), GAME_ID).supported
      },
      { name },
    )
    context.registerInstaller(typeId(kind), 200 - priority, test, files => installKind(kind, files))
  }
  return true
}
