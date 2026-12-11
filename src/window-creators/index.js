'use strict'

const { BrowserWindow, screen } = require('electron')
const path = require('node:path')

const WINDOW_NAMES = require('./window.names')
const wins = require('./windows')
const ipcs = require('../ipcs')
const {
  HOSTS,
  handleAppProtocol
} = require('./handle-app-protocol')
const WIN_LAYOUT_REGISTER = require('./layouts/win.layout.register')
const appStates = require('../app-states')
const windowStateKeeper = require('./window-state-keeper')
const {
  showLoadingWindow,
  hideLoadingWindow,
  setParentToLoadingWindow
} = require('./change-loading-win-visibility-state')
const {
  showWindow,
  hideWindow,
  centerWindow
} = require('../helpers/manage-window')
const {
  isBfxApiStaging,
  parseEnvValToBool,
  platformIdentifiers: {
    IS_MAC
  },
  envIdentifiers: {
    IS_DEV
  },
  isWaylandSession,
  openExternalUrl,
  isMainWinAvailable
} = require('../helpers')
const {
  shouldUrlBeOpened,
  setWinFullScreenAndMaximize
} = require('./helpers')
const MenuIpcChannelHandlers = require(
  './main-renderer-ipc-bridge/menu-ipc-channel-handlers'
)
const ThemeIpcChannelHandlers = require(
  './main-renderer-ipc-bridge/theme-ipc-channel-handlers'
)
const ModalIpcChannelHandlers = require(
  './main-renderer-ipc-bridge/modal-ipc-channel-handlers'
)
const ErrorModalIpcChannelHandlers = require(
  './main-renderer-ipc-bridge/error-modal-ipc-channel-handlers'
)
const MessageModalIpcChannelHandlers = require(
  './main-renderer-ipc-bridge/message-modal-ipc-channel-handlers'
)

const showNativeTitleBar = parseEnvValToBool(
  process.env.SHOW_NATIVE_TITLE_BAR
)

const loadURLPromise = handleAppProtocol()

