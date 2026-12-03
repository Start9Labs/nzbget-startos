import { manifest as filebrowserManifest } from 'filebrowser-quantum-startos/startos/manifest'
import { manifest as nextexplorerManifest } from 'nextexplorer-startos/startos/manifest'
import { nzbgetConf } from './fileModels/nzbget.conf'
import { storeJson } from './fileModels/store.json'
import { i18n } from './i18n'
import { sdk } from './sdk'
import {
  adminUsername,
  integrationUsername,
  prepareScript,
  renamedVolumePaths,
  sharedVolumePath,
  storageMountpoints,
  uiPort,
  validSubfolder,
} from './utils'

export const main = sdk.setupMain(async ({ effects }) => {
  console.info(i18n('Starting NZBGet!'))
  const store = await storeJson
    .read((s) => ({
      storage: s.storage,
      subfolder: s.subfolder,
      sharedVolumeId: s.sharedVolumeId,
      incompleteOnLocal: s.incompleteOnLocal,
      integrationPassword: s.integrationPassword,
    }))
    .const(effects)
  const password = await nzbgetConf
    .read((c) => c.ControlPassword)
    .const(effects)
  if (!password)
    throw new Error(i18n('Set the admin password before signing in'))
  if (
    !store?.storage ||
    !validSubfolder(store.subfolder) ||
    (store.storage === 'volume' && !store.sharedVolumeId)
  )
    throw new Error(i18n('Choose shared storage for downloads'))
  if (
    store.storage !== 'volume' &&
    !(await sdk
      .getServiceManifest(effects, store.storage, (m) => m !== null)
      .const())
  )
    throw new Error(
      i18n(
        'Selected storage is not installed. Install it or change the download location.',
      ),
    )
  if (!store.integrationPassword)
    throw new Error('Missing integration password')

  let mounts = sdk.Mounts.of()
    .mountVolume({
      volumeId: 'main',
      subpath: null,
      mountpoint: '/config',
      readonly: false,
    })
    .mountAssets({ subpath: null, mountpoint: '/assets', type: 'directory' })
  // Shared files keep the same absolute paths in downloaders and importers.
  if (store.storage === 'filebrowser')
    mounts = mounts.mountDependency<typeof filebrowserManifest>({
      dependencyId: 'filebrowser',
      volumeId: 'data',
      subpath: null,
      mountpoint: storageMountpoints.filebrowser,
      readonly: false,
    })
  else if (store.storage === 'nextexplorer')
    mounts = mounts.mountDependency<typeof nextexplorerManifest>({
      dependencyId: 'nextexplorer',
      volumeId: 'data',
      subpath: null,
      mountpoint: storageMountpoints.nextexplorer,
      readonly: false,
    })
  const sub = sdk.SubContainer.of(
    effects,
    { imageId: 'nzbget' },
    mounts,
    'nzbget-sub',
  )

  // Granting, revoking, renaming or changing a volume re-runs main.
  const grants = await sdk.getSharedVolumes(effects).const()
  const unavailable: typeof grants = []
  for (const volume of grants) {
    const outcome = await sub.tryMountSharedVolume({
      id: volume.id,
      mountpoint: sharedVolumePath(volume.name),
      readonly: volume.readonly,
    })
    if (outcome.kind === 'unavailable') unavailable.push(volume)
  }
  const sharedVolumesCheck = () =>
    grants.length
      ? {
          ready: {
            display: i18n('Shared Volumes'),
            // Decided when the volumes were mounted.
            gracePeriod: 0,
            trigger: async function* () {
              yield
            },
            fn: () =>
              unavailable.length
                ? {
                    result: 'failure' as const,
                    message: i18n('Not available: ${names}', {
                      names: unavailable.map((v) => v.name).join(', '),
                    }),
                  }
                : {
                    result: 'success' as const,
                    message: i18n('Available under /mnt/volumes: ${names}', {
                      names: grants.map((v) => v.name).join(', '),
                    }),
                  },
          },
          requires: [],
        }
      : null

  // Without a writable download volume NZBGet must not start: it would
  // create its directories on the container's ephemeral filesystem.
  const grant = grants.find((v) => v.id === store.sharedVolumeId)
  if (store.storage === 'volume') {
    const problem = !grant
      ? i18n(
          'NZBGet no longer has access to the shared volume chosen for downloads, so it is not running. Give it access again in StartOS, or run Set Download Location to choose another place.',
        )
      : grant.readonly
        ? i18n(
            'NZBGet has read-only access to ${name}, so it is not running. Change the access to read/write in StartOS, or run Set Download Location to choose another place.',
            { name: grant.name },
          )
        : unavailable.includes(grant)
          ? i18n(
              '${name} is not available, so NZBGet is not running. It starts once the volume is available again.',
              { name: grant.name },
            )
          : null
    if (problem)
      return sdk.Daemons.of(effects)
        .addHealthCheck('download-location', {
          ready: {
            display: i18n('Download Location'),
            gracePeriod: 0,
            trigger: async function* () {
              yield
            },
            fn: () => ({ result: 'failure', message: problem }),
          },
          requires: [],
        })
        .addHealthCheck('shared-volumes', sharedVolumesCheck)
  }

  const directory =
    store.storage === 'volume'
      ? `${sharedVolumePath(grant!.name)}/${store.subfolder}`
      : `${storageMountpoints[store.storage]}/${store.subfolder}`
  const interDir =
    store.storage === 'volume' && store.incompleteOnLocal
      ? '/config/intermediate'
      : `${directory}/intermediate`
  await nzbgetConf.merge(effects, {
    MainDir: '/config',
    DestDir: `${directory}/completed`,
    InterDir: interDir,
    QueueDir: '/config/queue',
    NzbDir: '/config/nzb',
    TempDir: '/config/tmp',
    ScriptDir: '/config/scripts',
    LogFile: '/config/log/nzbget.log',
    LockFile: '/downloads/nzbget.lock',
    ControlIP: '::',
    ControlPort: String(uiPort),
    ControlUsername: adminUsername,
    AuthorizedIP: '',
    SecureControl: 'no',
    UpdateCheck: 'none',
    RestrictedUsername: integrationUsername,
    RestrictedPassword: store.integrationPassword,
    AddUsername: '',
    AddPassword: '',
    UMask: '002',
  })

  return sdk.Daemons.of(effects)
    .addOneshot('volume-paths', {
      subcontainer: sub,
      exec: {
        fn: async (subcontainer) => {
          let known =
            (await storeJson.read((s) => s.sharedVolumeNames).once()) ?? {}
          const desired = Object.fromEntries(
            grants.map(({ id, name }) => [id, name]),
          )
          while (true) {
            const { stdout } = await subcontainer.execFail(
              [
                'python3',
                '/assets/rename-volume-paths.py',
                JSON.stringify({
                  known,
                  names: desired,
                  renames: renamedVolumePaths(known, desired),
                }),
              ],
              { user: 'root' },
            )
            const result: {
              names: Record<string, string>
              done: boolean
              message: string
            } = JSON.parse(String(stdout))
            if (result.message) console.info(result.message)
            if (JSON.stringify(result.names) !== JSON.stringify(known))
              // A merge would keep revoked volumes' names.
              await storeJson.update(effects, (s) =>
                s ? { ...s, sharedVolumeNames: result.names } : null,
              )
            known = result.names
            if (result.done) return null
          }
        },
      },
      requires: [],
    })
    .addOneshot('prepare', {
      subcontainer: sub,
      exec: {
        command: [
          'sh',
          '-ec',
          prepareScript,
          'prepare',
          '/config/queue',
          '/config/nzb',
          '/config/tmp',
          '/config/scripts',
          '/config/log',
          directory,
          `${directory}/completed`,
          interDir,
        ],
      },
      requires: ['volume-paths'],
    })
    .addDaemon('primary', {
      subcontainer: sub,
      exec: {
        command: sdk.useEntrypoint(),
        env: {
          PUID: '1000',
          PGID: '1000',
          TZ: 'Etc/UTC',
          NZBGET_USER: adminUsername,
          NZBGET_PASS: password,
        },
      },
      ready: {
        display: i18n('Web Interface'),
        fn: async () => {
          try {
            const res = await fetch(`http://127.0.0.1:${uiPort}/jsonrpc`, {
              method: 'POST',
              headers: {
                Authorization: `Basic ${Buffer.from(`${adminUsername}:${password}`).toString('base64')}`,
                'Content-Type': 'application/json',
              },
              body: JSON.stringify({ method: 'status', params: [] }),
              signal: AbortSignal.timeout(5000),
            })
            const body = await res.json()
            if (!res.ok || !body.result || body.error)
              throw new Error('RPC unavailable')
            return {
              result: 'success',
              message: i18n('The web interface is ready'),
            }
          } catch {
            return {
              result: 'failure',
              message: i18n('The web interface is not ready'),
            }
          }
        },
      },
      requires: ['prepare'],
    })
    .addHealthCheck('shared-volumes', sharedVolumesCheck)
})
