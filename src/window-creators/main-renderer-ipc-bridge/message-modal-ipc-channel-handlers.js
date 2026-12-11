'use strict'

const ModalIpcChannelHandlers = require('./modal-ipc-channel-handlers')

class MessageModalIpcChannelHandlers extends ModalIpcChannelHandlers {
  static channelName = 'messageModal'
}

module.exports = MessageModalIpcChannelHandlers
