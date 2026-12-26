// For dialogs that mount only while open. close() restores focus before Vue removes the node.
export const vModal = {
  mounted(el) { el.showModal?.() },
  beforeUnmount(el) { if (el.open) el.close() }
}
