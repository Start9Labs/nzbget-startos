import { FileHelper, z } from '@start9labs/start-sdk'
import { sdk } from '../sdk'

export const defaultSubfolder = 'nzbget'
export const storeJson = FileHelper.json(
  { base: sdk.volumes.startos, subpath: 'store.json' },
  z.looseObject({
    storage: z
      .enum(['filebrowser', 'nextexplorer', 'volume'])
      .nullable()
      .catch(null),
    subfolder: z.string().catch(defaultSubfolder),
    // A volume's name can change; its id cannot.
    sharedVolumeId: z.string().nullable().catch(null),
    incompleteOnLocal: z.boolean().catch(false),
    // Volume id to the name last synchronized into NZBGet's recorded paths.
    sharedVolumeNames: z.record(z.string(), z.string()).catch({}),
    integrationPassword: z.string().nullable().catch(null),
  }),
)
