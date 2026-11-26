// Types of device-note-layout.mjs (the Desktop tsconfig does not load @types/node).
export interface DeviceNote {
  row: string
  text: string
  width: number
  lines: number
  cut: boolean
  ellipsis: boolean
  buttonHit: boolean
  buttonInRow: boolean
  buttonAboveNote: boolean
}

export interface DeviceNotesMeasure {
  id: string
  width: number
  lang: string
  theme: string
  errors: string[]
  notes: DeviceNote[]
  /** After the screenshot collector's walk: each part the screenshot must show, inside the visible dialog body. */
  inView: boolean[]
}

export declare function measureDeviceNotes(opts: {
  outdir: string
  notes: string[]
  shown: Record<string, string>
  widths: number[]
  langs: string[]
  themes: string[]
}): Promise<DeviceNotesMeasure[]>
