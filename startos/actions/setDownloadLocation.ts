import { defaultSubfolder, storeJson } from '../fileModels/store.json'
import { i18n } from '../i18n'
import { sdk } from '../sdk'
import { validNzbgetVolumeName, validSubfolder } from '../utils'

const { InputSpec, Value, Variants } = sdk

const subfolder = (fallback: string) =>
  Value.text({
    name: i18n('Download Folder'),
    required: true,
    default: fallback,
  })

export const setDownloadLocation = sdk.Action.withInput(
  'set-download-location',
  async () => ({
    name: i18n('Set Download Location'),
    description: i18n(
      'Choose shared storage for downloads: a StartOS shared volume, FileBrowser Quantum or NextExplorer. NextExplorer paths begin with a location, such as Files.',
    ),
    warning: i18n(
      'Restarts NZBGet without moving files. Finish or remove queued downloads before changing where complete or unfinished downloads are stored.',
    ),
    allowedStatuses: 'any',
    group: null,
    visibility: 'enabled',
  }),
  InputSpec.of({
    storage: Value.union({
      name: i18n('Storage'),
      default: 'filebrowser',
      variants: Variants.of({
        volume: {
          name: i18n('Shared volume'),
          spec: InputSpec.of({
            volume: Value.dynamicSelect(async ({ effects }) => {
              const grants = await sdk.getSharedVolumes(effects).once()
              const current = await storeJson
                .read((s) => s.sharedVolumeId)
                .once()
              const disabled = grants
                .filter((v) => v.readonly || !validNzbgetVolumeName(v.name))
                .map((v) => v.id)
              const preferred = current
                ? grants.find(
                    (v) => v.id === current && !disabled.includes(v.id),
                  )
                : grants.find((v) => !disabled.includes(v.id))
              return {
                name: i18n('Shared Volume'),
                description: i18n(
                  'Choose a volume with read/write access and a name without backslashes, line breaks or variable syntax. Manage names and grants under Shared Volumes in StartOS.',
                ),
                default: preferred?.id ?? null,
                values: Object.fromEntries(grants.map((v) => [v.id, v.name])),
                disabled: grants.length
                  ? disabled
                  : i18n(
                      'NZBGet has no access to a shared volume yet. Give it access under Shared Volumes in StartOS, then run this action again.',
                    ),
              }
            }),
            subfolder: subfolder(defaultSubfolder),
            incompleteOnLocal: Value.toggle({
              name: i18n('Keep Unfinished Downloads on Local Storage'),
              description: i18n(
                "Downloads are assembled, repaired and unpacked in NZBGet's own storage and moved to the shared volume only once complete, so an external drive receives each finished file in one sequential pass. NZBGet's own storage needs room for everything in progress, and a volume on the server's internal storage gains nothing from this.",
              ),
              default: false,
            }),
          }),
        },
        filebrowser: {
          name: 'FileBrowser Quantum',
          spec: InputSpec.of({ subfolder: subfolder(defaultSubfolder) }),
        },
        nextexplorer: {
          name: 'NextExplorer',
          spec: InputSpec.of({
            subfolder: subfolder(`Files/${defaultSubfolder}`),
          }),
        },
      }),
    }),
  }),
  async () => {
    const store = await storeJson.read().once()
    const selection = store?.storage ?? 'filebrowser'
    const { [selection]: defaults, ...other } = {
      volume: {
        subfolder: defaultSubfolder,
        incompleteOnLocal: store?.incompleteOnLocal ?? false,
      },
      filebrowser: { subfolder: defaultSubfolder },
      nextexplorer: { subfolder: `Files/${defaultSubfolder}` },
    }
    const value = {
      ...defaults,
      subfolder: store?.subfolder ?? defaults.subfolder,
    }
    return { storage: { selection, value, other } }
  },
  async ({ effects, input }) => {
    const { selection, value } = input.storage
    if (
      !validSubfolder(value.subfolder) ||
      (selection === 'nextexplorer' && !value.subfolder.includes('/'))
    )
      throw new Error(
        i18n(
          'Use a relative folder without empty, dot or parent segments; NextExplorer requires a location and subfolder.',
        ),
      )
    if (selection !== 'volume')
      return storeJson.merge(effects, {
        storage: selection,
        subfolder: value.subfolder,
      })
    const volumeId = input.storage.value.volume
    const grant = (await sdk.getSharedVolumes(effects).once()).find(
      (v) => v.id === volumeId,
    )
    if (!grant || grant.readonly)
      throw new Error(
        i18n(
          'NZBGet needs read/write access to that shared volume. Change its access under Shared Volumes in StartOS, then run this action again.',
        ),
      )
    if (!validNzbgetVolumeName(grant.name))
      throw new Error(
        i18n(
          'NZBGet cannot use the name ${name} in a download path. Rename the volume or choose another location.',
          { name: grant.name },
        ),
      )
    return storeJson.merge(effects, {
      storage: 'volume',
      subfolder: value.subfolder,
      sharedVolumeId: grant.id,
      incompleteOnLocal: input.storage.value.incompleteOnLocal,
    })
  },
)