const _createWindow = async (
  params,
  winProps
) => {
  const {
    host,
    layout,
    winName = WINDOW_NAMES.MAIN_WINDOW,
    didFinishLoadHook,
    shouldDevToolsBeShown
  } = params ?? {}
  const isMainWindow = winName === WINDOW_NAMES.MAIN_WINDOW

  const {
    bounds: {
      x: defaultX,
      y: defaultY
    },
    workAreaSize: {
      width: defaultWidth,
      height: defaultHeight
    }
  } = screen.getPrimaryDisplay()
  const props = {
    autoHideMenuBar: true,
    width: defaultWidth,
    height: defaultHeight,
    minWidth: 1000,
    minHeight: 650,
    x: defaultX,
    y: defaultY,
    icon: path.join(__dirname, '../../build/icons/512x512.png'),
    backgroundColor: ThemeIpcChannelHandlers.getWindowBackgroundColor(),
    show: false,
    ...winProps,

    webPreferences: {
      preload: path.join(__dirname, 'main-renderer-ipc-bridge/preload.js'),
      ...winProps?.webPreferences
    }
  }

  wins[winName] = new BrowserWindow(props)

  let manage = null
  let isMaximized = false
  let isFullScreen = false

  if (isMainWindow) {
    const windowState = windowStateKeeper({
      defaultWidth,
      defaultHeight
    })
    manage = windowState?.manage
    isMaximized = windowState?.isMaximized
    isFullScreen = windowState?.isFullScreen
    const {
      width,
      height,
      x,
      y
    } = windowState ?? {}

    wins[winName].setBounds({ x, y, width, height })
    setWinFullScreenAndMaximize(wins[winName], {
      show: props.show,
      isFullScreen,
      isMaximized
    })
  }

  wins[winName].on('closed', () => {
    wins[winName] = null

    if (
      !winProps?.modal &&
      ipcs.serverIpc &&
      typeof ipcs.serverIpc === 'object'
    ) {
      ipcs.serverIpc.kill('SIGINT')
    }
  })

  /*
   * The `ready-to-show` event doesn't always fire on wayland
   * https://github.com/electron/electron/issues/48859
   */
  const isReadyToShowPromise = isWaylandSession()
    ? null
    : new Promise((resolve) => {
      wins[winName].once('ready-to-show', resolve)
    })

  const loadURL = await loadURLPromise
  const didFinishLoadPromise = loadURL(
    wins[winName],
    { host, layout }
  )

  wins[winName].webContents.on('will-navigate', (event) => {
    if (!shouldUrlBeOpened(wins[winName], event.url)) {
      return
    }

    event.preventDefault()
    openExternalUrl(event.url)
  })
  wins[winName].webContents.setWindowOpenHandler(({ url }) => {
    if (!shouldUrlBeOpened(wins[winName], url)) {
      return { action: 'allow' }
    }

    openExternalUrl(url)

    return { action: 'deny' }
  })

  await Promise.all([
    isReadyToShowPromise,
    didFinishLoadPromise
  ])

  if (typeof didFinishLoadHook === 'function') {
    await didFinishLoadHook(wins[winName])
  }
  if (shouldDevToolsBeShown) {
    wins[winName].webContents.openDevTools({ mode: 'detach' })
  }

  const res = {
    isMaximized: isMaximized ?? wins[winName].isMaximized(),
    isFullScreen: isFullScreen ?? wins[winName].isFullScreen(),
    isMainWindow,
    manage,
    win: wins[winName]
  }

  if (isMainWindow) {
    await showLoadingWindow({
      shouldCloseBtnBeShown: true,
      shouldMinimizeBtnBeShown: true,
      noParent: true,
      windowName: WINDOW_NAMES.STARTUP_LOADING_WINDOW
    })
    wins[WINDOW_NAMES.STARTUP_LOADING_WINDOW].setAlwaysOnTop(true)

    return res
  }
  if (props.center) {
    centerWindow(wins[winName])
  }
  if (winName === WINDOW_NAMES.STARTUP_LOADING_WINDOW) {
    setParentToLoadingWindow({
      windowName: WINDOW_NAMES.STARTUP_LOADING_WINDOW
    })
  }

  await showWindow(wins[winName])

  return res
}

const _createChildWindow = async (
  params,
  opts
) => {
  const {
    layout,
    winName,
    didFinishLoadHook,
    shouldDevToolsBeShown
  } = params ?? {}
  const {
    width = 500,
    height = 500,
    noParent
  } = opts ?? {}

  const point = screen.getCursorScreenPoint()
  const { bounds } = screen.getDisplayNearestPoint(point)
  const x = Math.ceil(bounds.x + ((bounds.width - width) / 2))
  const y = Math.ceil(bounds.y + ((bounds.height - height) / 2))

  const winProps = await _createWindow(
    {
      host: HOSTS.STATIC,
      layout,
      winName,
      didFinishLoadHook,
      shouldDevToolsBeShown
    },
    {
      width,
      height,
      minWidth: 300,
      minHeight: 300,
      x,
      y,
      resizable: false,
      center: true,
      frame: false,

      // TODO: The reason for it related to the electronjs issue:
      // `[Bug]: Wrong main window hidden state on macOS when using 'parent' option`
      // https://github.com/electron/electron/issues/29732
      parent: (
        IS_MAC ||
        noParent
      )
        ? null
        : wins[WINDOW_NAMES.MAIN_WINDOW],
      alwaysOnTop: IS_MAC,

      ...opts
    }
  )

  winProps.win.on('closed', () => {
    if (opts?.modal) {
      return
    }
    if (
      wins[WINDOW_NAMES.MAIN_WINDOW] &&
      !wins[WINDOW_NAMES.MAIN_WINDOW].isDestroyed()
    ) {
      wins[WINDOW_NAMES.MAIN_WINDOW].close()
    }

    wins[WINDOW_NAMES.MAIN_WINDOW] = null
  })

  return winProps
}

