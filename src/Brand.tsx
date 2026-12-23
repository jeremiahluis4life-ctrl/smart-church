// The name in the top bar, made of dust.
import { useEffect, useRef } from 'react'
import { dust } from './dust'
import { Mark } from './Screen'

export function Brand() {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => dust(box.current!, 1200), []) // once the loading screen has gone
  return <div className="brand" ref={box}><span className="brand__name"><Mark /> SMΛT Church</span><canvas aria-hidden="true" /></div>
}
