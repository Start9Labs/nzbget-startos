import { posix } from 'node:path'
import type { z } from '@start9labs/start-sdk'
import type { credentialsShape } from './fileModels/credentials'
import type { storeJson } from './fileModels/store.json'

export const uiPort = 6789
export const uiHostId = 'ui-multi'
export const adminUsername = 'nzbget'
export const integrationUsername = 'startos'
export const nzbgetUser = { uid: '1000', gid: '1000' } as const
export const storageMountpoints = {
  filebrowser: '/mnt/filebrowser',
  nextexplorer: '/mnt/nextexplorer',
} as const

/**
 * Where every granted shared volume is mounted. qBittorrent and the Arr
 * packages mount each volume at the same path and import by the path NZBGet
 * reports, so this must never change.
 */
export const sharedVolumePath = (name: string) => `/mnt/volumes/${name}`

/** Whether NZBGet can use the name literally in a directory setting. */
export const validNzbgetVolumeName = (name: string) =>
  !/[\\\r\n]/.test(name) && !name.includes('${')

/** Keeps recorded paths unusable until their volume ID can be used again. */
const detachedVolumePath = (id: string) => `/dev/null/shared-volumes/${id}`

/**
 * Old-to-new path prefixes that move recorded paths from the names they were
 * synchronized under to the current grants, both keyed by volume id.
 */
export function renamedVolumePaths(
  known: Record<string, string>,
  desired: Record<string, string>,
): Record<string, string> {
  const path = (id: string, name: string | undefined) =>
    name === undefined ? detachedVolumePath(id) : sharedVolumePath(name)
  const ids = new Set([...Object.keys(known), ...Object.keys(desired)])
  return Object.fromEntries(
    [...ids]
      .filter((id) => known[id] !== desired[id])
      .map((id) => [path(id, known[id]), path(id, desired[id])]),
  )
}

const completedSubpath = (subfolder: string) => `${subfolder}/completed`

export const completedPath = (mountpoint: string, subfolder: string) =>
  `${mountpoint}/${completedSubpath(subfolder)}`

type DownloadLocation = Pick<
  ReturnType<typeof storeJson.validate>,
  'storage' | 'subfolder' | 'sharedVolumeId'
>

/**
 * The completed-download root inside a file manager's volume, valid with it
 * mounted at `storageMountpoints`. Null for a shared volume or no selection.
 */
export function completedDownloadPath(store: DownloadLocation | null) {
  if (store?.storage !== 'filebrowser' && store?.storage !== 'nextexplorer')
    return null
  return completedPath(storageMountpoints[store.storage], store.subfolder)
}

/** The completed-download root on the chosen shared volume, by volume id. */
export function completedSharedVolume(store: DownloadLocation | null) {
  if (store?.storage !== 'volume' || !store.sharedVolumeId) return null
  return {
    id: store.sharedVolumeId,
    subpath: completedSubpath(store.subfolder),
  }
}

export function validSubfolder(path: string) {
  return (
    /^[a-zA-Z0-9_./ -]+$/.test(path) &&
    !posix.isAbsolute(path) &&
    path
      .split('/')
      .every((part) => part !== '' && part !== '.' && part !== '..')
  )
}

export type NzbgetConnection = {
  connected: boolean
  address: string | null
  credentials: z.infer<typeof credentialsShape> | null
}

export type ArrApi = <A>(
  path: string,
  method?: string,
  body?: unknown,
) => Promise<A>

type DownloadClient = {
  id: number
  name: string
  enable: boolean
  fields: { name: string; value?: unknown }[]
}

/**
 * Reconciles one reserved Arr client by persisted id or case-insensitive name.
 * Missing connection values preserve the record; deselection deletes it.
 * Defaults apply only on creation. The caller persists the returned id.
 */
export async function reconcileArrDownloadClient(
  api: ArrApi,
  options: {
    storedId: number | null
    name: string
    implementation: string
    connected: boolean
    values: Record<string, unknown> | null
    defaults?: Record<string, unknown>
  },
) {
  const { storedId, name, implementation, connected, values, defaults } =
    options
  const clients = await api<DownloadClient[]>('/downloadclient')
  const current =
    clients.find((c) => c.id === storedId) ??
    clients.find((c) => c.name.toLowerCase() === name.toLowerCase())
  if (!connected) {
    if (current) await api(`/downloadclient/${current.id}`, 'DELETE')
    return null
  }
  if (!values) return current?.id ?? null
  const template =
    current ??
    (
      await api<(DownloadClient & { implementation: string })[]>(
        '/downloadclient/schema',
      )
    ).find((s) => s.implementation === implementation)
  if (!template)
    throw new Error(`Missing ${implementation} download client schema`)
  // Enabled creates test connectivity even with forceSave; updates do not.
  const record =
    current ??
    (await api<DownloadClient>('/downloadclient?forceSave=true', 'POST', {
      ...template,
      name,
      enable: false,
      fields: template.fields.map((f) =>
        defaults && f.name in defaults ? { ...f, value: defaults[f.name] } : f,
      ),
    }))
  await api(`/downloadclient/${record.id}?forceSave=true`, 'PUT', {
    ...record,
    name,
    enable: true,
    fields: record.fields.map((f) =>
      f.name in values ? { ...f, value: values[f.name] } : f,
    ),
  })
  return record.id
}

export function downloadClientAddressFields(address: string) {
  const [host, port] = address.split(/:(?=\d+$)/)
  return { host, port: Number(port), useSsl: false }
}

export const prepareScript = `
owner=${nzbgetUser.uid}:${nzbgetUser.gid}
download_root=$1
scripts_dir=$2
shift 2
prepare_directory() {
  if [ ! -d "$1" ]; then
    mkdir -p -- "$1"
    chown "$owner" -- "$1" 2>/dev/null || :
  fi
}
prepare_directory "$download_root"
prepare_directory "$scripts_dir"
for directory do
  prepare_directory "$directory"
  if ! su-exec "$owner" sh -c '[ -w "$1" ] && [ -x "$1" ]' check "$directory"; then
    printf 'NZBGet cannot write to %s\\n' "$directory" >&2
    exit 1
  fi
done
`
