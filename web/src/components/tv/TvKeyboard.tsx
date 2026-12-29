const KEYS = '1234567890qwertyuiopasdfghjkl-zxcvbnm'.split('');

/** Letters a controller can press. `del` takes the last one back. */
export function TvKeyboard({ onKey }: { onKey: (key: string) => void }) {
  return (
    <div className="orbit-tv-keys" role="group" aria-label="Keyboard">
      {KEYS.map((key) => (
        <button key={key} type="button" data-tv-start={key === 'q' ? '' : undefined} onClick={() => onKey(key)}>{key}</button>
      ))}
      <button type="button" className="is-space" onClick={() => onKey(' ')}>space</button>
      <button type="button" aria-label="Delete" onClick={() => onKey('del')}>del</button>
    </div>
  );
}
