import Dexie, {type Table} from 'dexie'
import {emptyRoom, localDay, type Space} from './model'
import {reseat, type SeatedRoom} from './seating'

export class RoomStore extends Dexie {
  rooms!:Table<SeatedRoom,Space>
  constructor(name='TaskHaunt-Rooms-v1'){
    super(name)
    this.version(1).stores({rooms:'space'})
  }
  load(space:Space):Promise<SeatedRoom> {
    return this.change(space,room=>room)
  }
  async change(space:Space, edit:(latest:SeatedRoom)=>SeatedRoom) {
    return this.transaction('rw',this.rooms,async()=>{
      const saved=await this.rooms.get(space)
      const before=saved??emptyRoom(space)
      const now=Date.now()
      const after=reseat<SeatedRoom>(before,localDay(now),edit,now)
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
