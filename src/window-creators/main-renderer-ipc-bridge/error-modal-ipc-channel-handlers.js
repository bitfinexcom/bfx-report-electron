'use strict'

const ModalIpcChannelHandlers = require('./modal-ipc-channel-handlers')

class ErrorModalIpcChannelHandlers extends ModalIpcChannelHandlers {
  static channelName = 'errorModal'

  static modalClosedEventHandlerSet = new Set()
  static isModalReadyToBeShownControlObj = {
    promise: Promise.resolve(),
    resolve: () => {}
  }
}

module.exports = ErrorModalIpcChannelHandlers
