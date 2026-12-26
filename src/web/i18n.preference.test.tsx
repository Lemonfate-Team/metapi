import { act, create, type ReactTestRenderer } from 'react-test-renderer';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { I18nProvider, tr, useI18n } from './i18n.js';

function LanguageProbe() {
  const { language, toggleLanguage, t } = useI18n();
  return <button data-language={language} data-runtime={tr('登录')} onClick={toggleLanguage}>{t('登录')}</button>;
}

describe('管理端默认语言与偏好', () => {
  let root: ReactTestRenderer | undefined;
  let stored: Map<string, string>;
  const setAttribute = vi.fn();

  beforeEach(() => {
    stored = new Map();
    setAttribute.mockClear();
    vi.stubGlobal('navigator', { language: 'zh-CN' });
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
    });
    vi.stubGlobal('document', { body: null, documentElement: { setAttribute } });
  });

  afterEach(() => {
    act(() => root?.unmount());
    root = undefined;
    vi.unstubAllGlobals();
  });

  const mount = () => act(() => { root = create(<I18nProvider><LanguageProbe /></I18nProvider>); });
  const button = () => root!.root.findByType('button');

  it.each([undefined, 'invalid'])('在没有有效偏好 %s 时默认使用中文（Lemonfate 品牌默认）', (preference) => {
    if (preference) stored.set('app_language', preference);
    mount();
    expect(button().props['data-language']).toBe('zh');
    expect(button().props['data-runtime']).toBe('登录');
    expect(button().children).toEqual(['登录']);
    expect(setAttribute).toHaveBeenLastCalledWith('lang', 'zh-CN');
  });

  it.each(['zh', 'en'])('保留已保存的 %s 语言选择', (preference) => {
    stored.set('app_language', preference);
    mount();
    expect(button().props['data-language']).toBe(preference);
    expect(setAttribute).toHaveBeenLastCalledWith('lang', preference === 'zh' ? 'zh-CN' : 'en');
  });

  it('手动切换英文后再次打开仍为英文，也可切回中文', () => {
    mount();
    act(() => button().props.onClick());
    expect(stored.get('app_language')).toBe('en');
    expect(button().children).toEqual(['Sign In']);
    act(() => root!.unmount());
    mount();
    expect(button().props['data-language']).toBe('en');
    act(() => button().props.onClick());
    expect(stored.get('app_language')).toBe('zh');
    expect(button().children).toEqual(['登录']);
  });
});
