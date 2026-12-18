import {dockPaneIds,findTabPane,type DockController,type TabRecord,type TabId} from '@deepseek-ai/dsh-client-ui-dockkit/client'
export type ProjectDockKind='editor'|'relations'|'evidence'
const titles:Readonly<Record<ProjectDockKind,string>>={editor:'契约编辑',relations:'声明关系',evidence:'验证证据'}
/** Layout identity is deliberately not an address or a permission. Scope includes
 * the exact project demand and immutable authorized port/contract release. */
export function projectDockContent(scope:string,kind:ProjectDockKind):string{
 return JSON.stringify([scope,kind])
}
export function projectDockKind(scope:string,tab:TabRecord):ProjectDockKind|undefined{
 const kind=tab.kind
 return (kind==='editor'||kind==='relations'||kind==='evidence')&&tab.contentId===projectDockContent(scope,kind)?kind:undefined
}
function open(dock:DockController,scope:string,kind:ProjectDockKind,paneId=dock.activeDockPaneId()):TabId{
 return dock.openContent({kind,contentId:projectDockContent(scope,kind),title:titles[kind],paneId})
}
export function projectDockEditor(dock:DockController,scope:string):TabId{
 return open(dock,scope,'editor')
}
/** Honor measured split room. Reuse the second pane; never create a duplicate
 * or move a user-positioned floating view on an ordinary adjacent request. */
export function openProjectDockView(dock:DockController,scope:string,kind:Exclude<ProjectDockKind,'editor'>,placement:'adjacent'|'float',room:boolean):TabId{
 const editor=Object.values(dock.getSnapshot().state.tabs).find(tab=>projectDockKind(scope,tab)==='editor')
 if(!editor)throw Error('Project contract editor missing')
 const editorPane=findTabPane(dock.getSnapshot().state,editor.id)
 const tab=open(dock,scope,kind,editorPane.host==='dock'?editorPane.id:dock.activeDockPaneId())
 const current=dock.getSnapshot().state
 const target=findTabPane(current,tab)
 if(target.host==='float')return tab
 if(placement==='float'){dock.floatTab(tab);return tab}
 if(editorPane.host!=='dock'||target.id!==editorPane.id)return tab
 const other=dockPaneIds(current).find(id=>id!==editorPane.id)
 if(other) dock.dropTab(tab,other,'center')
 else if(room&&dock.getSnapshot().canSplit) dock.dropTab(tab,editorPane.id,'right')
 return tab
}
