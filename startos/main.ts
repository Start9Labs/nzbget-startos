import { manifest as filebrowserManifest } from 'filebrowser-quantum-startos/startos/manifest'
import { manifest as nextexplorerManifest } from 'nextexplorer-startos/startos/manifest'
import { nzbgetConf } from './fileModels/nzbget.conf'
import { storeJson } from './fileModels/store.json'
import { i18n } from './i18n'
import { sdk } from './sdk'
import {
  adminUsername,
  completedPath,
  integrationUsername,
  nzbgetUser,
  prepareScript,
  renamedVolumePaths,
  sharedVolumePath,
  storageMountpoints,
  uiPort,
  validNzbgetVolumeName,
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

  const configMounts = sdk.Mounts.of().mountVolume({
    volume: sdk.volumes.main,
    subpath: null,
    mountpoint: '/config',
    readonly: false,
  })
  let mounts = configMounts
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

  const grants = await sdk.getSharedVolumes(effects).const()
  const mounted: typeof grants = []
  const unavailable: typeof grants = []
  for (const volume of grants) {
    const outcome = await sub.tryMountSharedVolume({
      id: volume.id,
      mountpoint: sharedVolumePath(volume.name),
      readonly: volume.readonly,
    })
    if (outcome.kind === 'unavailable') unavailable.push(volume)
    else mounted.push(volume)
  }
  const messages: string[] = []
  if (mounted.length)
    messages.push(
      i18n('Available under /mnt/volumes: ${names}', {
        names: mounted.map((v) => v.name).join(', '),
      }),
    )
  if (unavailable.length)
    messages.push(
      i18n('Not available: ${names}', {
        names: unavailable.map((v) => v.name).join(', '),
      }),
    )
  const mountStatus = unavailable.length
    ? ('failure' as const)
    : ('success' as const)
  const sharedVolumesCheck = () =>
    grants.length
      ? {
          ready: {
            display: i18n('Shared Volumes'),
            gracePeriod: 0,
            trigger: sdk.trigger.onceTrigger,
            fn: () => ({
              result: mountStatus,
              message: messages.join('; '),
            }),
          },
          requires: [],
        }
      : null

  // NZBGet must not start without its writable download volume mounted.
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
        : !mounted.includes(grant)
          ? i18n(
              '${name} is not available, so NZBGet is not running. It starts once the volume is available again.',
              { name: grant.name },
            )
          : !validNzbgetVolumeName(grant.name)
            ? i18n(
                'NZBGet cannot use the name ${name} in a download path. Rename the volume or choose another location.',
                { name: grant.name },
              )
            : null
    if (problem)
      return sdk.Daemons.of(effects)
        .addHealthCheck('download-location', {
          ready: {
            display: i18n('Download Location'),
            gracePeriod: 0,
            trigger: sdk.trigger.onceTrigger,
            fn: () => ({ result: 'failure', message: problem }),
          },
          requires: [],
        })
        .addHealthCheck('shared-volumes', sharedVolumesCheck)
  }

  const mountpoint =
    store.storage === 'volume'
      ? sharedVolumePath(grant!.name)
      : storageMountpoints[store.storage]
  const directory = `${mountpoint}/${store.subfolder}`
  const destDir = completedPath(mountpoint, store.subfolder)
  const interDir =
    store.storage === 'volume' && store.incompleteOnLocal
      ? '/config/intermediate'
      : `${directory}/intermediate`
  await nzbgetConf.merge(effects, {
    MainDir: '/config',
    DestDir: destDir,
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
      // The NZBGet daemon must not have access to the replay journal.
      subcontainer: sdk.SubContainer.of(
        effects,
        { imageId: 'nzbget' },
        configMounts
          .mountVolume({
            volume: sdk.volumes.startos,
            subpath: null,
            mountpoint: '/state',
            readonly: false,
          })
          .mountAssets({
            subpath: null,
            mountpoint: '/assets',
            type: 'directory',
          }),
        'volume-paths-sub',
      ),
      exec: {
        fn: async (subcontainer, abort) => {
          let known =
            (await storeJson.read((s) => s.sharedVolumeNames).once()) ?? {}
          const desired = Object.fromEntries(
            grants
              .filter(({ name }) => validNzbgetVolumeName(name))
              .map(({ id, name }) => [id, name]),
          )
          while (true) {
            const config = await nzbgetConf.read().once()
            abort.throwIfAborted()
            const { stdout } = await subcontainer.execFail(
              ['python3', '/assets/rename-volume-paths.py'],
              {
                user: 'root',
                abort,
                timeout: null,
                input: JSON.stringify({
                  known,
                  names: desired,
                  renames: renamedVolumePaths(known, desired),
                  config,
                }),
              },
            )
            const result: {
              names: Record<string, string>
              config: Record<string, [from: string, to: string]>
              done: boolean
              message: string
            } = JSON.parse(String(stdout))
            const changes = Object.entries(result.config)
            if (changes.length)
              await nzbgetConf.update(effects, (current) => {
                abort.throwIfAborted()
                if (!current) throw new Error('Missing NZBGet configuration')
                // Replays preserve settings no longer at their recorded values.
                const next = { ...current }
                for (const [key, [from, to]] of changes)
                  if (next[key] === from) next[key] = to
                return next
              })
            if (JSON.stringify(result.names) !== JSON.stringify(known))
              await storeJson.update(effects, (s) => {
                abort.throwIfAborted()
                if (!s) throw new Error('Missing NZBGet settings')
                return { ...s, sharedVolumeNames: result.names }
              })
            if (result.message) console.info(result.message)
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
          directory,
          '/config/scripts',
          '/config/queue',
          '/config/nzb',
          '/config/tmp',
          '/config/log',
          destDir,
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
          PUID: nzbgetUser.uid,
          PGID: nzbgetUser.gid,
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
