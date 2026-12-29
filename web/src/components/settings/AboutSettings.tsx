import { APP_VERSION } from '../../version';
import { openExternal } from '../../services/desktop';
import { Group, Row } from './parts';

export function AboutSettings() {
  return (
    <Group title="About">
      <Row label={`Orbit ${APP_VERSION}`} hint="Made by TheMarch88">
        <button type="button" className="orbit-btn-solid" onClick={() => void openExternal('https://github.com/MarchTheDev/Orbit')}>Orbit on GitHub</button>
      </Row>
    </Group>
  );
}
