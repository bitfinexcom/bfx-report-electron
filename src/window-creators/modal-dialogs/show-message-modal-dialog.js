'use strict'

const i18next = require('i18next')

const {
  showWindow
} = require('../../helpers/manage-window')
const {
  createNativeMessageDialog,
  MessageManager
} = require('./helpers')
const { createMessageModalWindow } = require('../')
const wins = require('../windows')
const WINDOW_NAMES = require('../window.names')
const MessageModalIpcChannelHandlers = require(
  '../main-renderer-ipc-bridge/message-modal-ipc-channel-handlers'
)

const { isMainWinAvailable } = require('../../helpers')

const messageManager = new MessageManager()
let msgModalWinPromise = null
let controller = null
let dialogPromise = null

const _showMessageBox = async (win, opts) => {
  const { title = '', message = '' } = opts ?? {}
  const type = 'info'
  const commonTitle = i18next.t('showMessageModalDialog.title')
  const { plainText, html } = messageManager
    .setMessage({ title, message })
    .getMessages()

  try {
    const args = {
      type,
      title: commonTitle,
      text: html,
      showConfirmButton: true,
      confirmButtonText: i18next.t('common.confirmButtonText'),
      textClassName: 'modal-dialog'
    }

    if (isMainWinAvailable(wins[WINDOW_NAMES.MESSAGE_MODAL_WINDOW])) {
      await MessageModalIpcChannelHandlers.sendFireModalEvent(null, args)
      await msgModalWinPromise

      return
    }

    msgModalWinPromise = createMessageModalWindow(
      args,
      {
        width: 500,
        height: 400
      }
    )

    try {
      await msgModalWinPromise
    } finally {
      msgModalWinPromise = null
    }
  } catch (err) {
    console.debug(err)

    // Back compatibility if no possible to create a browser window
    await _showNativeMessageDialog(
      win,
      { type, commonTitle, plainText }
    )
  }
}

const _showNativeMessageDialog = async (win, args) => {
  const { type, commonTitle, plainText } = args ?? {}

  if (controller) {
    controller.abort()

    // We wait for the OS to completely erase the old window from the screen
    try {
      await dialogPromise
    } catch (e) {}
  }

  controller = new AbortController()

  const currDialogPromise = createNativeMessageDialog(win, {
    type,
    buttons: [
      i18next.t('common.confirmButtonText')
    ],
    defaultId: 0,
    cancelId: 0,
    title: commonTitle,
    message: plainText,
    signal: controller.signal
  })
  dialogPromise = currDialogPromise

  try {
    await currDialogPromise
  } finally {
    if (dialogPromise === currDialogPromise) {
      dialogPromise = null
      controller = null
    }
  }
}

module.exports = async (win, opts) => {
  if (
    win &&
    typeof win === 'object' &&
    opts?.shouldParentWindowBeShown
  ) {
    await showWindow(win)
  }

  await _showMessageBox(win, opts)
}
