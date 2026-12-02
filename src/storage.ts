import Dexie, {type Table} from 'dexie'
import {dayForRoom, emptyRoom, localDay, type Space} from './model'
import {availableFocus} from './focus'
import {reseat, type SeatedRoom} from './seating'
import {recordQuietEnding, type QuietRoom} from './quietEnding'

type StoredRoom = SeatedRoom & QuietRoom
export class RoomStore extends Dexie {
  rooms!:Table<StoredRoom,Space>
  constructor(name='TaskHaunt-Rooms-v1'){
    super(name)
    this.version(1).stores({rooms:'space'})
  }
  load(space:Space):Promise<StoredRoom> {
    return this.change(space,room=>room)
  }
  async change(space:Space, edit:(latest:StoredRoom)=>StoredRoom, actionAt=Date.now()) {
    return this.transaction('rw',this.rooms,async()=>{
      const saved=await this.rooms.get(space)
      const before=saved??emptyRoom(space)
      const now=Date.now()
      const day=localDay(now)
      let after=reseat<StoredRoom>(before,day,edit,now,localDay(actionAt))
      if(after.focus && !availableFocus(after,dayForRoom(after,day))) after={...after,focus:undefined}
      // Every task change passes through here, so the action that empties Current is known.
      after=recordQuietEnding(before,after,localDay(actionAt))
      if(after.space!==space) throw new Error('invalid-space')
      // An empty map marks a migrated room too. Only old records need to infer
      // recently vacated seats from the legacy task slot.
      const next=after.seats===undefined?{...after,seats:{}}:after
      if(next!==saved) await this.rooms.put(next)
      return next
    })
  }
}
export const store=new RoomStore()
