import { useState } from 'react'

import { useResources, type Workspace } from '@/entities/workspace'
import type { components } from '@/shared/api'

type Preview = components['schemas']['InputPreviewOut']
type Row = components['schemas']['ResourceOut']

export function useSelection(workspace: Workspace, initial: Row[], preview?: Preview, suggestion?: number) {
  const [ids, change] = useState(initial.map(r => r.id))
  const [mode, show] = useState<'installed' | 'browse' | undefined>(suggestion ? 'installed' : undefined)
  const [added, setAdded] = useState(suggestion)
  const resources = useResources(mode || ids.length || added ? workspace.id : 0)
  const rows = resources.data ?? initial
  const get = (id: number) => rows.find(r => r.id === id)
  const slot = (id: number) => preview?.inputs.find(s => s.choices.includes(id))
  const search = rows.find(r => r.kind === 'mcp_search' && ids.includes(r.id))
  const invalid = !preview || !resources.isSuccess ? [] : ids.filter(id =>
    !get(id) || (preview.format === 2 ? !slot(id) : get(id)?.kind === 'plugin'))
  function installed(id: number) {
    setAdded(id)
    show('installed')
  }
  return { ids, change, mode, show, added, installed, resources, rows, get, slot, search, invalid }
}

export type Selection = ReturnType<typeof useSelection>
