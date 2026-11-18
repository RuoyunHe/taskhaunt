import {useEffect, useMemo, useState} from 'react'
import {undoWindowMs} from './model'
import {projectSeats, readSeatMap, sameSeatMap, type SeatedRoom} from './seating'
import {store} from './storage'

export function useRoomSeats(room:SeatedRoom|null, day:string, onStorageError:(value:boolean)=>void) {
  const [expiryTick,setExpiryTick]=useState(0)
  const projection=useMemo(
    ()=>projectSeats(room?.tasks??[],day,room?.seats,Date.now()),
    [room,day,expiryTick],
  )
  useEffect(()=>{
    if(!room)return
    let active=true
    if(!sameSeatMap(readSeatMap(room.seats),projection.assignment)){
      // Reproject the latest persisted state inside the transaction. A different
      // tab may have added or completed a task since this render.
      void store.load(room.space).catch(()=>{if(active)onStorageError(true)})
    }
    const expiries=projection.reserved.map(s=>s.task.closedAt!+undoWindowMs)
    const timer=expiries.length
      ? window.setTimeout(()=>setExpiryTick(n=>n+1),Math.max(0,Math.min(...expiries)-Date.now()))
      : undefined
    return ()=>{active=false;window.clearTimeout(timer)}
  },[room,projection,onStorageError])
  return projection
}
