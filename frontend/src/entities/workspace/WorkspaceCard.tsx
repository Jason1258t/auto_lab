import { ArrowUpRight, FlaskConical, Globe2, LockKeyhole } from 'lucide-react'

import { useWorkspaceFacts, type Workspace } from './model'

export function WorkspaceCard({ workspace }: { workspace: Workspace }) {
  const facts = useWorkspaceFacts(workspace)
  const Visibility = workspace.visibility === 'public' ? Globe2 : LockKeyhole
  return (
    <article className="tile group flex h-full flex-col items-start gap-3 p-5">
      <div className="flex w-full items-center justify-between">
        <span className="tone glyph" data-tone={workspace.id % 5}><FlaskConical size={21} /></span>
        <ArrowUpRight size={19} className="text-muted-foreground transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-primary" />
      </div>
      <h2 className="text-xl font-bold group-hover:text-primary">{workspace.name}</h2>
      {workspace.description && <p className="line-clamp-3 text-sm leading-relaxed text-muted-foreground">{workspace.description}</p>}
      <footer className="mt-auto flex w-full flex-wrap items-center justify-between gap-2 border-t pt-3 text-xs font-medium text-muted-foreground">
        <span className="inline-flex items-center gap-1.5"><Visibility size={14} />{facts}</span>
        {workspace.owner_username && <span>@{workspace.owner_username}</span>}
      </footer>
    </article>
  )
}
