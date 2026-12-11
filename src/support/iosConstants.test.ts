import { describe, expect, test } from 'vite-plus/test';

import {
  liveActivityPodfileRegex,
  liveActivityPodfileSnippet,
  nsePodfileSnippet,
} from './iosConstants';

describe('Live Activity iOS constants', () => {
  test('creates Podfile snippet and regex for target name', () => {
    const snippet = liveActivityPodfileSnippet('OneSignalWidget');

    expect(snippet).toContain("target 'OneSignalWidget' do");
    expect(snippet).toContain("pod 'OneSignalXCFramework', '>= 5.0', '< 6.0'");
    expect(liveActivityPodfileRegex('OneSignalWidget').test(snippet)).toBe(true);
  });

  test('creates the no-location Podfile snippet', () => {
    const snippet = liveActivityPodfileSnippet('OneSignalWidget', { disableLocation: true });

    expect(snippet).toContain("target 'OneSignalWidget' do");
    expect(snippet).toContain("pod 'OneSignalXCFramework/OneSignal', '>= 5.0', '< 6.0'");
    expect(snippet).toContain(
      "pod 'OneSignalXCFramework/OneSignalInAppMessages', '>= 5.0', '< 6.0'",
    );
  });
});

describe('NSE iOS constants', () => {
  test('creates the default Podfile snippet', () => {
    const snippet = nsePodfileSnippet();

    expect(snippet).toContain("target 'OneSignalNotificationServiceExtension' do");
    expect(snippet).toContain("pod 'OneSignalXCFramework', '>= 5.0', '< 6.0'");
  });

  test('creates the no-location Podfile snippet', () => {
    const snippet = nsePodfileSnippet({ disableLocation: true });

    expect(snippet).toContain("target 'OneSignalNotificationServiceExtension' do");
    expect(snippet).toContain("pod 'OneSignalXCFramework/OneSignal', '>= 5.0', '< 6.0'");
    expect(snippet).toContain(
      "pod 'OneSignalXCFramework/OneSignalInAppMessages', '>= 5.0', '< 6.0'",
    );
    expect(snippet).not.toContain('OneSignalLocation');
  });

  test('creates the no-in-app-messages Podfile snippet', () => {
    const snippet = nsePodfileSnippet({ disableInAppMessages: true });

    expect(snippet).toContain("pod 'OneSignalXCFramework/OneSignal', '>= 5.0', '< 6.0'");
    expect(snippet).toContain("pod 'OneSignalXCFramework/OneSignalLocation', '>= 5.0', '< 6.0'");
    expect(snippet).not.toContain('OneSignalInAppMessages');
  });

  test('creates the core-only Podfile snippet when both modules are disabled', () => {
    const snippet = nsePodfileSnippet({ disableLocation: true, disableInAppMessages: true });

    expect(snippet).toContain("pod 'OneSignalXCFramework/OneSignal', '>= 5.0', '< 6.0'");
    expect(snippet).not.toContain('OneSignalLocation');
    expect(snippet).not.toContain('OneSignalInAppMessages');
  });
});
