import { ChevronRight, CodeXml, FileText, ScanSearch } from 'lucide-react'
import { Link } from 'react-router'

import { formatDateTime } from '@/shared/lib/format'

import type { Task } from './model'
import { TaskStatusBadge } from './TaskStatusBadge'

export function TaskList({ tasks }: { tasks: Task[] }) {
  return (
    <ul className="divide-y">
      {tasks.map((task) => {
        const Icon = /code|python|refactor/.test(task.pipeline_name)
          ? CodeXml
          : /search/.test(task.pipeline_name)
            ? ScanSearch
            : FileText
        return (
          <li key={task.id}>
            <Link
              to={`/tasks/${task.id}`}
              className="group -mx-2 flex items-center gap-3 rounded-lg px-2 py-3.5 transition-colors hover:bg-muted/70"
            >
              <Icon size={20} className="hidden shrink-0 text-muted-foreground sm:block" />
              <div className="grid flex-1 gap-1">
                <span className="line-clamp-2 text-[15px] font-bold group-hover:text-primary">{task.title}</span>
                <span className="text-xs text-muted-foreground">
                  {task.pipeline_name} · {formatDateTime(task.created_at)}
                </span>
              </div>
              <TaskStatusBadge status={task.status} />
              <ChevronRight className="hidden size-4 shrink-0 text-muted-foreground sm:block" />
            </Link>
          </li>
        )
      })}
    </ul>
  )
}
