import { mkdtemp, readFile, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import path from 'path';

import { afterEach, describe, expect, test } from 'vite-plus/test';

import {
  syncTargetOneSignalPods,
  updatePodfile,
  updatePodfileInAppMessagesModule,
  updatePodfileLocationModule,
} from './updatePodfile';

const tempDirs: string[] = [];

async function createIosProject(podfile: string): Promise<string> {
  const iosPath = await mkdtemp(path.join(tmpdir(), 'onesignal-podfile-'));
  tempDirs.push(iosPath);
  await writeFile(path.join(iosPath, 'Podfile'), podfile);
  return iosPath;
}

async function readPodfile(iosPath: string): Promise<string> {
  return readFile(path.join(iosPath, 'Podfile'), 'utf8');
}

describe('updatePodfileLocationModule', () => {
  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  test('adds the disable location flag to the top of the Podfile', async () => {
    const iosPath = await createIosProject("platform :ios, '15.1'\n");

    await updatePodfileLocationModule(iosPath, true);

    await expect(readPodfile(iosPath)).resolves.toBe(
      "ENV['ONESIGNAL_DISABLE_LOCATION'] = 'true'\nplatform :ios, '15.1'\n",
    );
  });

  test('updates an existing disable location flag', async () => {
    const iosPath = await createIosProject(
      "ENV['ONESIGNAL_DISABLE_LOCATION'] = 'true'\nplatform :ios, '15.1'\n",
    );

    await updatePodfileLocationModule(iosPath, false);

    await expect(readPodfile(iosPath)).resolves.toBe(
      "ENV['ONESIGNAL_DISABLE_LOCATION'] = 'false'\nplatform :ios, '15.1'\n",
    );
  });

  test('migrates the legacy disable location Podfile global', async () => {
    const iosPath = await createIosProject(
      "$OneSignalDisableLocation = true\nplatform :ios, '15.1'\n",
    );

    await updatePodfileLocationModule(iosPath, true);

    await expect(readPodfile(iosPath)).resolves.toBe(
      "ENV['ONESIGNAL_DISABLE_LOCATION'] = 'true'\nplatform :ios, '15.1'\n",
    );
  });
});

describe('updatePodfileInAppMessagesModule', () => {
  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  test('adds the disable in-app messages flag to the top of the Podfile', async () => {
    const iosPath = await createIosProject(
      "ENV['ONESIGNAL_DISABLE_LOCATION'] = 'true'\nplatform :ios, '15.1'\n",
    );

    await updatePodfileInAppMessagesModule(iosPath, true);

    await expect(readPodfile(iosPath)).resolves.toBe(
      "ENV['ONESIGNAL_DISABLE_IN_APP_MESSAGES'] = 'true'\nENV['ONESIGNAL_DISABLE_LOCATION'] = 'true'\nplatform :ios, '15.1'\n",
    );
  });

  test('updates an existing disable in-app messages flag', async () => {
    const iosPath = await createIosProject(
      "ENV['ONESIGNAL_DISABLE_IN_APP_MESSAGES'] = 'true'\nplatform :ios, '15.1'\n",
    );

    await updatePodfileInAppMessagesModule(iosPath, false);

    await expect(readPodfile(iosPath)).resolves.toBe(
      "ENV['ONESIGNAL_DISABLE_IN_APP_MESSAGES'] = 'false'\nplatform :ios, '15.1'\n",
    );
  });
});

describe('updatePodfile', () => {
  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  test('adds the no-location NSE target dependency when location is disabled', async () => {
    const iosPath = await createIosProject("platform :ios, '15.1'\n");

    await updatePodfile(iosPath, { disableLocation: true });

    const podfile = await readPodfile(iosPath);
    expect(podfile).toContain("pod 'OneSignalXCFramework/OneSignal', '>= 5.0', '< 6.0'");
    expect(podfile).toContain(
      "pod 'OneSignalXCFramework/OneSignalInAppMessages', '>= 5.0', '< 6.0'",
    );
  });
});

const UMBRELLA_POD = "pod 'OneSignalXCFramework', '>= 5.0', '< 6.0'";
const pod = (subspec: string) => `pod 'OneSignalXCFramework/${subspec}', '>= 5.0', '< 6.0'`;

const targetBlock = (targetName: string, pods: string[]) => `
target '${targetName}' do
  ${pods.join('\n  ')}
  use_frameworks! :linkage => podfile_properties['ios.useFrameworks'].to_sym if podfile_properties['ios.useFrameworks']
end`;

describe('updatePodfile with an existing NSE target', () => {
  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  test('drops in-app messages from an umbrella pod written by an earlier prebuild', async () => {
    const iosPath = await createIosProject(
      `platform :ios, '15.1'\n${targetBlock('OneSignalNotificationServiceExtension', [UMBRELLA_POD])}`,
    );

    await updatePodfile(iosPath, { disableInAppMessages: true });

    const podfile = await readPodfile(iosPath);
    expect(podfile).not.toContain(UMBRELLA_POD);
    expect(podfile).not.toContain('OneSignalInAppMessages');
    expect(podfile).toContain(pod('OneSignal'));
    expect(podfile).toContain(pod('OneSignalLocation'));
    expect(podfile.match(/target 'OneSignalNotificationServiceExtension'/g)).toHaveLength(1);
  });

  test('drops in-app messages from a block written for disableLocation', async () => {
    const iosPath = await createIosProject(
      targetBlock('OneSignalNotificationServiceExtension', [
        pod('OneSignal'),
        pod('OneSignalInAppMessages'),
      ]),
    );

    await updatePodfile(iosPath, { disableLocation: true, disableInAppMessages: true });

    const podfile = await readPodfile(iosPath);
    expect(podfile).toContain(pod('OneSignal'));
    expect(podfile).not.toContain('OneSignalInAppMessages');
    expect(podfile).not.toContain('OneSignalLocation');
  });

  test('restores the umbrella pod when the flag is switched back to false', async () => {
    const iosPath = await createIosProject(
      targetBlock('OneSignalNotificationServiceExtension', [
        pod('OneSignal'),
        pod('OneSignalLocation'),
      ]),
    );

    await updatePodfile(iosPath, { disableInAppMessages: false });

    const podfile = await readPodfile(iosPath);
    expect(podfile).toContain(UMBRELLA_POD);
    expect(podfile).not.toContain(pod('OneSignal'));
  });
});

describe('updatePodfile when the props are removed', () => {
  afterEach(async () => {
    await Promise.all(tempDirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
  });

  test('keeps the NSE target excluded after a prebuild with the props omitted', async () => {
    const iosPath = await createIosProject("platform :ios, '15.1'\n");

    await updatePodfile(iosPath, { disableInAppMessages: true });
    const excluded = await readPodfile(iosPath);
    await updatePodfile(iosPath, {});

    await expect(readPodfile(iosPath)).resolves.toBe(excluded);
    expect(excluded).not.toContain('OneSignalInAppMessages');
  });

  test('takes omitted props for a new NSE target from the Podfile env lines', async () => {
    const iosPath = await createIosProject(
      "ENV['ONESIGNAL_DISABLE_IN_APP_MESSAGES'] = 'true'\nENV['ONESIGNAL_DISABLE_LOCATION'] = 'false'\nplatform :ios, '15.1'\n",
    );

    await updatePodfile(iosPath, {});

    const podfile = await readPodfile(iosPath);
    expect(podfile).toContain(pod('OneSignal'));
    expect(podfile).toContain(pod('OneSignalLocation'));
    expect(podfile).not.toContain('OneSignalXCFramework/OneSignalInAppMessages');
    expect(podfile).not.toContain(UMBRELLA_POD);
  });

  test('ignores the legacy location global for a new NSE target', async () => {
    const iosPath = await createIosProject(
      "$OneSignalDisableLocation = true\nplatform :ios, '15.1'\n",
    );

    await updatePodfile(iosPath, {});

    await expect(readPodfile(iosPath)).resolves.toContain(UMBRELLA_POD);
  });

  test('uses the umbrella pod for a new NSE target with no env lines', async () => {
    const iosPath = await createIosProject("platform :ios, '15.1'\n");

    await updatePodfile(iosPath, {});

    await expect(readPodfile(iosPath)).resolves.toContain(UMBRELLA_POD);
  });

  test('restores the module when the prop is explicitly false', async () => {
    const iosPath = await createIosProject("platform :ios, '15.1'\n");

    await updatePodfile(iosPath, { disableInAppMessages: true });
    await updatePodfile(iosPath, { disableInAppMessages: false });

    const podfile = await readPodfile(iosPath);
    expect(podfile).toContain(UMBRELLA_POD);
  });
});

describe('syncTargetOneSignalPods', () => {
  test('rewrites only the OneSignal pods in the named widget target', () => {
    const podfile = [
      targetBlock('OneSignalNotificationServiceExtension', [UMBRELLA_POD]),
      targetBlock('OneSignalWidget', [UMBRELLA_POD, "pod 'SomeOtherPod'"]),
    ].join('\n');

    const synced = syncTargetOneSignalPods(podfile, 'OneSignalWidget', {
      disableInAppMessages: true,
    });

    const [nse, widget] = synced.split("target 'OneSignalWidget' do");
    expect(nse).toContain(UMBRELLA_POD);
    expect(widget).not.toContain(UMBRELLA_POD);
    expect(widget).not.toContain('OneSignalInAppMessages');
    expect(widget).toContain(pod('OneSignal'));
    expect(widget).toContain("pod 'SomeOtherPod'");
  });

  test('restores the widget umbrella pod when the flag is switched back to false', () => {
    const podfile = targetBlock('OneSignalWidget', [pod('OneSignal'), pod('OneSignalLocation')]);

    const synced = syncTargetOneSignalPods(podfile, 'OneSignalWidget', {
      disableInAppMessages: false,
    });

    expect(synced).toBe(targetBlock('OneSignalWidget', [UMBRELLA_POD]));
  });

  test('keeps excluded modules excluded when the props are omitted', () => {
    const excluded = targetBlock('OneSignalWidget', [pod('OneSignal')]);

    expect(syncTargetOneSignalPods(excluded, 'OneSignalWidget', {})).toBe(excluded);
  });

  test('keeps an omitted module as the target has it while applying the other prop', () => {
    const podfile = targetBlock('OneSignalWidget', [
      pod('OneSignal'),
      pod('OneSignalInAppMessages'),
    ]);

    const synced = syncTargetOneSignalPods(podfile, 'OneSignalWidget', {
      disableInAppMessages: true,
    });

    expect(synced).toBe(targetBlock('OneSignalWidget', [pod('OneSignal')]));
  });

  test('leaves a target without OneSignal pods unchanged', () => {
    const podfile = targetBlock('OneSignalWidget', ["pod 'SomeOtherPod'"]);

    expect(
      syncTargetOneSignalPods(podfile, 'OneSignalWidget', { disableInAppMessages: true }),
    ).toBe(podfile);
  });
});
