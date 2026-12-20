import {describe,it,expect} from 'vitest'
import {relationFocusViewport,relationNodeWidth,relationNodeHeight} from '../src/client/relation-geometry.ts'
describe('relation reading viewport',()=>{
 it('centers the exact selected object at readable scale in a split pane',()=>{
  expect(relationFocusViewport({field:{x:260,y:420}},'field',540,280)).toEqual({x:260+relationNodeWidth/2,y:420+relationNodeHeight/2,zoom:1})
 })
 it('fits the selected object in tight panes and refuses absent or hidden geometry',()=>{
  const positions={field:{x:260,y:420}}
  const viewport=relationFocusViewport(positions,'field',180,100)
  expect(viewport?.zoom).toBeLessThan(1)
  expect(viewport!.zoom*relationNodeWidth).toBeLessThanOrEqual(180)
  expect(relationFocusViewport(positions,'wrong',540,280)).toBeUndefined()
  expect(relationFocusViewport(positions,'field',0,280)).toBeUndefined()
 })
})
