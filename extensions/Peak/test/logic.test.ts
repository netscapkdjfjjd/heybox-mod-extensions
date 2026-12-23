import assert from 'node:assert/strict'
import main from '../src/index'
import { EXECUTABLE, GAME_ID, NEXUS_GAME_DOMAIN, typeId } from '../src/constants'
import { installKind, installers, testKind, type Kind } from '../src/installers'

let passed = 0

function sample(kind: Kind, files: string[], destinations: string[]) {
  const matches = installers.filter(i => testKind(i.kind, files, GAME_ID).supported).map(i => i.kind)
  assert.deepEqual(matches, [kind])
  assert.ok(!testKind(kind, files, 1).supported)
  const result = installKind(kind, files)
  assert.equal(result.modType, typeId(kind))
  assert.deepEqual(result.instructions.map(i => i.destination), destinations)
  assert.ok(result.instructions.every(i => files.includes(i.source)))
  passed++
}

const runtimeFiles = ['.doorstop_version', 'BepInEx/core/BepInEx.dll', 'BepInEx/config/BepInEx.cfg',
  'BepInEx/plugins/', 'doorstop_config.ini', 'doorstop_libs/libdoorstop_x64.so', 'winhttp.dll']
sample('bepinex', [...runtimeFiles.filter(f => !f.endsWith('/')).map(f => `PEAK-BepInEx-5.4.23.3/${f}`),
  'README.md', 'manifest.json', 'icon.png'], runtimeFiles.filter(f => !f.endsWith('/')))
sample('bepinex', ['winhttp.dll', 'doorstop_config.ini', 'README.md', 'BepInEx/config/README.md'],
  ['winhttp.dll', 'doorstop_config.ini', 'BepInEx/config/README.md'])
sample('bepinex', ['Pack/BepInEx/plugins/Foo.dll', 'Pack/BepInEx/config/Foo.cfg', 'Pack/winhttp.dll'],
  ['BepInEx/plugins/Foo.dll', 'BepInEx/config/Foo.cfg', 'winhttp.dll'])
sample('bepinex', ['Outer\\Pack\\WINHTTP.DLL', 'Outer\\Pack\\doorstop_libs\\data', 'Outer/README.md'],
  ['WINHTTP.DLL', 'doorstop_libs/data'])
assert.throws(() => installKind('bepinex', ['a/winhttp.dll', 'b/winhttp.dll']), /Multiple/)
assert.throws(() => installKind('bepinex', ['BepInEx/core/BepInEx.dll']), /Incomplete/)
assert.ok(!testKind('bepinex', ['a/winhttp.dll', 'b/winhttp.dll'], GAME_ID).supported)
passed += 3

sample('plugin', ['MyMod/MyMod.dll', 'MyMod/MyMod.xml', 'MyMod/README.md'],
  ['BepInEx/plugins/MyMod.dll', 'BepInEx/plugins/MyMod.xml'])
sample('plugin', ['plugins/MyMod/MyMod.dll', 'plugins/MyMod/assets/data.bin'],
  ['BepInEx/plugins/MyMod/MyMod.dll', 'BepInEx/plugins/MyMod/assets/data.bin'])
sample('plugin', ['PEAK/BepInEx/plugins/Foo.dll', 'PEAK/BepInEx/config/Foo.cfg', 'PEAK/BepInEx/plugins/Foo/data.bin'],
  ['BepInEx/plugins/Foo.dll', 'BepInEx/config/Foo.cfg', 'BepInEx/plugins/Foo/data.bin'])
sample('plugin', ['Foo.dll', 'Foo.cfg', 'assets/data.bin'],
  ['BepInEx/plugins/Foo.dll', 'BepInEx/config/Foo.cfg', 'BepInEx/plugins/assets/data.bin'])
sample('plugin', ['BepInEx/core/BepInEx.dll', 'BepInEx/plugins/Foo.dll'], ['BepInEx/plugins/Foo.dll'])
sample('plugin', ['Pack\\BEPINEX\\Plugins\\Foo.DLL'], ['BepInEx/plugins/Foo.DLL'])
sample('plugin', ['plugins/Foo.dll', 'patchers/Bar.dll'], ['BepInEx/plugins/Foo.dll', 'BepInEx/patchers/Bar.dll'])
sample('plugin', ['BepInEx/Foo/Foo.dll'], ['BepInEx/plugins/Foo/Foo.dll'])

sample('patcher', ['Pack/patchers/MyPatcher.dll', 'Pack/patchers/MyPatcher.pdb'],
  ['BepInEx/patchers/MyPatcher.dll', 'BepInEx/patchers/MyPatcher.pdb'])
sample('patcher', ['Pack/BepInEx/patchers/MyPatcher.dll', 'Pack/BepInEx/config/MyPatcher.cfg'],
  ['BepInEx/patchers/MyPatcher.dll', 'BepInEx/config/MyPatcher.cfg'])

