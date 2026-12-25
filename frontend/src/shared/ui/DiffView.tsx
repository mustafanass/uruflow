import { type Change, diffLines } from 'diff'

export function DiffView({ before, after }: { before: string; after: string }) {
  return (
    <pre className="diff-view">
      {diffLines(before, after).map((part, position) => (
        <DiffPart key={position} part={part} />
      ))}
    </pre>
  )
}

function DiffPart({ part }: { part: Change }) {
  const { name, sign } = partStyle(part)
  return (
    <span className={name}>
      {part.value.split('\n').map(
        (line, row) =>
          line && (
            <span key={row}>
              {sign}
              {line}
              {'\n'}
            </span>
          ),
      )}
    </span>
  )
}

function partStyle({ added, removed }: Change) {
  if (added) {
    return { name: 'added', sign: '+ ' }
  }
  return removed ? { name: 'removed', sign: '- ' } : { name: '', sign: '  ' }
}