const createMainWindow = async ({
  pathToUserData,
  pathToUserDocuments,
  pathToUserDownloads
}) => {
  const createMenu = require('../create-menu')
  const titleBarOverlayOpt = IS_MAC
    ? { titleBarOverlay: { height: 26 } }
    : {
        titleBarOverlay: {
          height: 40,
          color: ThemeIpcChannelHandlers.getWindowTitleBackgroundColor(),
          symbolColor: ThemeIpcChannelHandlers.getWindowTitleBackgroundColor(
            { isSymbolColor: true }
          )
        }
      }
  const titleBarOpts = showNativeTitleBar
    ? {}
    : {
        titleBarStyle: 'hidden',
        ...titleBarOverlayOpt
      }
  const winProps = await _createWindow(
    {
      host: HOSTS.REACT,
      shouldDevToolsBeShown: IS_DEV
    },
    titleBarOpts
  )
  const {
    win,
    manage,
    isMaximized,
    isFullScreen
  } = winProps

  win.on('closed', () => {
    if (
      wins[WINDOW_NAMES.LOADING_WINDOW] &&
      typeof wins[WINDOW_NAMES.LOADING_WINDOW] === 'object' &&
      !wins[WINDOW_NAMES.LOADING_WINDOW].isDestroyed()
    ) {
      wins[WINDOW_NAMES.LOADING_WINDOW].close()
    }
    if (
      wins[WINDOW_NAMES.STARTUP_LOADING_WINDOW] &&
      typeof wins[WINDOW_NAMES.STARTUP_LOADING_WINDOW] === 'object' &&
      !wins[WINDOW_NAMES.STARTUP_LOADING_WINDOW].isDestroyed()
    ) {
      wins[WINDOW_NAMES.STARTUP_LOADING_WINDOW].close()
    }

    wins[WINDOW_NAMES.LOADING_WINDOW] = null
    wins[WINDOW_NAMES.STARTUP_LOADING_WINDOW] = null
  })

  if (
    !showNativeTitleBar &&
    IS_MAC
  ) {
    win.on('enter-full-screen', () => {
      MenuIpcChannelHandlers
        .sendHideMenuEvent(win, { state: true })
    })
    win.on('leave-full-screen', () => {
      MenuIpcChannelHandlers
        .sendHideMenuEvent(win, { state: false })
    })
  }

  if (isBfxApiStaging()) {
    const title = wins[WINDOW_NAMES.MAIN_WINDOW].getTitle()

    wins[WINDOW_NAMES.MAIN_WINDOW]
      .setTitle(`${title} - BFX API STAGING USED`)
  }

  await createMenu({
    pathToUserData,
    pathToUserDocuments: IS_MAC
      ? pathToUserDownloads
      : pathToUserDocuments
  })

  appStates.isMainWinMaximized = isMaximized
  appStates.isMainWinFullScreen = isFullScreen

  manage(win)

  return winProps
}

const createLoadingWindow = async () => {
  const winProps = await _createChildWindow(
    {
      layout: WIN_LAYOUT_REGISTER.LOADING_WINDOW,
      winName: WINDOW_NAMES.LOADING_WINDOW
    },
    {
      width: 350,
      height: 350,
      maximizable: false,
      fullscreenable: false,
      parent: wins[WINDOW_NAMES.MAIN_WINDOW],
      modal: true
    }
  )

  return winProps
}

const createStartupLoadingWindow = async () => {
  const winProps = await _createChildWindow(
    {
      layout: WIN_LAYOUT_REGISTER.STARTUP_LOADING_WINDOW,
      winName: WINDOW_NAMES.STARTUP_LOADING_WINDOW
    },
    {
      width: 350,
      height: 350,
      maximizable: false,
      fullscreenable: false,
      noParent: true
    }
  )

  return winProps
}

