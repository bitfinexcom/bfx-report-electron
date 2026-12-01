'use strict'

try {
  require('dotenv').config()
} catch (err) {}

const fs = require('fs')
const path = require('path')
const zlib = require('zlib')
const { promisify } = require('util')
const archiver = require('archiver')
const exec = promisify(require('child_process').exec)

const parseEnvValToBool = require(
  './src/helpers/parse-env-val-to-bool'
)
const {
  IS_MAC,
  IS_WIN,
  IS_LINUX
} = require('./src/helpers/platform-identifiers')

const electronEnvVars = {
  REPO_OWNER: 'bitfinexcom'
}
let electronEnvVarsFromFile = {}

const electronEnvFilePath = path.join(
  __dirname, 'electronEnv.json'
)
const electronEnvExampleFilePath = path.join(
  __dirname, 'electronEnv.json.example'
)

let hasElectronEnv = false
let hasNewElectronEnv = false

try {
  electronEnvVarsFromFile = require(electronEnvFilePath)
  Object.assign(electronEnvVars, electronEnvVarsFromFile)
  hasElectronEnv = true
} catch (err) {}

if (!hasElectronEnv) {
  try {
    electronEnvVarsFromFile = JSON.parse(
      fs.readFileSync(electronEnvExampleFilePath, 'utf8')
    )
    Object.assign(electronEnvVars, electronEnvVarsFromFile)
    fs.writeFileSync(
      electronEnvFilePath,
      JSON.stringify(electronEnvVars, null, 2),
      'utf8'
    )
    hasElectronEnv = true
  } catch (err) {}
}

if (process.env.REPO_OWNER) {
  electronEnvVars.REPO_OWNER = process.env.REPO_OWNER
}
if (electronEnvVars.REPO_OWNER !== electronEnvVarsFromFile.REPO_OWNER) {
  hasNewElectronEnv = true
}

if (hasNewElectronEnv) {
  try {
    fs.writeFileSync(
      electronEnvFilePath,
      JSON.stringify(electronEnvVars, null, 2),
      'utf8'
    )
  } catch (err) {}
}

let version
let zippedAppImageArtifactPath
let zippedMacArtifactPath
const appOutDirs = new Map()
const isNotarize = parseEnvValToBool(process.env.NOTARIZE)
const arch = process.env.ARCH ?? 'x64'

// DMG can be built only on MacOS
const macSpecificTargets = IS_MAC
  ? [
      { target: 'dmg', arch: [arch] },
      { target: 'zip', arch: [arch] }
    ]
  : []

/* eslint-disable no-template-curly-in-string */

const excludePrebuildsByOS = [
  ...(IS_MAC ? ['!**/better-sqlite3/prebuilds/{linux,win32}*'] : []),
  ...(IS_WIN ? ['!**/better-sqlite3/prebuilds/{darwin,linux}*'] : []),
  ...(IS_LINUX ? ['!**/better-sqlite3/prebuilds/{darwin,win32}*'] : [])
]

const nodeModulesFilter = [
  '**/*',
  '!**/*/{CHANGELOG.md,CHANGELOG,README.md,README,readme.md,readme}',
  '!**/*/{test,__tests__,tests,powered-test,example,examples}',
  '!**/*.d.ts',
  '!**/.bin',
  ...excludePrebuildsByOS
]

const getNodeModulesSubSources = (mainSource) => {
  const mainNodeModules = `${mainSource}/node_modules`
  const mainPath = path.join(__dirname, mainNodeModules)

  const deps = fs.readdirSync(
    mainPath,
    { withFileTypes: true }
  )

  return deps.reduce((accum, dirDirent) => {
    if (!dirDirent.isDirectory()) {
      return accum
    }

    const hasNodeModules = fs.readdirSync(
      path.join(mainPath, dirDirent.name),
      { withFileTypes: true }
    ).some((subDirDirent) => (
      subDirDirent.isDirectory() &&
      subDirDirent.name === 'node_modules'
    ))

    if (hasNodeModules) {
      const from = `${mainNodeModules}/${dirDirent.name}/node_modules`

      accum.push({ from, to: from, filter: nodeModulesFilter })
    }

    return accum
  }, [])
}

