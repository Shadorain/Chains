// The page: the classic index.html's body as components, with the same ids and classes. Surfaces not yet ported render
// their empty container (web/ARCHITECTURE.md, Port checklist).
import * as Dialog from '@radix-ui/react-dialog';
import { useState } from 'react';
import { useStore, useView } from './state/hooks';
import { conflictKeep, conflictLoad, setView } from './state/store';
import { Main } from './surfaces/Main';
import { Rail } from './surfaces/Rail';
import { Settings } from './surfaces/Settings';
import { QuickFind, Shortcuts } from './surfaces/Find';
import { History, SaveVersion } from './surfaces/History';
import { Import } from './surfaces/Import';
import { Keys } from './surfaces/Keys';
import { SyncRunner } from './surfaces/Sync';

/** "This plan changed somewhere else": a 409 on save. Load drops local edits; Keep saves over theirs. */
function Conflict() {
  const msg = useStore(s => s.conflict);
  return <Dialog.Root open={msg !== null}>
    <Dialog.Portal>
      <Dialog.Overlay className="ov" id="cfd">
        <Dialog.Content className="dlg" aria-modal="true" aria-labelledby="cfh" aria-describedby={undefined} onEscapeKeyDown={e => e.preventDefault()} onPointerDownOutside={e => e.preventDefault()} onInteractOutside={e => e.preventDefault()}>
          <h2 id="cfh">This plan changed somewhere else</h2><p id="cft">{msg}</p>
          <p>Load the saved copy to see their changes (your unsaved edits are dropped), or keep yours and save over it. Either way, both copies stay in the version history.</p>
          <div className="btns"><button className="btn pri" id="cf-load" onClick={conflictLoad}>Load saved copy</button><button className="btn" id="cf-keep" onClick={conflictKeep}>Keep mine and save</button></div>
        </Dialog.Content>
      </Dialog.Overlay>
    </Dialog.Portal>
  </Dialog.Root>;
}

function Toast() {
  const t = useStore(s => s.toast);
  return <div id="toast" className="toast" role="status" hidden={!t}>{t?.msg}</div>;
}

export function App() {
  const v = useView(), [settings, setSettings] = useState(false);
  const cls = 'app' + (v.railOpen ? ' railopen' : '') + (v.full ? ' fullmap' : '');
  return <>
    <a className="skip" href="#views">Skip to the plan</a>
    <div className={cls} id="app">
      <Rail openSettings={() => setSettings(true)} openImport={() => setView({ importOpen: true })} />
      <div className="scrim" id="scrim" onClick={() => setView({ railOpen: false })}></div>
      <Main />
    </div>
    <aside id="dr" className="panel" aria-label="Edit item"></aside>
    <div className="drh sep sep-v" data-pw="drw" role="separator" tabIndex={0} aria-orientation="vertical" aria-controls="dr" aria-label="Editor width" title="Drag to resize the panel. Double-click to reset it"></div>
    <History />
    <div className="drh sep sep-v" data-pw="hpw" role="separator" tabIndex={0} aria-orientation="vertical" aria-controls="hp" aria-label="History width" title="Drag to resize the panel. Double-click to reset it"></div>
    <Settings open={settings} onClose={() => setSettings(false)} />
    <Import />
    <SaveVersion />
    <QuickFind />
    <Shortcuts />
    <Keys />
    <SyncRunner settingsOpen={settings} showSettings={() => setSettings(true)} />
    <Conflict />
    <Toast />
  </>;
}
