'use strict'

const showAboutModalDialog = require('./show-about-modal-dialog')
const showErrorModalDialog = require('./show-error-modal-dialog')
const showMessageModalDialog = require('./show-message-modal-dialog')
const createNativeMessageDialog = require(
  './helpers/create-native-message-dialog'
)

module.exports = {
  showAboutModalDialog,
  showErrorModalDialog,
  showMessageModalDialog,
  createNativeMessageDialog
}
