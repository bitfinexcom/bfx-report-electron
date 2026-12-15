'use strict'

const ModalIpcChannelHandlers = require('./modal-ipc-channel-handlers')

class MessageModalIpcChannelHandlers extends ModalIpcChannelHandlers {
  static channelName = 'messageModal'

  static modalClosedEventHandlerSet = new Set()
  static isModalReadyToBeShownControlObj = {
    promise: Promise.resolve(),
    resolve: () => {}
  }
}

module.exports = MessageModalIpcChannelHandlers