sample('config', ['Pack/config/MyMod.cfg', 'Pack/config/MyMod.json'],
  ['BepInEx/config/MyMod.cfg', 'BepInEx/config/MyMod.json'])
sample('config', ['MyMod.cfg'], ['BepInEx/config/MyMod.cfg'])
sample('config', ['Pack/BepInEx/config/MyMod.cfg', 'Pack/README.md'], ['BepInEx/config/MyMod.cfg'])
sample('config', ['Pack/BepInEx/Foo.cfg'], ['BepInEx/config/Foo.cfg'])

assert.throws(() => installKind('plugin', ['plugins/Foo.dll', 'BepInEx/plugins/foo.dll']), /Conflicting/)
assert.throws(() => installKind('bepinex', ['Pack/winhttp.dll', 'Pack/BepInEx/Config/Foo.cfg', 'Pack/BepInEx/config/foo.cfg']), /Conflicting/)
passed += 2

for (const bad of ['../evil.dll', '/evil.dll', '\\evil.dll', 'C:\\evil.dll', 'foo/../../evil.dll',
  'foo/NUL.dll', 'foo.dll:stream', 'foo./evil.dll']) {
  assert.ok(installers.every(i => !testKind(i.kind, ['Foo.dll', bad], GAME_ID).supported))
  assert.throws(() => installKind('plugin', ['Foo.dll', bad]), /Unsafe/)
  passed++
}
assert.ok(installers.every(i => !testKind(i.kind, ['README.md', 'icon.png'], GAME_ID).supported))
assert.ok(!testKind('config', ['BepInEx/core/BepInEx.dll', 'BepInEx/config/BepInEx.cfg'], GAME_ID).supported)
assert.throws(() => installKind('plugin', ['README.md']), /No supported/)
passed += 3

const configInstruction = installKind('config', ['Pack/config/Foo.cfg']).instructions[0]
assert.equal(configInstruction.verification, 'exists')
assert.equal(configInstruction.conflictPolicy, 'overwrite')
const doorstopInstruction = installKind('bepinex', ['Pack/winhttp.dll', 'Pack/doorstop_config.ini']).instructions
  .find(i => i.destination === 'doorstop_config.ini')!
assert.equal(doorstopInstruction.verification, 'exists')
assert.equal(doorstopInstruction.conflictPolicy, 'overwrite')
passed += 1

async function run() {
  let game: any
  const types: any[] = []
  const registrations: any[] = []
  const context: any = {
    registerGame: (value: any) => { game = value },
    registerModType: (...value: any[]) => types.push(value),
    registerInstaller: (...value: any[]) => registrations.push(value),
    registerExtensionAction: () => {},
    api: {
      util: {
        GameStoreHelper: {
          findByAppId: async (appId: number | string) => {
            assert.equal(Number(appId), GAME_ID)
            return { gamePath: 'C:/Games/PEAK' }
          },
        },
      },
    },
  }
  assert.equal(await main(context), true)
  assert.equal(game.id, GAME_ID)
  assert.equal(game.name, 'PEAK')
  assert.equal(game.executable, EXECUTABLE)
  assert.deepEqual(game.requiredFiles, [EXECUTABLE])
  assert.deepEqual(game.environment, { SteamAPPId: String(GAME_ID) })
  assert.equal(game.details.steamAppId, GAME_ID)
  assert.equal(game.details.nexusGameDomainName, NEXUS_GAME_DOMAIN)
  assert.equal(game.details.customOpenModsPath, 'BepInEx/plugins')
  assert.equal(await game.queryPath(), 'C:/Games/PEAK')
  assert.equal(await game.queryPath({ gamePath: 'D:/ManualPEAK' }), 'D:/ManualPEAK')
  assert.equal(types.length, 4)
  assert.equal(registrations.length, 4)
  assert.deepEqual(registrations.map(r => r[0]).sort(), installers.map(i => typeId(i.kind)).sort())
  const pluginType = types.find(t => t[0] === typeId('plugin'))
  assert.equal(pluginType[1], 150)
  assert.equal(pluginType[2](GAME_ID), true)
  assert.equal(pluginType[2](1), false)
  assert.equal(pluginType[3]({}), '{gamePath}')
  assert.equal(pluginType[4](['Foo.dll']), true)
  assert.equal(pluginType[4]({ files: ['plugins/Foo.dll'] }), true)
  assert.equal(pluginType[4](['README.md']), false)
  const pluginInstaller = registrations.find(r => r[0] === typeId('plugin'))
  assert.equal(pluginInstaller[2](['Foo.dll'], GAME_ID).supported, true)
  assert.equal(pluginInstaller[3](['Foo.dll']).modType, typeId('plugin'))
  passed += 14
  console.log(`PEAK: ${passed} checks passed (4 installers, registration, Nexus metadata).`)
}
run().catch(error => { console.error(error); process.exitCode = 1 })