const createModalWindow = async (args, opts) => {
  const IpcChannelHandlers = opts?.IpcChannelHandlers?.prototype instanceof ModalIpcChannelHandlers
    ? opts.IpcChannelHandlers
    : ModalIpcChannelHandlers
  const winName = opts?.winName ?? WINDOW_NAMES.MODAL_WINDOW
  const shouldDevToolsBeShown = opts?.shouldDevToolsBeShown
  const _parentWin = (
    winName !== WINDOW_NAMES.MODAL_WINDOW &&
    isMainWinAvailable(wins[WINDOW_NAMES.MODAL_WINDOW])
  )
    ? wins[WINDOW_NAMES.MODAL_WINDOW]
    : wins[WINDOW_NAMES.MAIN_WINDOW]
  const parentWin = (
    opts?.hasNoParentWin ||
    !isMainWinAvailable(_parentWin)
  )
    ? null
    : _parentWin

  const point = screen.getCursorScreenPoint()
  const { workArea } = screen.getDisplayNearestPoint(point)
  const { height: screenHeight } = workArea
  const maxHeight = Math.floor(screenHeight * 0.90)
  const width = opts?.width ?? 600
  const shouldWinBeClosedIfClickingOutside = (
    parentWin &&
    opts?.shouldWinBeClosedIfClickingOutside &&
    !shouldDevToolsBeShown
  )

  let closedEventPromise = {}
  const winProps = await _createChildWindow(
    {
      shouldDevToolsBeShown,
      layout: WIN_LAYOUT_REGISTER.MODAL_WINDOW,
      winName,
      didFinishLoadHook: async (win) => {
        if (shouldWinBeClosedIfClickingOutside) {
          win.once('blur', () => {
            if (
              winName === WINDOW_NAMES.MODAL_WINDOW &&
              isMainWinAvailable(wins[WINDOW_NAMES.ERROR_MODAL_WINDOW])
            ) {
              return
            }

            IpcChannelHandlers.sendCloseModalEvent(win)
          })
        }

        closedEventPromise = IpcChannelHandlers
          .sendFireModalEvent(win, args)
        await IpcChannelHandlers
          .isModalReadyToBeShownControlObj.promise
      }
    },
    {
      width,
      height: opts?.height ?? 200,
      minHeight: 200,
      maxHeight,
      maximizable: false,
      fullscreenable: false,
      minimizable: false,
      parent: parentWin,
      modal: !!parentWin
    }
  )
  const modalRes = await closedEventPromise

  if (
    winProps.win &&
    !winProps.win.isDestroyed()
  ) {
    const closedWinPromise = new Promise((resolve) => {
      winProps.win.once('closed', resolve)
    })
    winProps.win.hide()
    winProps.win.destroy()
    await closedWinPromise
  }

  return {
    winProps,
    modalRes
  }
}

const createErrorModalWindow = async (args, opts) => {
  return await createModalWindow(
    {
      icon: 'error',
      ...args
    },
    {
      ...opts,
      IpcChannelHandlers: ErrorModalIpcChannelHandlers,
      winName: WINDOW_NAMES.ERROR_MODAL_WINDOW
    }
  )
}

const createMessageModalWindow = async (args, opts) => {
  return await createModalWindow(
    {
      icon: 'info',
      ...args
    },
    {
      ...opts,
      IpcChannelHandlers: MessageModalIpcChannelHandlers,
      winName: WINDOW_NAMES.MESSAGE_MODAL_WINDOW
    }
  )
}

const createErrorWindow = async () => {
  const winProps = await _createChildWindow(
    {
      layout: WIN_LAYOUT_REGISTER.APP_INIT_ERROR,
      winName: WINDOW_NAMES.ERROR_WINDOW
    },
    {
      width: 500,
      height: 300,
      frame: false
    }
  )

  await hideLoadingWindow({ windowName: WINDOW_NAMES.LOADING_WINDOW })
  await hideLoadingWindow({ windowName: WINDOW_NAMES.STARTUP_LOADING_WINDOW })
  await hideWindow(wins[WINDOW_NAMES.MAIN_WINDOW])

  return winProps
}

module.exports = {
  createMainWindow,
  createErrorWindow,
  createLoadingWindow,
  createStartupLoadingWindow,
  createModalWindow,
  createMessageModalWindow,
  createErrorModalWindow
}
