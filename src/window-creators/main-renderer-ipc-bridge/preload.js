'use strict'

const { contextBridge, ipcRenderer } = require('electron')

const CHANNEL_NAMES = {
  GENERAL: 'general',
  TRANSLATIONS: 'translations',
  MENU: 'menu',
  THEME: 'theme',
  AUTO_UPDATE: 'autoUpdate',
  MODAL: 'modal',
  ERROR_MODAL: 'errorModal',
  MESSAGE_MODAL: 'messageModal',
  REPORT_EXPORT: 'reportExport'
}

const GENERAL_INVOKE_METHOD_NAMES = {
  EXIT: 'exit',
  GET_TITLE: 'getTitle',
  MINIMIZE_LOADING_WINDOW: 'minimizeLoadingWindow',
  CLOSE_LOADING_WINDOW: 'closeLoadingWindow',
  MINIMIZE_STARTUP_LOADING_WINDOW: 'minimizeStartupLoadingWindow',
  CLOSE_STARTUP_LOADING_WINDOW: 'closeStartupLoadingWindow'
}
const GENERAL_EVENT_METHOD_NAMES = {
  ON_TRIGGER_ELECTRON_LOAD: 'onTriggerElectronLoad',
  ON_LOADING_DESCRIPTION: 'onLoadingDescription',
  ON_LOADING_BTN_STATES: 'onLoadingBtnStates',
  SEND_LOADING_DESCRIPTION_READY: 'sendLoadingDescriptionReady',
  ON_STARTUP_LOADING_DESCRIPTION: 'onStartupLoadingDescription',
  ON_STARTUP_LOADING_BTN_STATES: 'onStartupLoadingBtnStates',
  SEND_STARTUP_LOADING_DESCRIPTION_READY: 'sendStartupLoadingDescriptionReady',
  ON_NS: 'onNS'
}
const TRANSLATIONS_INVOKE_METHOD_NAMES = {
  SET_LANGUAGE: 'setLanguage',
  GET_LANGUAGE: 'getLanguage',
  GET_AVAILABLE_LANGUAGES: 'getAvailableLanguages',
  TRANSLATE: 'translate'
}
const MENU_INVOKE_METHOD_NAMES = {
  GET_MENU_TEMPLATE: 'getMenuTemplate',
  EXEC_MENU_CMD: 'execMenuCmd'
}
const MENU_EVENT_METHOD_NAMES = {
  ON_HIDE_MENU_EVENT: 'onHideMenuEvent',
  ON_RERENDER_MENU_EVENT: 'onRerenderMenuEvent'
}
const THEME_INVOKE_METHOD_NAMES = {
  SET_THEME: 'setTheme',
  GET_THEME: 'getTheme'
}
const AUTO_UPDATE_EVENT_METHOD_NAMES = {
  ON_FIRE_TOAST_EVENT: 'onFireToastEvent',
  ON_PROGRESS_TOAST_EVENT: 'onProgressToastEvent',
  SEND_TOAST_CLOSED_EVENT: 'sendToastClosedEvent'
}
const MODAL_INVOKE_METHOD_NAMES = {
  SET_WINDOW_HEIGHT: 'setWindowHeight'
}
const MODAL_EVENT_METHOD_NAMES = {
  ON_FIRE_TOAST_EVENT: 'onFireModalEvent',
  ON_CLOSE_MODAL_EVENT: 'onCloseModalEvent',
  SEND_MODAL_CLOSED_EVENT: 'sendModalClosedEvent'
}
const REPORT_EXPORT_INVOKE_METHOD_NAMES = {
  SHOW_ITEM_IN_FOLDER: 'showItemInFolder',
  GET_REPORT_FOLDER_WRITE_PERM: 'getReportFolderWritePerm'
}

const INVOKE_CHANNEL_MAP = new Map([
  [CHANNEL_NAMES.GENERAL, GENERAL_INVOKE_METHOD_NAMES],
  [CHANNEL_NAMES.TRANSLATIONS, TRANSLATIONS_INVOKE_METHOD_NAMES],
  [CHANNEL_NAMES.MENU, MENU_INVOKE_METHOD_NAMES],
  [CHANNEL_NAMES.THEME, THEME_INVOKE_METHOD_NAMES],
  [[
    CHANNEL_NAMES.MODAL,
    CHANNEL_NAMES.ERROR_MODAL,
    CHANNEL_NAMES.MESSAGE_MODAL
  ], MODAL_INVOKE_METHOD_NAMES],
  [CHANNEL_NAMES.REPORT_EXPORT, REPORT_EXPORT_INVOKE_METHOD_NAMES]
])
const EVENT_CHANNEL_MAP = new Map([
  [CHANNEL_NAMES.GENERAL, GENERAL_EVENT_METHOD_NAMES],
  [CHANNEL_NAMES.MENU, MENU_EVENT_METHOD_NAMES],
  [CHANNEL_NAMES.AUTO_UPDATE, AUTO_UPDATE_EVENT_METHOD_NAMES],
  [[
    CHANNEL_NAMES.MODAL,
    CHANNEL_NAMES.ERROR_MODAL,
    CHANNEL_NAMES.MESSAGE_MODAL
  ], MODAL_EVENT_METHOD_NAMES]
])

const getEventName = (channel, method) => {
  return `${channel}:${method}`
}

const invoke = (channel, method, args) => {
  const eventName = getEventName(channel, method)

  return ipcRenderer.invoke(eventName, args)
}

const on = (channel, method, cb) => {
  const eventName = getEventName(channel, method)

  if (typeof cb === 'function') {
    return ipcRenderer.on(eventName, (e, args) => cb(args))
  }

  return new Promise((resolve) => {
    ipcRenderer.once(eventName, (e, args) => resolve(args))
  })
}

const send = (channel, method, args) => {
  const eventName = getEventName(channel, method)

  return ipcRenderer.send(eventName, args)
}

const bfxReportElectronApi = {}

const addNSIfChannelArr = (channelName, methodName, getMethod) => {
  if (!Array.isArray(channelName)) {
    bfxReportElectronApi[methodName] = getMethod(channelName)

    return
  }

  for (const ns of channelName) {
    bfxReportElectronApi[ns] = bfxReportElectronApi[ns] ?? {}

    bfxReportElectronApi[ns][methodName] = getMethod(ns)
  }
}

for (const [channelName, invokeMethodNames] of INVOKE_CHANNEL_MAP) {
  for (const methodName of Object.values(invokeMethodNames)) {
    const getMethod = (ch) => (args) => {
      return invoke(ch, methodName, args)
    }

    addNSIfChannelArr(channelName, methodName, getMethod)
  }
}
for (const [channelName, eventMethodNames] of EVENT_CHANNEL_MAP) {
  for (const methodName of Object.values(eventMethodNames)) {
    const getMethod = (ch) => (args) => {
      if (methodName.startsWith('on')) {
        return on(ch, methodName, args)
      }
      if (methodName.startsWith('send')) {
        return send(ch, methodName, args)
      }
    }

    addNSIfChannelArr(channelName, methodName, getMethod)
  }
}

contextBridge.exposeInMainWorld(
  'bfxReportElectronApi',
  bfxReportElectronApi
)
