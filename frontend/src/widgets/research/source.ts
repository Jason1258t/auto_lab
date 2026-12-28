export function sourcePath(source: string) {
  const [kind, id] = source.split(':')
  return '/' + kind + 's/' + id
}

export function comparePath(left: string, right?: string) {
  const params = new URLSearchParams({ left })
  if (right) params.set('right', right)
  return '/compare?' + params
}
