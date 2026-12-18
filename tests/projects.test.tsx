import {it,expect} from 'vitest'
import {generatorRepository as repo} from '../src/features/generator/repository'
import type {GeneratedMockup} from '../src/features/generator/model'
import Projects from '../src/features/projects/Projects'
import {render,screen,fireEvent} from '@testing-library/react'

it('keeps copies independent and preserves outputs when deleting a project',async()=>{
 const p={id:'one',name:'Summer',createdAt:new Date().toISOString(),artworkIds:['a']}
 await repo.changeProject(p,'save')
 await repo.saveOutputs([{id:'image',blob:new Blob(['content']),createdAt:p.createdAt} as GeneratedMockup],p.id)
 await repo.changeProject({...p,id:'two',name:'Winter'},'duplicate',p.id)
 await repo.changeProject(p,'delete')
 const {outputs}=await repo.load()
 expect(outputs.find(o=>o.id==='image')?.projectId).toBeNull()
 expect(outputs.find(o=>o.projectId==='two')?.blob.size).toBe(7)
 await repo.changeProject({...p,archived:true},'save')
 await expect(repo.saveOutputs([],p.id)).rejects.toThrow('active')
})
it('filters the workspace and opens project details with persisted export settings',async()=>{
 URL.createObjectURL=()=> 'blob:image'
 URL.revokeObjectURL=()=>{}
 const project={id:'three',createdAt:new Date().toISOString(),name:'Autumn'}
 await repo.changeProject(project,'save')
 await repo.changeProject({...project,id:'four',name:'Spring',archived:true},'save')
 const props={notice:()=>{},dirty:()=>{},search:''}
 const view=render(<Projects {...props} id=""/>)
 await screen.findByText('Autumn')
 fireEvent.change(screen.getByLabelText('Status'),{target:{value:'Archived'}})
 expect(screen.queryByText('Autumn')).toBeNull()
 view.unmount()
 render(<Projects {...props} id="four"/>)
 fireEvent.click(await screen.findByText('Edit settings'))
 fireEvent.change(screen.getByLabelText('Filename pattern'),{target:{value:'spring-{index}'}})
 fireEvent.click(screen.getByText('Save'))
 await screen.findByText(/Original resolution · spring/)
 expect((await repo.load()).projects.find(p=>p.id==='four')?.settings?.pattern).toBe('spring-{index}')
})
