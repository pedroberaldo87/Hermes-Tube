// V03-F8 (plan C11): playlists live in the Hermes the Desktop is connected to, which may be another computer (the
// gateway is remote). The playlist copy must not say "on this computer"; it names "this Hermes" instead.
import { describe, expect, it } from 'vitest'
import enCommon from '../locales/en/common.json'
import enHome from '../locales/en/home.json'
import ptCommon from '../locales/pt-BR/common.json'
import ptHome from '../locales/pt-BR/home.json'

const COMPUTER = /this computer|neste computador|deste computador|no computador/i

describe('playlist copy on a remote gateway (C11)', () => {
  const texts = {
    'en home playlists.local_note': enHome.playlists.local_note,
    'pt-BR home playlists.local_note': ptHome.playlists.local_note,
    'en common playlists.picker.description': enCommon.playlists.picker.description,
    'pt-BR common playlists.picker.description': ptCommon.playlists.picker.description
  }

  it('does not place the playlists "on this computer"', () => {
    expect(Object.entries(texts).filter(([, s]) => COMPUTER.test(s))).toEqual([])
  })

  it('says where they are kept: in HermesTube, in this Hermes, not on YouTube', () => {
    for (const s of [enHome.playlists.local_note, enCommon.playlists.picker.description]) expect(s).toMatch(/this Hermes/)
    for (const s of [ptHome.playlists.local_note, ptCommon.playlists.picker.description]) expect(s).toMatch(/neste Hermes/)
  })
})
