/** Shared graph node dimensions. */
export const relationNodeWidth=216,relationNodeHeight=76

/** Fit the chosen object, not its whole graph; the overview remains independently available.
 * @param positions - Coordinates from the accepted current layout.
 * @param id - Selected visible object.
 * @param width - Actual canvas interior width.
 * @param height - Actual canvas interior height.
 * @returns Center and readable scale, or undefined while the target or canvas is unavailable.
 */
export function relationFocusViewport(positions:Readonly<Record<string,{x:number;y:number}>>,id:string,width:number,height:number){
 if(!Object.hasOwn(positions,id)||!Number.isFinite(width)||!Number.isFinite(height)||width<=32||height<=32)return undefined
 const point=positions[id]
 if(!point||!Number.isFinite(point.x)||!Number.isFinite(point.y))return undefined
 const zoom=Math.min(1,(width-24)/relationNodeWidth,(height-24)/relationNodeHeight)
 return {x:point.x+relationNodeWidth/2,y:point.y+relationNodeHeight/2,zoom}
}
