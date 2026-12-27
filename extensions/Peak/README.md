# PEAK

- Steam AppID: `3527290`
- Nexus Mods 游戏域名: `peak`（`details.nexusGameDomainName`）
- manifest `api_version`: `2.0.0`（类型依赖 `heybox-mod-api` 仍为 `1.17.0`）
- 加载器：BepInEx 5（Mono），所有类型部署目标统一为 `{gamePath}`，安装指令使用完整的游戏根目录相对路径。
- 游戏可执行文件：`PEAK.exe`；默认自定义 Mod 路径：`BepInEx/plugins`。

## 安装规则

以 `winhttp.dll` 为整体 BepInEx 运行时锚点：去掉其父目录前缀，把运行时目录内的内容复制到游戏根目录。多个 `winhttp.dll` 变体拒绝安装。Nexus 页面常见的 README、manifest、icon、preview 等发布元数据不部署。

| kind / 优先级 | tester 条件 | installer 行为（相对游戏根目录） |
| --- | --- | --- |
| bepinex / 199 | 唯一 `winhttp.dll` | 复制锚点目录内的运行时、doorstop 配置和内置插件；保留隐藏文件及子目录 |
| plugin / 150 | 其他含 .dll、或显式 `plugins` / `BepInEx/plugins` 的包 | DLL 及附属资源到 `BepInEx/plugins`，显式目录结构优先；配置到 `BepInEx/config` |
| patcher / 160 | 显式 `patchers` / `BepInEx/patchers` 且无插件 | 到 `BepInEx/patchers`，配置到 `BepInEx/config` |
| config / 170 | 显式 `config` / `BepInEx/config` 或仅含根级 .cfg | 到 `BepInEx/config` |

明确目录布局先于散装文件判断；支持 `plugins/Foo/Foo.dll`、`BepInEx/plugins/Foo.dll`、根目录散装 DLL 及混合插件/patcher/配置包。散装的根级 `.cfg` 进入 `BepInEx/config`，其他附属文件跟随 DLL 保留相对层级。随插件夹带的 `BepInEx/core` 和 Doorstop 核心文件会跳过，避免误装加载器。

路径校验会拒绝绝对路径、越界、NTFS ADS、保留设备名、目录尾斜杠和目标重名；兼容 Windows 分隔符与大小写差异。配置文件和 `doorstop_config.ini` 使用 exists 校验与 overwrite 冲突策略，以便 BepInEx 更新默认配置；这不表示永远不覆盖用户配置。

## Nexus Mods 与前置

本扩展按 Nexus Mods 的 PEAK 游戏页面（`peak`）注册，不依赖 Thunderstore 的包 ID。Nexus 上大量 PEAK Mod 以散装 DLL 或 `BepInEx/plugins` 形式分发，另有一些压缩包自带完整 BepInEx 5 运行时。

当前没有可确认的 Nexus/小黑盒站内全局 BepInEx 前置 Mod ID，因此不注册 `setup` 前置检查和虚假的 `modId`。首次安装纯插件包前，需要先安装官方 BepInEx 5 发行包（压缩包内包含 `winhttp.dll`）或任一自带运行时的 Mod；本扩展可以把这类压缩包按 bepinex 类型安装。加载器缺失时插件不会生效。

## 未覆盖

不移植 Vortex UI、r2modman 配置导入、自动联网下载、版本更新器或 FOMOD 多选向导。包内包含多个运行时/架构变体时需先选择一个变体。依赖其他 Mod 的插件仍由平台依赖声明处理。

## 验证

- `node extensions/Peak/test/run-tests.mjs`：49 项检查通过
- `node internal/build/build.mjs Peak --local`：官方构建脚本通过
- 已在真实小黑盒客户端中导入并启用 Nexus 的 PEAK Unlimited 压缩包，由扩展部署到 `BepInEx/plugins`。
- 补齐 BepInEx 5 运行时后，从小黑盒客户端启动 PEAK，BepInEx 日志确认 `PEAKUnlimited` 已加载。
