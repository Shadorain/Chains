// An icon from the sprite in index.html (docs/DESIGN.md, Icons): the classic icn(name, cls). Decorative: the control
// carries the label.
export function Ico({ n, c }: { n: string; c?: string }) {
  return <svg className={c ? 'ico ' + c : 'ico'} aria-hidden="true"><use href={'#i-' + n} /></svg>;
}
