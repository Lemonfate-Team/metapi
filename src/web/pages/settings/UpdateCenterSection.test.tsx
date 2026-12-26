// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render } from '@testing-library/react';

import UpdateCenterSection from './UpdateCenterSection.js';

vi.mock('../../i18n.js', () => ({
  useI18n: () => ({ language: 'zh' }),
}));

describe('brand update center surface', () => {
  afterEach(() => { cleanup(); });

  it('is a read-only explanation and exposes no mutating update action', () => {
    const { container } = render(<UpdateCenterSection />);
    const text = container.textContent ?? '';
    expect(text).toContain('更新中心（只读）');
    expect(text).toContain('brand-v1.4.1-r1');
    expect(text).toContain('更新检测源');
    expect(text).toContain('Lemonfate-Team/metapi');
    expect(text).toContain('应用内检查、安装、切换和回滚接口均已禁用');
    expect(container.querySelectorAll('button')).toHaveLength(0);
  });
});
