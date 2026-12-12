import { sdk } from './sdk'

export const { createBackup, restoreInit } = sdk.setupBackups(async () =>
  sdk.Backups.ofVolumes('main', 'startos').setOptions({
    exclude: ['/tmp', '/log', '/intermediate'],
  }),
)
