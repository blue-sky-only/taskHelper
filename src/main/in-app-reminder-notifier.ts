export interface ReminderListWindow {
  isDestroyed(): boolean
  webContents: { send(channel: 'reminders:notifications-changed'): void }
}

export function createInAppReminderNotifier(
  getWindow: () => ReminderListWindow | null
): () => void {
  return () => {
    const window = getWindow()
    if (!window || window.isDestroyed()) return
    window.webContents.send('reminders:notifications-changed')
  }
}
