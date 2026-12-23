import { describe, expect, it, vi } from 'vitest';
import { create, type ReactTestInstance } from 'react-test-renderer';

import UpdateCenterSection from './UpdateCenterSection.js';

vi.mock('../../i18n.js', () => ({
  useI18n: () => ({ language: 'zh' }),
}));

function collectText(node: ReactTestInstance): string {
  return (node.children || []).map((child) => typeof child === 'string' ? child : collectText(child)).join('');
}

describe('brand update center surface', () => {
  it('is a read-only explanation and exposes no mutating update action', () => {
    const root = create(<UpdateCenterSection />);
    try {
      const text = collectText(root.root);
      expect(text).toContain('更新中心（只读）');
      expect(text).toContain('brand-v1.4.0-r3');
      expect(text).toContain('更新检测源');
      expect(text).toContain('Lemonfate-Team/metapi');
      expect(text).toContain('应用内检查、安装、切换和回滚接口均已禁用');
      expect(root.root.findAllByType('button')).toHaveLength(0);
    } finally {
      root.unmount();
    }
  });
});
