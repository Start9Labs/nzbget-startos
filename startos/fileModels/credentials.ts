import { FileHelper, z } from '@start9labs/start-sdk'
import { sdk } from '../sdk'

/**
 * Dependents mount only `public`; the admin password stays private.
 *
 * `downloadPath` is the completed-download root inside a file manager's
 * volume, null otherwise. `sharedVolume` is set instead when downloads go to a
 * StartOS shared volume; a dependent needs its own grant to that volume and
 * mounts it at `/mnt/volumes/<volume name>` itself.
 */
export const credentialsShape = z.looseObject({
  username: z.string(),
  password: z.string(),
  downloadPath: z.string().nullable().catch(null),
  sharedVolume: z
    .looseObject({ id: z.string(), subpath: z.string() })
    .nullable()
    .catch(null),
})

export const credentialsFile = FileHelper.json(
  { base: sdk.volumes.public, subpath: 'credentials.json' },
  credentialsShape,
)