module.exports = {
  generateUpdatesFilesForAllChannels: true,
  npmRebuild: false,
  extends: null,
  asar: true,
  asarUnpack: [
    '**/bfx-reports-framework/node_modules/better-sqlite3/**/*'
  ],
  electronFuses: {
    enableCookieEncryption: true,
    enableNodeOptionsEnvironmentVariable: false,
    enableNodeCliInspectArguments: false,
    enableEmbeddedAsarIntegrityValidation: true,
    onlyLoadAppFromAsar: true,
    loadBrowserProcessSpecificV8Snapshot: false,
    grantFileProtocolExtraPrivileges: false
  },
  productName: 'Bitfinex Report',
  artifactName: 'BitfinexReport-${version}-' + arch + '-${os}.${ext}',
  appId: 'com.bitfinex.report',
  publish: {
    provider: 'github',
    repo: 'bfx-report-electron',
    owner: electronEnvVars.REPO_OWNER,
    vPrefixedTagName: true,
    channel: 'latest',

    // Available: 'draft', 'prerelease', 'release'
    releaseType: 'draft',
    updaterCacheDirName: 'bfx-report-electron-updater'
  },
  linux: {
    executableName: 'app',
    description: 'Bitfinex Report',
    maintainer: '<bitfinex.com>',
    category: 'Network',
    target: [
      'dir',
      'AppImage',
      'deb'
    ],
    executableArgs: [
      '--ozone-platform=x11',
      '--disable-features=WaylandWindowDecorations'
    ]
  },
  win: {
    target: [
      'dir',
      'nsis'
    ],
    verifyUpdateCodeSignature: false,
    requestedExecutionLevel: 'requireAdministrator'
  },
  mac: {
    type: 'distribution',
    hardenedRuntime: true,
    x64ArchFiles: '**/better-sqlite3/prebuilds/darwin-*.node',
    gatekeeperAssess: false,
    entitlements: 'build/entitlements.mac.plist',
    entitlementsInherit: 'build/entitlements.mac.plist',
    extendInfo: {
      NSDownloadsFolderUsageDescription: 'This app saves downloaded reports directly to your Downloads folder for your convenience',
      CFBundleLocalizations: ['en', 'es', 'ru', 'vi', 'zh_CN', 'zh_TW']
    },
    extraResources: [
      {
        from: 'build/locales',
        to: 'Resources',
        filter: ['*.lproj']
      }
    ],
    category: 'public.app-category.finance',
    minimumSystemVersion: '13',
    darkModeSupport: true,
    notarize: !!(
      IS_MAC &&
      isNotarize
    ),
    target: [
      { target: 'dir', arch: [arch] },
      ...macSpecificTargets
    ]
  },
  files: [
    '**/*',
    'build/icons',
    'build/locales',
    'build/icon.*',
    'build/loader.*',
    '!scripts${/*}',
    '!test/${/*}',
    '!electronEnv.json.example',
    '!e2e-test-report.xml',
    '!wdio.conf.js',

    '!bfx-report-ui',
    'bfx-report-ui/build',
    'bfx-report-ui/bfx-report-express/**/*',
    '!bfx-report-ui/bfx-report-express/config/default.json.example',
    '!bfx-report-ui/bfx-report-express/pm2.config.js',

    '!bfx-reports-framework/bfx-report-ui/${/*}',
    '!bfx-reports-framework/config/*/*.json.example',
    '!bfx-reports-framework/nginx-configs/${/*}',
    '!bfx-reports-framework/terraform/${/*}',
    '!bfx-reports-framework/test/${/*}',
    '!bfx-reports-framework/scripts/${/*}',
    '!bfx-reports-framework/*/*.sh',
    '!bfx-reports-framework/*.sh',
    '!bfx-reports-framework/.mocharc.json',
    '!bfx-reports-framework/node_modules/phantomjs-prebuilt',
    '!bfx-reports-framework/node_modules/puppeteer',

    '!**/.dockerignore',
    '!**/*Dockerfile*',
    '!**/*docker-compose*',
    '!**/.env',
    '!**/.env.example',
    '!**/README.md',
    '!**/LICENSE.md',
    '!**/.gitmodules',
    '!**/.npmrc',
    '!**/.mocharc.json',
    '!**/.github/${/*}',
    {
      from: 'bfx-reports-framework/node_modules',
      to: 'bfx-reports-framework/node_modules',
      filter: nodeModulesFilter
    },
    {
      from: 'bfx-report-ui/bfx-report-express/node_modules',
      to: 'bfx-report-ui/bfx-report-express/node_modules',
      filter: nodeModulesFilter
    },
    ...getNodeModulesSubSources('bfx-reports-framework'),
    ...getNodeModulesSubSources('bfx-report-ui/bfx-report-express')
  ],
  async afterPack (context) {
    const {
      appOutDir,
      outDir
    } = context

    await fs.promises.access(appOutDir, fs.constants.F_OK)

    try {
      await exec(`chmod -fR a+xwr ${outDir}`)
    } catch (err) {
      console.error(err)
    }

    version = context.packager.appInfo.version
    appOutDirs.set(
      context.packager.platform.buildConfigurationKey,
      appOutDir
    )
  },
  async afterAllArtifactBuild (buildResult) {
    const {
      outDir,
      artifactPaths,
      platformToTargets,
      configuration: { publish: { channel } }
    } = buildResult
    const macBlockmapFilePaths = []

    for (const [platform, targets] of platformToTargets) {
      const {
        buildConfigurationKey: targetPlatform
      } = platform

      if (!appOutDirs.has(targetPlatform)) {
        throw new Error('ERR_APP_DIST_DIR_IS_NOT_DEFINED')
      }

      if (
        targetPlatform === 'mac' &&
        !targets.has('zip')
      ) {
        targets.set('zip', {})
      }

      for (const [targetName] of targets) {
        const ext = targetName === 'nsis'
          ? 'exe'
          : targetName
        const foundAppFilePath = artifactPaths.find((path) => (
          new RegExp(`${arch}.*${targetPlatform}.*${ext}$`, 'i').test(path)
        ))
        const appFilePath = foundAppFilePath ?? path.join(
          outDir,
          `BitfinexReport-${version}-${arch}-${targetPlatform}.${ext}`
        )

        if (
          // Outside darwin zip release can't be built successfully
          !IS_MAC &&
          targetPlatform === 'mac' &&
          targetName === 'zip'
        ) {
          zippedMacArtifactPath = appFilePath
          macBlockmapFilePaths.push(
            `${appFilePath}.blockmap`,
            path.join(outDir, `${channel}-mac.yml`)
          )

          require('./scripts/node/make-mac-app-update-yml')
          await new Promise((resolve, reject) => {
            try {
              const output = fs.createWriteStream(appFilePath)
              const archive = archiver('zip', {
                zlib: { level: zlib.constants.Z_BEST_COMPRESSION }
              })

              output.on('close', resolve)
              output.on('error', reject)
              archive.on('error', reject)
              archive.on('warning', reject)

              archive.pipe(output)
              archive.directory(appOutDirs.get(targetPlatform), false)

              archive.finalize()
            } catch (err) {
              reject(err)
            }
          })
          require('./scripts/node/generate-mac-zipand-blockmap')

          console.log('Mac release has been zipped successfully')
        }
        if (
          targetPlatform === 'linux' &&
          targetName === 'appimage'
        ) {
          zippedAppImageArtifactPath = path.join(
            outDir,
            `BitfinexReport-${version}-${arch}-${targetPlatform}.AppImage.zip`
          )
          await new Promise((resolve, reject) => {
            try {
              const output = fs.createWriteStream(zippedAppImageArtifactPath)
              const archive = archiver('zip', {
                zlib: { level: zlib.constants.Z_BEST_COMPRESSION }
              })

              output.on('close', resolve)
              output.on('error', reject)
              archive.on('error', reject)
              archive.on('warning', reject)

              archive.pipe(output)
              archive.append(
                fs.createReadStream(appFilePath),
                { name: path.basename(appFilePath), mode: 0o777 }
              )

              archive.finalize()
            } catch (err) {
              reject(err)
            }
          })

          console.log('AppImage release has been zipped successfully')
        }

        await fs.promises.access(appFilePath, fs.constants.F_OK)

        try {
          await fs.promises.chmod(appFilePath, '777')
        } catch (err) {
          console.error(err)
        }
      }
    }

    const macFiles = macBlockmapFilePaths.length > 0
      ? [zippedMacArtifactPath, ...macBlockmapFilePaths]
      : []
    const linuxFiles = zippedAppImageArtifactPath
      ? [zippedAppImageArtifactPath]
      : []

    return [
      ...macFiles,
      ...linuxFiles
    ]
  }
}
