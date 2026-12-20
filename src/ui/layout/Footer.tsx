import { useApp } from '../context';
import { ASSUMPTIONS, DISCLAIMER } from '../text';

/** H フッター：免責文（常に表示）と計算の前提・版。 */
export function Footer() {
  const { version } = useApp();
  return (
    <footer class="footer">
      <p class="disclaimer">{DISCLAIMER}</p>
      <p class="assumptions">
        {ASSUMPTIONS} <span class="version">v{version}</span>
      </p>
    </footer>
  );
}
