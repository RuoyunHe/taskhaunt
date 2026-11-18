import {describe, expect, it} from 'vitest'
import {defaultDecor, readDecor, type RoomDecor} from '../src/decor'
import {emptyRoom, exportRoom, readRoomBackup} from '../src/model'

const room = emptyRoom('personal')
const custom: RoomDecor = {...defaultDecor, theme:'observatory', rug:'celestial', stool:'none', rugPosition:'right'}

describe('portable room decor', () => {
  it('exports the original furnishings for rooms created before the editor', () => {
    expect(readRoomBackup(exportRoom(room))).toEqual({tasks:[],decor:defaultDecor})
  })
  it('roundtrips custom and hidden furnishings', () => {
    const file = JSON.stringify(exportRoom({...room, decor:custom}))
    expect(readRoomBackup(JSON.parse(file))).toEqual({tasks:[],decor:custom})
  })
  it('accepts task-only backups without prescribing any decor', () => {
    expect(readRoomBackup({schemaVersion:1,timeZone:'Asia/Singapore',tasks:[]})).toEqual({tasks:[]})
  })
  it.each([null, [], {}, {...custom, theme:'elsewhere'}, {...custom, stoolPosition:99}, {...custom, rug:'../art/room.svg'}])('rejects a malformed decor object before restoration', value => {
    expect(() => readRoomBackup({...exportRoom(room), decor:value})).toThrow()
  })
  it('imports only known furniture settings', () => {
    expect(readDecor({...custom, debug:true})).toEqual(custom)
  })
})
