export function sourcePath(source: string) {
  const [kind, id] = source.split(':')
  return '/' + kind + 's/' + id
}
